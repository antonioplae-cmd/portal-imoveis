-- =====================================================================
-- Segurança: perfis automáticos, permissões por coluna e RLS
--
-- Princípios:
--   * Nenhuma tabela fica sem RLS.
--   * anon/authenticated recebem só as colunas de que precisam
--     (o Supabase concede tudo por padrão; aqui revogamos e concedemos de novo).
--   * Operações sensíveis (leads, assinaturas, moderação, admin) passam pelo
--     servidor com a chave secreta, depois de checar o papel do usuário.
-- =====================================================================

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from anon, authenticated, public;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated, public;

-- Funções utilitárias puras podem ser usadas por todos
grant execute on function public.immutable_unaccent(text) to anon, authenticated;
grant execute on function public.bedroom_bucket(int) to anon, authenticated;
grant execute on function public.slugify(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Helpers de papel (security definer para não recursar no RLS)
-- ---------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and deleted_at is null)
$$;

create or replace function public.is_agency_admin(target_agency uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target_agency is not null and exists (
    select 1 from public.agencies a where a.id = target_agency and a.owner_profile_id = auth.uid()
  )
$$;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.is_agency_admin(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Perfil criado junto com o usuário do Auth
-- O papel escolhido no cadastro só pode ser comprador, corretor,
-- proprietário ou investidor. Admin é concedido pelo servidor.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested text := new.raw_user_meta_data ->> 'role';
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    case when requested in ('buyer', 'broker', 'owner', 'investor')
         then requested::public.user_role else 'buyer' end
  );
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Ativa RLS em todas as tabelas
-- ---------------------------------------------------------------------
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Localização e planos: leitura pública
-- ---------------------------------------------------------------------
grant select on public.cities, public.neighborhoods, public.price_stats to anon, authenticated;
create policy "cidades públicas" on public.cities for select using (true);
create policy "bairros públicos" on public.neighborhoods for select using (true);
create policy "estatísticas públicas" on public.price_stats for select using (true);

grant select on public.plans to anon, authenticated;
create policy "planos ativos públicos" on public.plans for select using (active);

-- ---------------------------------------------------------------------
-- profiles: cada um vê e edita só o próprio (sem trocar o papel)
-- ---------------------------------------------------------------------
grant select on public.profiles to authenticated;
grant update (full_name, city_id, avatar_path) on public.profiles to authenticated;
create policy "ver o próprio perfil" on public.profiles for select to authenticated
  using (id = auth.uid());
create policy "editar o próprio perfil" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------------
-- agencies: dados públicos
-- ---------------------------------------------------------------------
grant select (id, name, slug, logo_path, created_at) on public.agencies to anon, authenticated;
create policy "imobiliárias públicas" on public.agencies for select using (true);

-- ---------------------------------------------------------------------
-- brokers: corretores aprovados são públicos; o próprio vê o seu cadastro
-- O telefone nunca fica aqui (fica em profiles, que não é público).
-- ---------------------------------------------------------------------
grant select (profile_id, display_name, slug, avatar_path, bio, creci, creci_uf, creci_status,
              agency_id, city_id, is_founder, is_sample, created_at)
  on public.brokers to anon, authenticated;
grant insert (profile_id, display_name, slug, avatar_path, bio, creci, creci_uf, city_id, show_exact_address_default)
  on public.brokers to authenticated;
grant update (display_name, slug, avatar_path, bio, city_id, show_exact_address_default)
  on public.brokers to authenticated;
create policy "corretores aprovados são públicos" on public.brokers for select
  using (creci_status = 'approved' or profile_id = auth.uid());
create policy "corretor cria o próprio cadastro" on public.brokers for insert to authenticated
  with check (profile_id = auth.uid());
create policy "corretor edita o próprio cadastro" on public.brokers for update to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

-- ---------------------------------------------------------------------
-- owners: só o nome de exibição é público
-- ---------------------------------------------------------------------
grant select (profile_id, display_name) on public.owners to anon, authenticated;
grant insert (profile_id, display_name) on public.owners to authenticated;
grant update (display_name) on public.owners to authenticated;
create policy "nome do proprietário é público" on public.owners for select using (true);
create policy "proprietário cria o próprio cadastro" on public.owners for insert to authenticated
  with check (profile_id = auth.uid());
create policy "proprietário edita o próprio cadastro" on public.owners for update to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

-- ---------------------------------------------------------------------
-- subscriptions e payments: só o dono lê; escrita só pelo servidor (webhook)
-- ---------------------------------------------------------------------
grant select on public.subscriptions, public.payments to authenticated;
create policy "ver as próprias assinaturas" on public.subscriptions for select to authenticated
  using (profile_id = auth.uid() or public.is_agency_admin(agency_id));
create policy "ver os próprios pagamentos" on public.payments for select to authenticated
  using (exists (
    select 1 from public.subscriptions s
    where s.id = subscription_id and (s.profile_id = auth.uid() or public.is_agency_admin(s.agency_id))
  ));

-- ---------------------------------------------------------------------
-- listings: ativos são públicos; o anunciante vê e edita os seus
-- status, destaque e datas de confirmação mudam só por funções do servidor
-- (limites do plano e cota de destaques são conferidos lá).
-- ---------------------------------------------------------------------
grant select on public.listings to anon, authenticated;
grant insert (advertiser_id, advertiser_kind, agency_id, purpose, property_type, price_cents, condo_fee_cents,
              iptu_cents, area_m2, bedrooms, suites, bathrooms, parking_spots, amenities, city_id,
              neighborhood_id, geom_public, show_exact_address, title, description, ai_generated)
  on public.listings to authenticated;
grant update (purpose, property_type, price_cents, condo_fee_cents, iptu_cents, area_m2, bedrooms, suites,
              bathrooms, parking_spots, amenities, neighborhood_id, geom_public, show_exact_address,
              title, description, ai_generated)
  on public.listings to authenticated;
create policy "anúncios ativos são públicos" on public.listings for select
  using (status = 'active' or advertiser_id = auth.uid() or public.is_agency_admin(agency_id));
create policy "anunciante cria rascunho" on public.listings for insert to authenticated
  with check (advertiser_id = auth.uid());
create policy "anunciante edita os seus" on public.listings for update to authenticated
  using (advertiser_id = auth.uid()) with check (advertiser_id = auth.uid());

-- Endereço exato: só o anunciante (e o admin da imobiliária)
grant select, insert, update on public.listing_private to authenticated;
create policy "endereço exato só do anunciante" on public.listing_private for all to authenticated
  using (exists (
    select 1 from public.listings l
    where l.id = listing_id and (l.advertiser_id = auth.uid() or public.is_agency_admin(l.agency_id))
  ))
  with check (exists (
    select 1 from public.listings l where l.id = listing_id and l.advertiser_id = auth.uid()
  ));

-- Mídia: visível se o anúncio é visível; o anunciante gerencia
grant select on public.listing_media to anon, authenticated;
grant insert, update, delete on public.listing_media to authenticated;
create policy "mídia de anúncio visível" on public.listing_media for select
  using (exists (select 1 from public.listings l where l.id = listing_id));
create policy "anunciante gerencia a mídia" on public.listing_media for all to authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id and l.advertiser_id = auth.uid()))
  with check (exists (select 1 from public.listings l where l.id = listing_id and l.advertiser_id = auth.uid()));

