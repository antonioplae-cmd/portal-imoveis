-- =====================================================================
-- Fase 6: produção (segurança, LGPD e SEO)
-- =====================================================================

-- Lê o contador de um limite sem somar (ex.: bloquear o login só depois de N senhas erradas)
create or replace function public.rate_limit_peek(p_key text, p_window_seconds int)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select count from public.rate_limits
    where key = p_key and window_start = to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds)
  ), 0)
$$;
revoke all on function public.rate_limit_peek(text, int) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Defesa extra: funções que exigem login não ficam executáveis pelo visitante anônimo
-- (todas já conferem auth.uid() por dentro), e funções de gatilho não são chamáveis por ninguém.
-- ---------------------------------------------------------------------
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'accept_agency_invite', 'agency_remove_member', 'can_review_broker', 'choose_active_listings',
      'confirm_listing', 'create_listing_draft', 'my_advertiser_summary', 'my_listing_stats',
      'publish_listing', 'set_lead_distribution', 'set_listing_status', 'start_boost')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;

  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end;
$$;
-- Funções novas que o visitante anônimo pode chamar ficam numa lista conferida em tests/db/seguranca.test.ts

-- ---------------------------------------------------------------------
-- LGPD: exclusão da conta
-- ---------------------------------------------------------------------
-- Colunas de "quem da equipe revisou" não impedem apagar a conta de ninguém
alter table public.background_checks drop constraint background_checks_reviewed_by_fkey,
  add constraint background_checks_reviewed_by_fkey foreign key (reviewed_by) references public.profiles(id) on delete set null;
alter table public.broker_reviews drop constraint broker_reviews_removed_by_fkey,
  add constraint broker_reviews_removed_by_fkey foreign key (removed_by) references public.profiles(id) on delete set null;
alter table public.brokers drop constraint brokers_creci_reviewed_by_fkey,
  add constraint brokers_creci_reviewed_by_fkey foreign key (creci_reviewed_by) references public.profiles(id) on delete set null;
alter table public.duplicate_flags drop constraint duplicate_flags_reviewed_by_fkey,
  add constraint duplicate_flags_reviewed_by_fkey foreign key (reviewed_by) references public.profiles(id) on delete set null;
alter table public.leads drop constraint leads_dispute_resolved_by_fkey,
  add constraint leads_dispute_resolved_by_fkey foreign key (dispute_resolved_by) references public.profiles(id) on delete set null;
alter table public.reports drop constraint reports_resolved_by_fkey,
  add constraint reports_resolved_by_fkey foreign key (resolved_by) references public.profiles(id) on delete set null;
alter table public.review_reports drop constraint review_reports_resolved_by_fkey,
  add constraint review_reports_resolved_by_fkey foreign key (resolved_by) references public.profiles(id) on delete set null;
alter table public.visitor_reports drop constraint visitor_reports_resolved_by_fkey,
  add constraint visitor_reports_resolved_by_fkey foreign key (resolved_by) references public.profiles(id) on delete set null;
alter table public.visitor_verifications drop constraint visitor_verifications_reviewed_by_fkey,
  add constraint visitor_verifications_reviewed_by_fkey foreign key (reviewed_by) references public.profiles(id) on delete set null;
alter table public.visits drop constraint visits_cancelled_by_fkey,
  add constraint visits_cancelled_by_fkey foreign key (cancelled_by) references public.profiles(id) on delete set null;

-- Registro de contas excluídas. Guarda só o que a lei obriga (pagamentos, por 5 anos)
-- e nenhum dado de contato.
create table public.account_deletions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null,               -- sem FK: a conta não existe mais
  role public.user_role not null,
  deleted_at timestamptz not null default now(),
  requested_by text not null check (requested_by in ('self', 'admin')),
  retained jsonb not null default '{}'::jsonb,
  retain_until timestamptz not null default now() + interval '5 years'
);
alter table public.account_deletions enable row level security;
-- Sem grants: só o servidor

-- Confere se a conta pode ser excluída e prepara: anonimiza os contatos enviados,
-- apaga a imobiliária sem corretores e guarda os pagamentos. O servidor depois apaga
-- os arquivos e o usuário no Auth (o resto sai em cascata).
create or replace function public.prepare_account_deletion(p_profile uuid, p_requested_by text default 'self')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.user_role;
  v_retained jsonb;
  v_agency uuid;
