-- =====================================================================
-- Fase 5: vídeo e feed, denúncias, duplicados, leads contestados,
-- suspensão de usuários e métricas do admin.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Vídeo: um por anúncio, até 60 segundos (o Storage já limita a 50 MB)
-- ---------------------------------------------------------------------
create unique index listing_media_one_video on public.listing_media(listing_id) where kind = 'video';
alter table public.listing_media
  add constraint listing_media_video_duration check (kind <> 'video' or (duration_s is not null and duration_s > 0 and duration_s <= 61));

-- Feed de vídeos: anúncios ativos com vídeo de anunciantes cujo plano inclui o feed.
-- Ordem: prioridade do plano e, dentro dela, um rodízio que muda a cada dia (ninguém fica sempre no topo).
create or replace function public.feed_listings(p_city uuid default null, p_offset int default 0, p_limit int default 10)
returns table (
  id uuid, title text, purpose public.listing_purpose, property_type public.property_type, price_cents bigint,
  area_m2 numeric, bedrooms int, parking_spots int, city_name text, city_uf text, neighborhood_name text,
  advertiser_name text, advertiser_kind public.advertiser_kind, broker_slug text, broker_verified boolean,
  video_path text, poster_path text, duration_s numeric, is_sample boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with candidates as (
    select c.*, m.storage_path as v_path, m.poster_path as v_poster, m.duration_s as v_duration,
           (public.advertiser_plan(c.advertiser_id)).feed_videos as feed_ok,
           coalesce((public.advertiser_plan(c.advertiser_id)).feed_priority, 0) as priority
    from public.listing_cards c
    join public.listing_media m on m.listing_id = c.id and m.kind = 'video'
    where c.status = 'active' and (p_city is null or c.city_id = p_city)
  )
  select id, title, purpose, property_type, price_cents, area_m2, bedrooms, parking_spots, city_name, city_uf, neighborhood_name,
         advertiser_name, advertiser_kind, broker_slug, broker_verified, v_path, v_poster, v_duration, is_sample
  from candidates
  where feed_ok is true
  order by priority desc, md5(id::text || current_date::text)
  offset greatest(p_offset, 0)
  limit least(greatest(p_limit, 1), 30)
$$;
revoke all on function public.feed_listings(uuid, int, int) from public;
grant execute on function public.feed_listings(uuid, int, int) to anon, authenticated;

-- Resumo do anunciante: agora diz se o plano inclui o feed de vídeos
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
      'weekly_boosts', v_plan.weekly_boosts, 'boost_band', v_plan.boost_band, 'feed_videos', v_plan.feed_videos) end,
    'active_listings', (select count(*) from public.listings
                        where advertiser_id = v_uid and status in ('active', 'pending_review')),
    'boosts_used', v_used_boosts,
    'boosts_shared_with_agency', v_pool is not null
  );
end;
$$;

-- ---------------------------------------------------------------------
-- Denúncias de anúncio: uma aberta por pessoa e anúncio
-- ---------------------------------------------------------------------
create unique index reports_one_open_per_reporter on public.reports(listing_id, reporter_profile_id) where status = 'open';
alter table public.reports add constraint reports_details_len check (char_length(details) <= 1000);