grant select on public.boosts to authenticated;
create policy "ver os próprios destaques" on public.boosts for select to authenticated
  using (advertiser_id = auth.uid());

-- ---------------------------------------------------------------------
-- leads: o anunciante lê e muda status/contestação; criação só pelo servidor
-- ---------------------------------------------------------------------
grant select on public.leads to authenticated;
grant update (status, disputed_at, dispute_reason) on public.leads to authenticated;
create policy "anunciante vê os seus leads" on public.leads for select to authenticated
  using (advertiser_id = auth.uid() or public.is_agency_admin(agency_id));
create policy "anunciante atualiza os seus leads" on public.leads for update to authenticated
  using (advertiser_id = auth.uid()) with check (advertiser_id = auth.uid());

-- ---------------------------------------------------------------------
-- Comprador e investidor: cada um com os seus dados
-- ---------------------------------------------------------------------
grant select, insert, delete on public.favorites to authenticated;
create policy "favoritos próprios" on public.favorites for all to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

grant select, insert, update, delete on public.saved_searches to authenticated;
create policy "buscas salvas próprias" on public.saved_searches for all to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

grant select, insert, update, delete on public.investor_alerts to authenticated;
create policy "alertas próprios" on public.investor_alerts for all to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

-- ---------------------------------------------------------------------
-- Denúncias: qualquer usuário logado cria; leitura só pelo servidor (admin)
-- ---------------------------------------------------------------------
grant insert (listing_id, reporter_profile_id, reason, details) on public.reports to authenticated;
create policy "usuário denuncia" on public.reports for insert to authenticated
  with check (reporter_profile_id = auth.uid());

-- Sem grants (só servidor): otp_challenges, consents, webhook_events, alert_deliveries,
-- duplicate_flags, events, notifications_log, rate_limits, audit_log.

-- ---------------------------------------------------------------------
-- Registro de eventos (visualizações, cliques) com proteção contra repetição
-- ---------------------------------------------------------------------
create or replace function public.log_event(p_listing_id uuid, p_type public.event_type, p_session_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_advertiser uuid;
begin
  if p_session_hash is null or char_length(p_session_hash) > 128 then
    return;
  end if;

  select advertiser_id into v_advertiser
  from public.listings where id = p_listing_id and status = 'active';
  if v_advertiser is null then
    return;
  end if;

  -- Mesma sessão, mesmo imóvel, mesmo tipo: conta uma vez a cada 30 minutos
  if exists (
    select 1 from public.events
    where listing_id = p_listing_id and type = p_type and session_hash = p_session_hash
      and created_at > now() - interval '30 minutes'
  ) then
    return;
  end if;

  insert into public.events (listing_id, advertiser_id, type, session_hash)
  values (p_listing_id, v_advertiser, p_type, p_session_hash);
end;
$$;
grant execute on function public.log_event(uuid, public.event_type, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Storage: cada usuário escreve só na própria pasta ({user_id}/...)
-- Os buckets são públicos para leitura.
-- ---------------------------------------------------------------------
create policy "upload na própria pasta" on storage.objects for insert to authenticated
  with check (bucket_id in ('listing-media', 'avatars') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "editar na própria pasta" on storage.objects for update to authenticated
  using (bucket_id in ('listing-media', 'avatars') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "apagar na própria pasta" on storage.objects for delete to authenticated
  using (bucket_id in ('listing-media', 'avatars') and (storage.foldername(name))[1] = auth.uid()::text);
