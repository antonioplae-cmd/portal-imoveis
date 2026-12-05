-- =====================================================================
-- Fase 2: cadastro de anunciantes, ciclo de vida do anúncio, destaques,
-- expiração, leads e estatísticas.
--
-- Regra geral: tudo que muda status, plano, destaque ou datas passa por
-- funções security definer que conferem o dono (auth.uid()) e os limites.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Verificação do CRECI: documentos e resultado da consulta
-- ---------------------------------------------------------------------
alter table public.brokers
  add column creci_document_path text,
  add column selfie_path text,
  add column creci_submitted_at timestamptz,
  add column creci_check jsonb;

-- Cadastro de corretor e de proprietário só pelo servidor (com documentos e validações)
revoke insert on public.brokers from authenticated;
revoke insert on public.owners from authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('verification-docs', 'verification-docs', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy "documentos: enviar na própria pasta" on storage.objects for insert to authenticated
  with check (bucket_id = 'verification-docs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "documentos: ver os próprios" on storage.objects for select to authenticated
  using (bucket_id = 'verification-docs' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------
-- Rascunhos: podem ficar incompletos; publicados precisam de tudo
-- ---------------------------------------------------------------------
alter table public.listings
  alter column price_cents drop not null,
  alter column area_m2 drop not null,
  alter column city_id drop not null,
  alter column neighborhood_id drop not null,
  alter column geom_public drop not null,
  alter column title drop not null,
  add column moderation_note text,
  add constraint listings_complete_unless_draft check (
    status = 'draft' or (
      price_cents is not null and area_m2 is not null and city_id is not null
      and neighborhood_id is not null and geom_public is not null and title is not null
    )
  );

-- O rascunho nasce por função (define tipo de anunciante e imobiliária)
revoke insert on public.listings from authenticated;
grant update (city_id) on public.listings to authenticated;

-- ---------------------------------------------------------------------
-- Plano vigente do anunciante
-- Ordem: assinatura própria > assinatura da imobiliária > Grátis (corretor aprovado)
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
  select p.* into v_plan
  from public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.profile_id = p_profile and s.audience in ('broker', 'owner')
    and s.status in ('trialing', 'active', 'past_due')
    and (s.current_period_end is null or s.current_period_end > now())
  order by p.sort_order desc
  limit 1;
  if found then return v_plan; end if;

  select * into v_broker from public.brokers where profile_id = p_profile;
  if found and v_broker.agency_id is not null then
    select p.* into v_plan
    from public.subscriptions s join public.plans p on p.id = s.plan_id
    where s.agency_id = v_broker.agency_id and s.audience = 'broker'
      and s.status in ('trialing', 'active', 'past_due')
      and (s.current_period_end is null or s.current_period_end > now())
    limit 1;
    if found then return v_plan; end if;
  end if;

  if v_broker.creci_status = 'approved' then
    select * into v_plan from public.plans where id = 'gratis';
    return v_plan;
  end if;
  return null;
end;
$$;
revoke all on function public.advertiser_plan(uuid) from public, anon, authenticated;

-- Imobiliária cujo plano paga os destaques do anunciante (nulo = cota individual)
create or replace function public.boost_pool_agency(p_profile uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.agency_id from public.brokers b
  where b.profile_id = p_profile and b.agency_id is not null
    and not exists (
      select 1 from public.subscriptions s
      where s.profile_id = p_profile and s.status in ('trialing', 'active', 'past_due')
        and (s.current_period_end is null or s.current_period_end > now())
    )
    and exists (
      select 1 from public.subscriptions s
      where s.agency_id = b.agency_id and s.status in ('trialing', 'active', 'past_due')
        and (s.current_period_end is null or s.current_period_end > now())
    );
$$;
revoke all on function public.boost_pool_agency(uuid) from public, anon, authenticated;

-- Segunda-feira da semana corrente, no horário de Brasília
create or replace function public.current_week_start()
returns date
language sql
stable
set search_path = ''
as $$
  select date_trunc('week', now() at time zone 'America/Sao_Paulo')::date;
$$;
grant execute on function public.current_week_start() to authenticated;

-- ---------------------------------------------------------------------
-- Resumo do anunciante para o painel
-- ---------------------------------------------------------------------
create or replace function public.my_advertiser_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_plan public.plans;
  v_pool uuid;
  v_used_boosts int;
begin
  if v_uid is null then return null; end if;
  v_plan := public.advertiser_plan(v_uid);
  v_pool := public.boost_pool_agency(v_uid);

  if v_pool is not null then
    select count(*) into v_used_boosts from public.boosts bo
      join public.brokers b on b.profile_id = bo.advertiser_id
      where b.agency_id = v_pool and bo.week_start = public.current_week_start();
  else
    select count(*) into v_used_boosts from public.boosts
      where advertiser_id = v_uid and week_start = public.current_week_start();
  end if;

  return jsonb_build_object(
    'plan', case when v_plan.id is null then null else jsonb_build_object(
      'id', v_plan.id, 'name', v_plan.name, 'max_active_listings', v_plan.max_active_listings,
      'weekly_boosts', v_plan.weekly_boosts, 'boost_band', v_plan.boost_band) end,
    'active_listings', (select count(*) from public.listings
                        where advertiser_id = v_uid and status in ('active', 'pending_review')),
    'boosts_used', v_used_boosts,
    'boosts_shared_with_agency', v_pool is not null
  );
end;
$$;
grant execute on function public.my_advertiser_summary() to authenticated;

-- ---------------------------------------------------------------------
-- Ciclo de vida do anúncio
-- ---------------------------------------------------------------------
create or replace function public.create_listing_draft(p_purpose public.listing_purpose, p_type public.property_type)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_kind public.advertiser_kind;
  v_agency uuid;
  v_city uuid;
  v_exact boolean := false;
  v_id uuid;
begin
  if v_uid is null then raise exception 'Faça login para anunciar' using errcode = '42501'; end if;

  select 'broker'::public.advertiser_kind, agency_id, city_id, show_exact_address_default
    into v_kind, v_agency, v_city, v_exact
    from public.brokers where profile_id = v_uid;
  if not found then
    if exists (select 1 from public.owners where profile_id = v_uid) then
      v_kind := 'owner';
      select city_id into v_city from public.profiles where id = v_uid;
    else
      raise exception 'Complete o cadastro de anunciante antes de criar um anúncio' using errcode = '42501';
    end if;
  end if;

  insert into public.listings (advertiser_id, advertiser_kind, agency_id, purpose, property_type,
                               city_id, show_exact_address, status)
  values (v_uid, v_kind, v_agency, p_purpose, p_type, v_city, coalesce(v_exact, false), 'draft')
  returning id into v_id;
  insert into public.listing_private (listing_id) values (v_id);
  return v_id;
end;
$$;
grant execute on function public.create_listing_draft(public.listing_purpose, public.property_type) to authenticated;

-- Publica (ou republica um anúncio pausado). Corretor aprovado: entra no ar.
-- Proprietário: vai para a moderação. Confere o limite de anúncios do plano.
create or replace function public.publish_listing(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_l public.listings;
  v_plan public.plans;
  v_active int;
  v_broker public.brokers;
  v_owner public.owners;
  v_profile public.profiles;
  v_missing text[] := '{}';
begin
  select * into v_l from public.listings where id = p_id and advertiser_id = v_uid for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if v_l.status not in ('draft', 'paused') then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;

  -- Cadastro do anunciante
  select * into v_profile from public.profiles where id = v_uid;
  select * into v_broker from public.brokers where profile_id = v_uid;
  if v_broker.profile_id is not null then
    if v_broker.creci_status <> 'approved' then
      return jsonb_build_object('ok', false, 'error', 'creci_not_approved');
    end if;
  else
    select * into v_owner from public.owners where profile_id = v_uid;
    if v_owner.profile_id is null or v_owner.cpf_hash is null or v_owner.ownership_declared_at is null
       or v_profile.phone_verified_at is null then
      return jsonb_build_object('ok', false, 'error', 'owner_incomplete');
    end if;
  end if;

  -- Anúncio completo
  if v_l.price_cents is null then v_missing := array_append(v_missing, 'preco'); end if;
  if v_l.area_m2 is null then v_missing := array_append(v_missing, 'detalhes'); end if;
  if v_l.neighborhood_id is null or v_l.geom_public is null then v_missing := array_append(v_missing, 'local'); end if;
  if v_l.title is null or char_length(v_l.description) < 80 then v_missing := array_append(v_missing, 'texto'); end if;
  if v_l.photo_count < 3 then v_missing := array_append(v_missing, 'fotos'); end if;
  if cardinality(v_missing) > 0 then
    return jsonb_build_object('ok', false, 'error', 'incomplete', 'missing', to_jsonb(v_missing));
  end if;

  -- Limite do plano (serializa por anunciante para evitar corrida)
  perform pg_advisory_xact_lock(hashtext('listings:' || v_uid::text));
  v_plan := public.advertiser_plan(v_uid);
  if v_plan.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_plan');
  end if;
  select count(*) into v_active from public.listings
    where advertiser_id = v_uid and status in ('active', 'pending_review') and id <> p_id;
  if v_plan.max_active_listings is not null and v_active >= v_plan.max_active_listings then
    return jsonb_build_object('ok', false, 'error', 'plan_limit',
      'limit', v_plan.max_active_listings, 'plan', v_plan.name);
  end if;

  -- Reprovado na moderação volta para a fila depois de corrigido
  if v_broker.profile_id is not null and not (v_l.status = 'paused' and v_l.paused_reason = 'moderation') then
    update public.listings set
      status = 'active', paused_reason = null, moderation_note = null,
      published_at = coalesce(published_at, now()), confirmed_at = now(),
      expires_at = now() + interval '30 days'
    where id = p_id;
    return jsonb_build_object('ok', true, 'status', 'active');
  else
    update public.listings set status = 'pending_review', paused_reason = null where id = p_id;
    return jsonb_build_object('ok', true, 'status', 'pending_review');
  end if;
end;
$$;
grant execute on function public.publish_listing(uuid) to authenticated;

-- "Ainda está disponível": renova por mais 30 dias
create or replace function public.confirm_listing(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.listing_status;
  v_reason public.paused_reason;
begin
  select status, paused_reason into v_status, v_reason
    from public.listings where id = p_id and advertiser_id = auth.uid();
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if v_status = 'active' then
    update public.listings set confirmed_at = now(), expires_at = now() + interval '30 days' where id = p_id;
    return jsonb_build_object('ok', true, 'status', 'active');
  elsif v_status = 'paused' and v_reason = 'expired' then
    return public.publish_listing(p_id);
  end if;
  return jsonb_build_object('ok', false, 'error', 'invalid_status');
end;
$$;
grant execute on function public.confirm_listing(uuid) to authenticated;

-- Pausar, marcar vendido/alugado ou remover
create or replace function public.set_listing_status(p_id uuid, p_status public.listing_status)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_l public.listings;
begin
  if p_status not in ('paused', 'sold', 'rented', 'removed') then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;
  select * into v_l from public.listings where id = p_id and advertiser_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if v_l.status = 'draft' and p_status = 'removed' then
    delete from public.listings where id = p_id;
    return jsonb_build_object('ok', true, 'status', 'deleted');
  end if;
  if p_status = 'sold' and v_l.purpose <> 'sale' or p_status = 'rented' and v_l.purpose <> 'rent' then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;
  if v_l.status = 'paused' and v_l.paused_reason = 'moderation' and p_status = 'paused' then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;
  update public.listings set
    status = p_status,
    paused_reason = case when p_status = 'paused' then 'manual'::public.paused_reason end,
    boost_until = case when p_status = 'paused' then boost_until else least(boost_until, now()) end
  where id = p_id;
  return jsonb_build_object('ok', true, 'status', p_status);
end;
$$;
grant execute on function public.set_listing_status(uuid, public.listing_status) to authenticated;

-- Destaque de 7 dias dentro da cota semanal do plano
create or replace function public.start_boost(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_l public.listings;
  v_plan public.plans;
  v_pool uuid;
  v_used int;
  v_week date := public.current_week_start();
  v_until timestamptz := now() + interval '7 days';
begin
  select * into v_l from public.listings where id = p_id and advertiser_id = v_uid for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if v_l.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'not_active'); end if;
  if v_l.boost_until is not null and v_l.boost_until > now() then
    return jsonb_build_object('ok', false, 'error', 'already_boosted', 'until', v_l.boost_until);
  end if;

  v_plan := public.advertiser_plan(v_uid);
  if v_plan.id is null or v_plan.weekly_boosts = 0 or v_plan.boost_band = 'none' then
    return jsonb_build_object('ok', false, 'error', 'plan_has_no_boosts');
  end if;

  v_pool := public.boost_pool_agency(v_uid);
  perform pg_advisory_xact_lock(hashtext('boosts:' || coalesce(v_pool, v_uid)::text));
  if v_pool is not null then
    select count(*) into v_used from public.boosts bo
      join public.brokers b on b.profile_id = bo.advertiser_id
      where b.agency_id = v_pool and bo.week_start = v_week;
  else
    select count(*) into v_used from public.boosts where advertiser_id = v_uid and week_start = v_week;
  end if;
  if v_used >= v_plan.weekly_boosts then
    return jsonb_build_object('ok', false, 'error', 'quota_exceeded', 'quota', v_plan.weekly_boosts);
  end if;

  insert into public.boosts (listing_id, advertiser_id, band, week_start, ends_at)
  values (p_id, v_uid, v_plan.boost_band, v_week, v_until);
  update public.listings set boost_band = v_plan.boost_band, boost_until = v_until where id = p_id;
  return jsonb_build_object('ok', true, 'band', v_plan.boost_band, 'until', v_until,
                            'used', v_used + 1, 'quota', v_plan.weekly_boosts);
end;
$$;
grant execute on function public.start_boost(uuid) to authenticated;

-- Job diário (só servidor): pausa os anúncios não confirmados há 30 dias
create or replace function public.expire_listings()
returns int
language sql
security definer
set search_path = ''
as $$
  with expired as (
    update public.listings set status = 'paused', paused_reason = 'expired'
    where status = 'active' and expires_at < now()
    returning 1
  )
  select count(*)::int from expired;
$$;
revoke all on function public.expire_listings() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Limite de requisições (só servidor). Devolve true se ainda está dentro do limite.
-- ---------------------------------------------------------------------
create or replace function public.hit_rate_limit(p_key text, p_window_seconds int, p_max int)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count int;
begin
  insert into public.rate_limits (key, window_start, count) values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = public.rate_limits.count + 1
  returning count into v_count;
  delete from public.rate_limits where window_start < now() - interval '2 days';
  return v_count <= p_max;
end;
$$;
revoke all on function public.hit_rate_limit(text, int, int) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Estatísticas do anunciante (últimos N dias)
-- Leads com contestação aceita não contam.
-- ---------------------------------------------------------------------
create or replace function public.my_listing_stats(p_days int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_since timestamptz := (date_trunc('day', now() at time zone 'America/Sao_Paulo')
                          - make_interval(days => least(greatest(p_days, 1), 365) - 1)) at time zone 'America/Sao_Paulo';
begin
  if v_uid is null then return null; end if;
  return jsonb_build_object(
    'since', v_since,
    'listings', coalesce((
      select jsonb_agg(row_to_json(x) order by x.views desc, x.title)
      from (
        select l.id, l.title, l.status, l.purpose, l.property_type, l.bedrooms,
               n.name as neighborhood_name,
               (select count(*) from public.events e where e.listing_id = l.id and e.type = 'view' and e.created_at >= v_since) as views,
               (select count(*) from public.events e where e.listing_id = l.id and e.type = 'contact_click' and e.created_at >= v_since) as contact_clicks,
               (select count(*) from public.events e where e.listing_id = l.id and e.type = 'phone_reveal' and e.created_at >= v_since) as phone_reveals,
               (select count(*) from public.events e where e.listing_id = l.id and e.type = 'share' and e.created_at >= v_since) as shares,
               (select count(*) from public.favorites f where f.listing_id = l.id) as favorites,
               (select count(*) from public.leads ld where ld.listing_id = l.id and ld.created_at >= v_since
                  and ld.duplicate_of is null and coalesce(ld.dispute_status::text, '') <> 'accepted') as leads
        from public.listings l
        left join public.neighborhoods n on n.id = l.neighborhood_id
        where l.advertiser_id = v_uid and l.status <> 'draft'
      ) x
    ), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'views', d.views, 'leads', d.leads) order by d.day)
      from (
        select g.day::date as day,
               (select count(*) from public.events e
                 where e.advertiser_id = v_uid and e.type = 'view'
                   and (e.created_at at time zone 'America/Sao_Paulo')::date = g.day::date) as views,
               (select count(*) from public.leads ld
                 where ld.advertiser_id = v_uid and ld.duplicate_of is null
                   and coalesce(ld.dispute_status::text, '') <> 'accepted'
                   and (ld.created_at at time zone 'America/Sao_Paulo')::date = g.day::date) as leads
        from generate_series((v_since at time zone 'America/Sao_Paulo')::date,
                             (now() at time zone 'America/Sao_Paulo')::date, interval '1 day') as g(day)
      ) d
    ), '[]'::jsonb)
  );
end;
$$;
grant execute on function public.my_listing_stats(int) to authenticated;

create index if not exists events_advertiser_idx on public.events(advertiser_id, type, created_at);
create index if not exists events_listing_idx on public.events(listing_id, type, created_at);
