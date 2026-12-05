-- =====================================================================
-- Fase 3: assinaturas, checkout, Programa Fundador, limite do plano
-- e equipe da imobiliária.
--
-- Fluxo de pagamento:
--   1. O servidor cria um "checkout" (intenção de assinar) e a assinatura
--      no provedor (Asaas). O cliente paga na página do próprio Asaas.
--   2. O webhook chama record_payment(). No primeiro pagamento confirmado,
--      activate_checkout() cria a assinatura vigente e encerra a anterior.
--   3. Pagamentos seguintes renovam o período. Troca para um plano mais
--      barato (ou saída do Fundador) é um checkout agendado para o fim do
--      período atual; o job diário ativa os agendados e encerra os vencidos.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Vigência: até quando a assinatura dá acesso ao plano.
-- Assinaturas pagas têm 5 dias de tolerância (boleto leva até 3 dias úteis
-- para compensar). Assinatura cancelada vale só até o fim do período.
-- ---------------------------------------------------------------------
create or replace function public.subscription_live_until(s public.subscriptions)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select case
    when s.status not in ('trialing', 'active', 'past_due') then '-infinity'::timestamptz
    when s.current_period_end is null then 'infinity'::timestamptz
    when s.provider in ('asaas', 'fake') and not s.cancel_at_period_end then s.current_period_end + interval '5 days'
    else s.current_period_end
  end;
$$;

-- Fim do período pago por uma cobrança: fim do dia do vencimento seguinte (horário de Brasília)
create or replace function public.period_end_for(p_due date)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select ((coalesce(p_due, (now() at time zone 'America/Sao_Paulo')::date) + interval '1 month')::date + 1)::timestamp
         at time zone 'America/Sao_Paulo';
$$;

alter table public.subscriptions add column founder_reminded_at timestamptz;

-- Assinaturas de exemplo não vencem (o job diário não deve pausar os imóveis de exemplo)
update public.subscriptions set current_period_end = null where provider = 'sample';

-- ---------------------------------------------------------------------
-- Checkouts: cada tentativa de assinar (ou trocar) um plano
-- ---------------------------------------------------------------------
create table public.checkouts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  agency_id uuid references public.agencies(id) on delete set null,
  plan_id text not null references public.plans(id),
  audience public.plan_audience not null,
  provider text not null,
  provider_customer_id text,
  provider_subscription_id text unique,
  status text not null default 'pending' check (status in ('pending', 'paid', 'activated', 'canceled', 'failed')),
  -- Quando a nova assinatura passa a valer (futuro = troca agendada)
  starts_at timestamptz not null default now(),
  invoice_url text,
  metadata jsonb not null default '{}'::jsonb,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index checkouts_profile_idx on public.checkouts(profile_id, created_at desc);
create index checkouts_scheduled_idx on public.checkouts(starts_at) where status = 'paid' and subscription_id is null;
create trigger checkouts_updated_at before update on public.checkouts
  for each row execute function public.set_updated_at();

alter table public.checkouts enable row level security;
grant select (id, profile_id, agency_id, plan_id, audience, provider, status, starts_at, invoice_url,
              subscription_id, created_at, updated_at) on public.checkouts to authenticated;
create policy "ver os próprios checkouts" on public.checkouts for select to authenticated
  using (profile_id = auth.uid());

-- Pagamentos podem chegar antes de a assinatura existir (primeira cobrança)
alter table public.payments alter column subscription_id drop not null;
alter table public.payments add column checkout_id uuid references public.checkouts(id) on delete cascade;
alter table public.payments add constraint payments_has_owner check (subscription_id is not null or checkout_id is not null);
create index payments_checkout_idx on public.payments(checkout_id);

drop policy "ver os próprios pagamentos" on public.payments;
create policy "ver os próprios pagamentos" on public.payments for select to authenticated
  using (
    exists (select 1 from public.checkouts c where c.id = checkout_id and c.profile_id = auth.uid())
    or exists (
      select 1 from public.subscriptions s
      where s.id = subscription_id and (s.profile_id = auth.uid() or public.is_agency_admin(s.agency_id))
    )
  );