begin
  select role into v_role from public.profiles where id = p_profile for update;
  if v_role is null then
    raise exception 'ACCOUNT_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_role = 'admin' then
    raise exception 'ACCOUNT_ADMIN' using errcode = 'P0001';
  end if;
  -- Assinatura que ainda vai cobrar: precisa ser cancelada antes (no provedor de pagamento)
  if exists (
    select 1 from public.subscriptions s
    where s.profile_id = p_profile and s.status in ('trialing', 'active', 'past_due')
      and not s.cancel_at_period_end and s.provider not in ('founder', 'manual', 'sample')
  ) then
    raise exception 'ACCOUNT_SUBSCRIPTION' using errcode = 'P0001';
  end if;
  select id into v_agency from public.agencies where owner_profile_id = p_profile;
  if v_agency is not null and exists (select 1 from public.brokers where agency_id = v_agency and profile_id <> p_profile) then
    raise exception 'ACCOUNT_AGENCY' using errcode = 'P0001';
  end if;

  select jsonb_build_object(
    'subscriptions', coalesce((select jsonb_agg(jsonb_build_object(
        'plan', s.plan_id, 'provider', s.provider, 'provider_customer_id', s.provider_customer_id,
        'provider_subscription_id', s.provider_subscription_id, 'status', s.status,
        'started_at', s.created_at, 'current_period_end', s.current_period_end))
      from public.subscriptions s where s.profile_id = p_profile), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(jsonb_build_object(
        'provider_payment_id', pa.provider_payment_id, 'amount_cents', pa.amount_cents, 'status', pa.status,
        'due_date', pa.due_date, 'paid_at', pa.paid_at, 'invoice_url', pa.invoice_url))
      from public.payments pa join public.subscriptions s on s.id = pa.subscription_id where s.profile_id = p_profile), '[]'::jsonb)
  ) into v_retained;

  -- Consentimentos ficam como prova (sem identificar a pessoa); histórico de e-mails sai
  update public.consents set subject_phone_e164 = null, ip_hash = null, user_agent = null
  where profile_id = p_profile or lead_id in (select id from public.leads where buyer_profile_id = p_profile);
  delete from public.notifications_log where profile_id = p_profile;

  -- Contatos que a pessoa enviou a anunciantes: o anunciante continua vendo que houve um contato,
  -- mas sem nome, telefone nem mensagem
  update public.leads
  set buyer_name = 'Contato removido a pedido da pessoa', buyer_phone_e164 = '+0', message = null, buyer_profile_id = null
  where buyer_profile_id = p_profile;

  if v_agency is not null then
    delete from public.agencies where id = v_agency;
  end if;

  insert into public.account_deletions (profile_id, role, requested_by, retained)
  values (p_profile, v_role, p_requested_by,
          case when jsonb_array_length(v_retained->'payments') > 0 or jsonb_array_length(v_retained->'subscriptions') > 0 then v_retained else '{}'::jsonb end);
  return v_retained;
end;
$$;
revoke all on function public.prepare_account_deletion(uuid, text) from public, anon, authenticated;

-- Depois de 5 anos, o registro mínimo também sai (chamado pelo job diário)
create or replace function public.purge_account_deletions()
returns int
language sql
security definer
set search_path = ''
as $$
  with d as (delete from public.account_deletions where retain_until < now() returning 1)
  select count(*)::int from d
$$;
revoke all on function public.purge_account_deletions() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- SEO: números reais das páginas de cidade e bairro (/venda/[cidade]/[bairro])
-- Uma linha por bairro com anúncios e uma linha da cidade toda (bairro nulo).
-- O m² mediano é dos apartamentos e só aparece com 5 anúncios ou mais (mesma regra do selo de preço).
-- ---------------------------------------------------------------------
create or replace function public.location_summary(p_city_slug text, p_purpose public.listing_purpose)
returns table (
  neighborhood_slug text, neighborhood_name text, total int, apartments int, houses int,
  median_price_cents bigint, median_apartment_ppm2 numeric, apartment_sample int, updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.slug, n.name, count(*)::int,
    count(*) filter (where l.property_type in ('apartment', 'studio', 'penthouse'))::int,
    count(*) filter (where l.property_type in ('house', 'condo_house'))::int,
    (percentile_cont(0.5) within group (order by l.price_cents))::bigint,
    case when count(*) filter (where l.property_type = 'apartment' and l.price_per_m2 > 0) >= 5 then
      round((percentile_cont(0.5) within group (order by l.price_per_m2) filter (where l.property_type = 'apartment' and l.price_per_m2 > 0))::numeric, 0)
    end,
    (count(*) filter (where l.property_type = 'apartment' and l.price_per_m2 > 0))::int,
    max(coalesce(l.confirmed_at, l.published_at))
  from public.listings l
  join public.cities c on c.id = l.city_id
  join public.neighborhoods n on n.id = l.neighborhood_id
  where c.slug = p_city_slug and l.purpose = p_purpose and l.status = 'active'
  group by grouping sets ((n.slug, n.name), ())
  order by 3 desc
$$;
revoke all on function public.location_summary(text, public.listing_purpose) from public;
grant execute on function public.location_summary(text, public.listing_purpose) to anon, authenticated;