-- ---------------------------------------------------------------------
-- Duplicados: endereço normalizado + área + quartos, e hash das fotos (dHash).
-- Só cria suspeitas para o admin; nada é pausado ou apagado sozinho.
-- ---------------------------------------------------------------------
create or replace function public.dhash_distance(a text, b text)
returns int
language sql
immutable
set search_path = ''
as $$
  select bit_count((('x' || a)::bit(64)) # (('x' || b)::bit(64)))::int
$$;

create or replace function public.detect_duplicates(p_listing uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.listings;
  v_addr text;
  v_count int := 0;
  r record;
begin
  select * into v from public.listings where id = p_listing;
  if v.id is null then return 0; end if;
  select address_normalized into v_addr from public.listing_private where listing_id = p_listing;

  for r in
    with addr as (
      select o.id
      from public.listings o
      join public.listing_private op on op.listing_id = o.id
      where v_addr is not null and op.address_normalized = v_addr
        and o.id <> v.id and o.status in ('active', 'pending_review', 'paused')
        and o.purpose = v.purpose and o.bedrooms = v.bedrooms
        and abs(o.area_m2 - v.area_m2) <= greatest(v.area_m2 * 0.1, 3)
    ),
    photo as (
      select om.listing_id as id, count(distinct mm.id) as matches
      from public.listing_media mm
      join public.listing_media om on om.kind = 'photo' and om.dhash is not null and om.listing_id <> mm.listing_id
      join public.listings o on o.id = om.listing_id and o.status in ('active', 'pending_review', 'paused')
      where mm.listing_id = v.id and mm.kind = 'photo' and mm.dhash is not null
        and public.dhash_distance(mm.dhash, om.dhash) <= 6
      group by om.listing_id
    )
    select coalesce(a.id, p.id) as other_id, (a.id is not null) as by_addr, coalesce(p.matches, 0) as photo_matches
    from addr a full join photo p on p.id = a.id
  loop
    -- Um par só aparece uma vez, em qualquer ordem
    if not exists (
      select 1 from public.duplicate_flags f
      where (f.listing_id = v.id and f.other_listing_id = r.other_id) or (f.listing_id = r.other_id and f.other_listing_id = v.id)
    ) then
      insert into public.duplicate_flags (listing_id, other_listing_id, reason, score)
      values (
        v.id, r.other_id,
        case when r.by_addr and r.photo_matches > 0 then 'both' when r.by_addr then 'address' else 'photo' end,
        least(100, (case when r.by_addr then 60 else 0 end) + r.photo_matches * 20)
      );
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.detect_duplicates(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Leads contestados: decisão da equipe
-- ---------------------------------------------------------------------
alter table public.leads
  add column dispute_resolved_at timestamptz,
  add column dispute_resolved_by uuid references public.profiles(id),
  add column dispute_note text check (char_length(dispute_note) <= 500);

-- ---------------------------------------------------------------------
-- Suspensão de usuários (o login é bloqueado no Auth; aqui fica o registro)
-- ---------------------------------------------------------------------
alter table public.profiles
  add column suspended_at timestamptz,
  add column suspended_reason text check (char_length(suspended_reason) <= 300);

-- ---------------------------------------------------------------------
-- Métricas do admin (só o servidor chama)
-- ---------------------------------------------------------------------
create or replace function public.admin_metrics(p_days int default 30)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with live as (
    select s.*, p.price_cents, p.name as plan_name, p.audience as plan_audience
    from public.subscriptions s join public.plans p on p.id = s.plan_id
    where public.subscription_live_until(s) > now() and s.status in ('trialing', 'active', 'past_due')
  ),
  brokers_by_plan as (
    select (public.advertiser_plan(b.profile_id)).name as plan, count(*)::int as total, bool_and(b.is_sample) as all_sample
    from public.brokers b
    where b.creci_status = 'approved'
    group by 1
  ),
  days as (
    select generate_series((now() at time zone 'America/Sao_Paulo')::date - (p_days - 1), (now() at time zone 'America/Sao_Paulo')::date, interval '1 day')::date as day
  ),
  leads_by_day as (
    select d.day, count(l.id)::int as total, count(l.id) filter (where l.duplicate_of is null)::int as unique_leads
    from days d
    left join public.leads l on (l.created_at at time zone 'America/Sao_Paulo')::date = d.day
    group by d.day
  ),
  listings_by_city as (
    select c.name || ' - ' || c.uf as city, count(*)::int as total
    from public.listings l join public.cities c on c.id = l.city_id
    where l.status = 'active'
    group by 1
  )
  select jsonb_build_object(
    'mrr_cents', coalesce((select sum(price_cents) from live where status <> 'trialing' and provider not in ('founder')), 0),
    'mrr_sample_cents', coalesce((select sum(price_cents) from live where status <> 'trialing' and provider = 'sample'), 0),
    'paying_subscriptions', (select count(*) from live where price_cents > 0 and status <> 'trialing'),
    'subscriptions_by_plan', coalesce((select jsonb_agg(jsonb_build_object('plan', plan_name, 'audience', plan_audience, 'total', n, 'mrr_cents', mrr) order by mrr desc)
      from (select plan_name, plan_audience, count(*)::int as n, sum(price_cents)::bigint as mrr from live group by 1, 2) x), '[]'::jsonb),
    'brokers_by_plan', coalesce((select jsonb_agg(jsonb_build_object('plan', coalesce(plan, 'Sem plano'), 'total', total) order by total desc) from brokers_by_plan), '[]'::jsonb),
    'leads_by_day', (select jsonb_agg(jsonb_build_object('day', day, 'total', total, 'unique', unique_leads) order by day) from leads_by_day),
    'active_listings_by_city', coalesce((select jsonb_agg(jsonb_build_object('city', city, 'total', total) order by total desc) from listings_by_city), '[]'::jsonb),
    'active_listings', (select count(*) from public.listings where status = 'active'),
    'queues', jsonb_build_object(
      'creci', (select count(*) from public.brokers where creci_status = 'pending'),
      'listings', (select count(*) from public.listings where status = 'pending_review'),
      'reports', (select count(distinct listing_id) from public.reports where status = 'open'),
      'duplicates', (select count(*) from public.duplicate_flags where status = 'open'),
      'disputes', (select count(*) from public.leads where dispute_status = 'open'),
      'visitors', (select count(*) from public.visitor_verifications where status = 'pending'),
      'reviews', (select count(distinct review_id) from public.review_reports where status = 'open')
    )
  )
$$;
revoke all on function public.admin_metrics(int) from public, anon, authenticated;