-- ---------------------------------------------------------------------
-- Plano em vigor (reescritas para usar a vigência com tolerância)
-- ---------------------------------------------------------------------
create or replace function public.advertiser_plan(p_profile uuid)
returns public.plans
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_plan public.plans;
  v_broker public.brokers;
begin
  select * into v_broker from public.brokers where profile_id = p_profile;

  -- O melhor plano vigente entre o próprio e o da imobiliária
  select p.* into v_plan
  from public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.audience in ('broker', 'owner')
    and (s.profile_id = p_profile or (v_broker.agency_id is not null and s.agency_id = v_broker.agency_id and s.audience = 'broker'))
    and public.subscription_live_until(s) > now()
  order by p.sort_order desc
  limit 1;
  if found then return v_plan; end if;

  if v_broker.creci_status = 'approved' then
    select * into v_plan from public.plans where id = 'gratis';
    return v_plan;
  end if;
  return null;
end;
$$;
revoke all on function public.advertiser_plan(uuid) from public, anon, authenticated;

-- Imobiliária cujo plano paga os destaques do corretor (nulo = cota individual)
create or replace function public.boost_pool_agency(p_profile uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.agency_id
  from public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.audience = 'broker' and public.subscription_live_until(s) > now()
    and (s.profile_id = p_profile
         or s.agency_id = (select b.agency_id from public.brokers b where b.profile_id = p_profile))
  order by p.sort_order desc, (s.agency_id is not null) desc
  limit 1;
$$;
revoke all on function public.boost_pool_agency(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Limite de anúncios do plano.
-- Ordem de prioridade para ficar no ar: os escolhidos pelo anunciante,
-- depois os que já estão ativos, depois os publicados mais recentemente.
-- Excedentes vão para paused/plan_limit; havendo vaga, os pausados pelo
-- limite voltam ao ar. Anúncios em moderação ocupam vaga e não mudam.
-- ---------------------------------------------------------------------
create or replace function public.rebalance_plan_limit(p_profile uuid, p_keep uuid[] default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan public.plans;
  v_limit int;
  v_pending int;
  v_slots int;
  v_on uuid[];
  v_paused int;
  v_reactivated int;
begin
  perform pg_advisory_xact_lock(hashtext('listings:' || p_profile::text));
  v_plan := public.advertiser_plan(p_profile);
  v_limit := case when v_plan.id is null then 0 else v_plan.max_active_listings end;

  select count(*) into v_pending from public.listings where advertiser_id = p_profile and status = 'pending_review';
  v_slots := case when v_limit is null then null else greatest(v_limit - v_pending, 0) end;

  select coalesce(array_agg(id), '{}') into v_on from (
    select l.id from public.listings l
    where l.advertiser_id = p_profile
      and (l.status = 'active' or (l.status = 'paused' and l.paused_reason = 'plan_limit'))
    order by (p_keep is not null and l.id = any(p_keep)) desc,
             (l.status = 'active') desc,
             l.published_at desc nulls last,
             l.id
    limit v_slots
  ) t;

  update public.listings set status = 'paused', paused_reason = 'plan_limit'
  where advertiser_id = p_profile and status = 'active' and not (id = any(v_on));
  get diagnostics v_paused = row_count;

  update public.listings set
    status = 'active', paused_reason = null,
    expires_at = case when expires_at is null or expires_at < now() + interval '3 days'
                      then now() + interval '30 days' else expires_at end
  where advertiser_id = p_profile and status = 'paused' and paused_reason = 'plan_limit' and id = any(v_on);
  get diagnostics v_reactivated = row_count;

  return jsonb_build_object('limit', v_limit, 'paused', v_paused, 'reactivated', v_reactivated);
end;
$$;
revoke all on function public.rebalance_plan_limit(uuid, uuid[]) from public, anon, authenticated;

-- O anunciante escolhe quais anúncios ficam no ar (até o limite do plano)
create or replace function public.choose_active_listings(p_keep uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_plan public.plans;
  v_valid int;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  v_plan := public.advertiser_plan(v_uid);
  if v_plan.id is null then return jsonb_build_object('ok', false, 'error', 'no_plan'); end if;
  if v_plan.max_active_listings is not null and cardinality(p_keep) > v_plan.max_active_listings then
    return jsonb_build_object('ok', false, 'error', 'plan_limit', 'limit', v_plan.max_active_listings);
  end if;
  select count(*) into v_valid from public.listings
    where advertiser_id = v_uid and id = any(p_keep)
      and (status = 'active' or (status = 'paused' and paused_reason = 'plan_limit'));
  if v_valid <> cardinality(p_keep) then return jsonb_build_object('ok', false, 'error', 'invalid_status'); end if;

  -- Os não escolhidos saem do ar mesmo havendo vaga
  update public.listings set status = 'paused', paused_reason = 'plan_limit'
    where advertiser_id = v_uid and status = 'active' and not (id = any(p_keep));
  return jsonb_build_object('ok', true) || public.rebalance_plan_limit(v_uid, p_keep);
end;
$$;
grant execute on function public.choose_active_listings(uuid[]) to authenticated;

-- Rebalanceia o anunciante ou, se for assinatura de imobiliária, todos os corretores dela
create or replace function public.rebalance_subscription_owner(p_profile uuid, p_agency uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member uuid;
begin
  if p_profile is not null then
    perform public.rebalance_plan_limit(p_profile);
  end if;
  if p_agency is not null then
    for v_member in select profile_id from public.brokers where agency_id = p_agency loop
      perform public.rebalance_plan_limit(v_member);
    end loop;
  end if;
end;
$$;
revoke all on function public.rebalance_subscription_owner(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Ativação de um checkout pago
-- Devolve as assinaturas do provedor que precisam ser canceladas lá.
-- ---------------------------------------------------------------------
create or replace function public.activate_checkout(p_checkout uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.checkouts;
  v_plan public.plans;
  v_is_agency boolean;
  v_agency uuid;
  v_agency_name text;
  v_slug text;
  v_cancel jsonb;
  v_due date;
  v_billing text;
  v_sub uuid;
begin
  select * into c from public.checkouts where id = p_checkout for update;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  if c.subscription_id is not null then
    return jsonb_build_object('result', 'already_active', 'subscription_id', c.subscription_id, 'cancel', '[]'::jsonb);
  end if;
  if c.status <> 'paid' then return jsonb_build_object('result', 'not_paid'); end if;

  select * into v_plan from public.plans where id = c.plan_id;
  v_is_agency := v_plan.audience = 'broker' and coalesce(v_plan.max_seats, 1) > 1;

  -- Plano de imobiliária: a assinatura é da imobiliária (cria se o corretor ainda não tiver uma)
  if v_is_agency then
    v_agency := c.agency_id;
    if v_agency is null then
      select b.agency_id into v_agency from public.brokers b
        join public.agencies a on a.id = b.agency_id
        where b.profile_id = c.profile_id and a.owner_profile_id = c.profile_id;
    end if;
    if v_agency is null then
      v_agency_name := coalesce(nullif(trim(c.metadata->>'agency_name'), ''), 'Imobiliária');
      v_slug := public.slugify(v_agency_name);
      if v_slug = '' then v_slug := 'imobiliaria'; end if;
      if exists (select 1 from public.agencies where slug = v_slug) then
        v_slug := v_slug || '-' || substr(replace(c.id::text, '-', ''), 1, 6);
      end if;
      insert into public.agencies (name, slug, owner_profile_id)
        values (v_agency_name, v_slug, c.profile_id) returning id into v_agency;
      update public.brokers set agency_id = v_agency where profile_id = c.profile_id;
      update public.listings set agency_id = v_agency where advertiser_id = c.profile_id;
    end if;
    update public.checkouts set agency_id = v_agency where id = c.id;
  end if;

  -- Encerra as assinaturas vigentes que a nova substitui
  with ended as (
    update public.subscriptions s set status = 'canceled', canceled_at = coalesce(s.canceled_at, now())
    where s.status in ('trialing', 'active', 'past_due') and s.audience = c.audience
      and (s.profile_id = c.profile_id or (v_agency is not null and s.agency_id = v_agency))
    returning s.provider, s.provider_subscription_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('provider', provider, 'id', provider_subscription_id))
           filter (where provider in ('asaas', 'fake') and provider_subscription_id is not null
                   and provider_subscription_id is distinct from c.provider_subscription_id), '[]'::jsonb)
    into v_cancel from ended;

  select due_date, billing_type into v_due, v_billing from public.payments
    where checkout_id = c.id and status = 'paid' order by due_date desc nulls last limit 1;

  insert into public.subscriptions (
    profile_id, agency_id, plan_id, audience, status, provider, provider_customer_id,
    provider_subscription_id, billing_type, current_period_start, current_period_end)
  values (
    case when v_is_agency then null else c.profile_id end,
    case when v_is_agency then v_agency end,
    c.plan_id, c.audience, 'active', c.provider, c.provider_customer_id,
    c.provider_subscription_id, v_billing, now(), public.period_end_for(v_due))
  returning id into v_sub;

  update public.checkouts set status = 'activated', subscription_id = v_sub where id = c.id;
  update public.payments set subscription_id = v_sub where checkout_id = c.id;

  if c.audience in ('broker', 'owner') then
    perform public.rebalance_subscription_owner(case when v_is_agency then null else c.profile_id end, v_agency);
  end if;

  return jsonb_build_object('result', 'activated', 'subscription_id', v_sub, 'cancel', v_cancel);
end;
$$;
revoke all on function public.activate_checkout(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Registro de uma cobrança vinda do provedor (já normalizada pelo servidor)
-- p_kind: created | updated | paid | overdue | refunded | deleted
-- ---------------------------------------------------------------------
create or replace function public.record_payment(
  p_provider text,
  p_subscription_ref text,
  p_payment_id text,
  p_kind text,
  p_amount_cents bigint,
  p_billing_type text,
  p_due_date date,
  p_paid_at timestamptz,
  p_invoice_url text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.checkouts;
  v_status text;
  v_sub public.subscriptions;
begin
  v_status := case p_kind
    when 'created' then 'pending' when 'updated' then 'pending' when 'paid' then 'paid'
    when 'overdue' then 'overdue' when 'refunded' then 'refunded' when 'deleted' then 'canceled' end;
  if v_status is null then raise exception 'Tipo de cobrança inválido: %', p_kind; end if;

  select * into c from public.checkouts
    where provider = p_provider and provider_subscription_id = p_subscription_ref for update;
  if not found then return jsonb_build_object('result', 'unknown_subscription'); end if;

  insert into public.payments (checkout_id, subscription_id, provider_payment_id, amount_cents, status,
                               billing_type, due_date, paid_at, invoice_url)
  values (c.id, c.subscription_id, p_payment_id, coalesce(p_amount_cents, 0), v_status,
          p_billing_type, p_due_date, case when v_status = 'paid' then coalesce(p_paid_at, now()) end, p_invoice_url)
  on conflict (provider_payment_id) do update set
    -- Eventos podem chegar fora de ordem: pago não volta a pendente/vencido
    status = case when public.payments.status = 'paid' and excluded.status in ('pending', 'overdue')
                  then public.payments.status else excluded.status end,
    amount_cents = case when excluded.amount_cents > 0 then excluded.amount_cents else public.payments.amount_cents end,
    billing_type = coalesce(excluded.billing_type, public.payments.billing_type),
    due_date = coalesce(excluded.due_date, public.payments.due_date),
    paid_at = coalesce(public.payments.paid_at, excluded.paid_at),
    invoice_url = coalesce(excluded.invoice_url, public.payments.invoice_url),
    subscription_id = coalesce(public.payments.subscription_id, excluded.subscription_id);

  if v_status = 'pending' then
    if c.status = 'pending' and p_invoice_url is not null then
      update public.checkouts set invoice_url = p_invoice_url where id = c.id;
    end if;
    return jsonb_build_object('result', 'recorded');
  end if;

  if v_status = 'paid' then
    if c.subscription_id is null then
      -- Pago mesmo depois de desistir: o dinheiro entrou, então vale
      update public.checkouts set status = 'paid' where id = c.id and status in ('pending', 'canceled', 'failed');
      if c.starts_at <= now() then
        return public.activate_checkout(c.id);
      end if;
      return jsonb_build_object('result', 'paid_scheduled', 'starts_at', c.starts_at);
    end if;

    select * into v_sub from public.subscriptions where id = c.subscription_id for update;
    if v_sub.status in ('trialing', 'active', 'past_due') then
      update public.subscriptions set
        status = 'active',
        current_period_end = greatest(coalesce(current_period_end, now()), public.period_end_for(p_due_date)),
        billing_type = coalesce(p_billing_type, billing_type)
      where id = v_sub.id;
      return jsonb_build_object('result', 'renewed', 'subscription_id', v_sub.id);
    end if;
    return jsonb_build_object('result', 'recorded');
  end if;

  if v_status = 'overdue' and c.subscription_id is not null then
    update public.subscriptions set status = 'past_due'
      where id = c.subscription_id and status in ('active', 'trialing');
    return jsonb_build_object('result', 'past_due', 'subscription_id', c.subscription_id);
  end if;

  return jsonb_build_object('result', 'recorded');
end;
$$;
revoke all on function public.record_payment(text, text, text, text, bigint, text, date, timestamptz, text)
  from public, anon, authenticated;

-- A assinatura foi removida no provedor (pelo painel do Asaas, por exemplo)
create or replace function public.provider_subscription_ended(p_provider text, p_subscription_ref text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.checkouts;
begin
  select * into c from public.checkouts
    where provider = p_provider and provider_subscription_id = p_subscription_ref for update;
  if not found then return jsonb_build_object('result', 'unknown_subscription'); end if;
  if c.subscription_id is null then
    update public.checkouts set status = 'canceled' where id = c.id and status = 'pending';
    return jsonb_build_object('result', 'checkout_canceled');
  end if;
  update public.subscriptions set cancel_at_period_end = true, canceled_at = coalesce(canceled_at, now())
    where id = c.subscription_id and status in ('trialing', 'active', 'past_due');
  return jsonb_build_object('result', 'cancel_at_period_end', 'subscription_id', c.subscription_id);
end;
$$;
revoke all on function public.provider_subscription_ended(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Job diário: ativa trocas agendadas já pagas e encerra assinaturas vencidas
-- ---------------------------------------------------------------------
create or replace function public.run_subscription_maintenance()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_res jsonb;
  v_cancel jsonb := '[]'::jsonb;
  v_activated int := 0;
  v_expired int := 0;
  r record;
begin
  for v_id in select id from public.checkouts
              where status = 'paid' and subscription_id is null and starts_at <= now()
              order by starts_at loop
    v_res := public.activate_checkout(v_id);
    if v_res->>'result' = 'activated' then
      v_activated := v_activated + 1;
      v_cancel := v_cancel || coalesce(v_res->'cancel', '[]'::jsonb);
    end if;
  end loop;

  for r in
    update public.subscriptions s set
      status = case when s.cancel_at_period_end then 'canceled'::public.subscription_status
                    else 'expired'::public.subscription_status end,
      canceled_at = case when s.cancel_at_period_end then coalesce(s.canceled_at, now()) else s.canceled_at end
    where s.status in ('trialing', 'active', 'past_due') and public.subscription_live_until(s) <= now()
    returning s.profile_id, s.agency_id, s.audience
  loop
    v_expired := v_expired + 1;
    if r.audience in ('broker', 'owner') then
      perform public.rebalance_subscription_owner(r.profile_id, r.agency_id);
    end if;
  end loop;

  return jsonb_build_object('activated', v_activated, 'expired', v_expired, 'cancel', v_cancel);
end;
$$;
revoke all on function public.run_subscription_maintenance() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Programa Fundador: os 100 primeiros corretores verificados ganham o
-- plano Destaque por 3 meses. Os valores espelham RULES em src/config/rules.ts.
-- ---------------------------------------------------------------------
create or replace function public.founder_slots_remaining()
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(0, 100 - (select count(*) from public.brokers where is_founder and not is_sample))::int;
$$;
grant execute on function public.founder_slots_remaining() to anon, authenticated;

create or replace function public.grant_founder(p_profile uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_b public.brokers;
  v_count int;
  v_until timestamptz := now() + interval '3 months';
begin
  -- Uma concessão por vez: o contador nunca passa de 100
  perform pg_advisory_xact_lock(hashtext('founder_program'));

  select * into v_b from public.brokers where profile_id = p_profile for update;
  if not found or v_b.creci_status <> 'approved' then
    return jsonb_build_object('granted', false, 'reason', 'not_approved');
  end if;
  if v_b.is_founder then return jsonb_build_object('granted', false, 'reason', 'already_founder'); end if;
  if v_b.is_sample then return jsonb_build_object('granted', false, 'reason', 'sample'); end if;

  select count(*) into v_count from public.brokers where is_founder and not is_sample;
  if v_count >= 100 then return jsonb_build_object('granted', false, 'reason', 'full', 'remaining', 0); end if;

  -- Quem já tem plano pago (próprio ou da imobiliária) não recebe o benefício
  update public.subscriptions s set status = 'expired'
    where s.profile_id = p_profile and s.status in ('trialing', 'active', 'past_due')
      and public.subscription_live_until(s) <= now();
  if exists (select 1 from public.subscriptions s join public.plans p on p.id = s.plan_id
             where s.audience = 'broker' and p.price_cents > 0 and public.subscription_live_until(s) > now()
               and (s.profile_id = p_profile or (v_b.agency_id is not null and s.agency_id = v_b.agency_id))) then
    return jsonb_build_object('granted', false, 'reason', 'has_subscription');
  end if;
  -- Assinatura gratuita registrada (se houver) dá lugar ao benefício
  update public.subscriptions set status = 'canceled', canceled_at = now()
    where profile_id = p_profile and audience = 'broker' and status in ('trialing', 'active', 'past_due');

  update public.brokers set is_founder = true, founder_granted_at = now() where profile_id = p_profile;
  insert into public.subscriptions (profile_id, plan_id, audience, status, provider, current_period_start, current_period_end)
    values (p_profile, 'destaque', 'broker', 'active', 'founder', now(), v_until);
  perform public.rebalance_plan_limit(p_profile);

  return jsonb_build_object('granted', true, 'until', v_until, 'remaining', 100 - v_count - 1);
end;
$$;
revoke all on function public.grant_founder(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Equipe da imobiliária
-- ---------------------------------------------------------------------
create table public.agency_invites (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  email text not null,
  token_hash text not null unique,
  invited_by uuid not null references public.profiles(id) on delete cascade,
  accepted_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  expires_at timestamptz not null default now() + interval '14 days',
  created_at timestamptz not null default now()
);
create unique index agency_invites_open_email on public.agency_invites(agency_id, lower(email))
  where accepted_at is null and revoked_at is null;
alter table public.agency_invites enable row level security;
-- Sem grants: convites são lidos e criados pelo servidor

-- Vagas da imobiliária pelo plano vigente (nulo = sem plano)
create or replace function public.agency_seats(p_agency uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p.max_seats, 1000) from public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.agency_id = p_agency and s.audience = 'broker' and public.subscription_live_until(s) > now()
  order by p.sort_order desc limit 1;
$$;
revoke all on function public.agency_seats(uuid) from public, anon, authenticated;

create or replace function public.accept_agency_invite(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_inv public.agency_invites;
  v_email text;
  v_broker public.brokers;
  v_seats int;
  v_members int;
  v_name text;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'error', 'login'); end if;
  select * into v_inv from public.agency_invites where token_hash = p_token_hash for update;
  if not found or v_inv.revoked_at is not null or v_inv.expires_at < now()
     or (v_inv.accepted_at is not null and v_inv.accepted_by is distinct from v_uid) then
    return jsonb_build_object('ok', false, 'error', 'invalid_invite');
  end if;
  select email into v_email from auth.users where id = v_uid;
  if lower(coalesce(v_email, '')) <> lower(v_inv.email) then
    return jsonb_build_object('ok', false, 'error', 'wrong_account');
  end if;
  select * into v_broker from public.brokers where profile_id = v_uid for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_broker'); end if;

  select name into v_name from public.agencies where id = v_inv.agency_id for update;
  if v_broker.agency_id = v_inv.agency_id then
    update public.agency_invites set accepted_by = v_uid, accepted_at = coalesce(accepted_at, now()) where id = v_inv.id;
    return jsonb_build_object('ok', true, 'agency', v_name);
  end if;
  if v_broker.agency_id is not null then return jsonb_build_object('ok', false, 'error', 'already_in_agency'); end if;

  v_seats := public.agency_seats(v_inv.agency_id);
  if v_seats is null then return jsonb_build_object('ok', false, 'error', 'agency_without_plan'); end if;
  select count(*) into v_members from public.brokers where agency_id = v_inv.agency_id;
  if v_members >= v_seats then return jsonb_build_object('ok', false, 'error', 'no_seats', 'seats', v_seats); end if;

  update public.brokers set agency_id = v_inv.agency_id where profile_id = v_uid;
  update public.listings set agency_id = v_inv.agency_id where advertiser_id = v_uid;
  update public.agency_invites set accepted_by = v_uid, accepted_at = now() where id = v_inv.id;
  perform public.rebalance_plan_limit(v_uid);
  return jsonb_build_object('ok', true, 'agency', v_name);
end;
$$;
grant execute on function public.accept_agency_invite(text) to authenticated;

-- O dono da imobiliária remove um corretor, ou o corretor sai
create or replace function public.agency_remove_member(p_profile uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_b public.brokers;
  v_owner uuid;
begin
  select * into v_b from public.brokers where profile_id = p_profile for update;
  if not found or v_b.agency_id is null then return jsonb_build_object('ok', false, 'error', 'not_member'); end if;
  select owner_profile_id into v_owner from public.agencies where id = v_b.agency_id;
  if v_uid is null or (v_uid <> v_owner and v_uid <> p_profile) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  if p_profile = v_owner then return jsonb_build_object('ok', false, 'error', 'owner_cannot_leave'); end if;

  update public.brokers set agency_id = null where profile_id = p_profile;
  update public.listings set agency_id = null where advertiser_id = p_profile;
  perform public.rebalance_plan_limit(p_profile);
  return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.agency_remove_member(uuid) to authenticated;

create or replace function public.set_lead_distribution(p_mode public.lead_distribution)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.agencies set lead_distribution = p_mode
    where owner_profile_id = auth.uid()
      and id = (select agency_id from public.brokers where profile_id = auth.uid());
  if not found then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.set_lead_distribution(public.lead_distribution) to authenticated;

-- Quem recebe o lead: o corretor do anúncio, ou o próximo do rodízio da imobiliária.
-- Quem já conversou com o comprador (mesmo telefone, últimos 30 dias) continua com ele.
create or replace function public.pick_lead_recipient(p_listing uuid, p_phone text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_advertiser uuid;
  v_agency uuid;
  v_mode public.lead_distribution;
  v_pick uuid;
begin
  select l.advertiser_id, l.agency_id, a.lead_distribution into v_advertiser, v_agency, v_mode
    from public.listings l left join public.agencies a on a.id = l.agency_id
    where l.id = p_listing;
  if v_agency is null or v_mode is distinct from 'round_robin' then return v_advertiser; end if;

  perform pg_advisory_xact_lock(hashtext('lead_rr:' || v_agency::text));

  select le.advertiser_id into v_pick from public.leads le
    join public.brokers b on b.profile_id = le.advertiser_id and b.agency_id = v_agency
    where le.agency_id = v_agency and le.buyer_phone_e164 = p_phone
      and le.created_at > now() - interval '30 days'
    order by le.created_at desc limit 1;
  if v_pick is not null then return v_pick; end if;

  select b.profile_id into v_pick from public.brokers b
    where b.agency_id = v_agency and b.creci_status = 'approved'
    order by (select max(le.created_at) from public.leads le
              where le.advertiser_id = b.profile_id and le.agency_id = v_agency) asc nulls first,
             b.created_at, b.profile_id
    limit 1;
  return coalesce(v_pick, v_advertiser);
end;
$$;
revoke all on function public.pick_lead_recipient(uuid, text) from public, anon, authenticated;
