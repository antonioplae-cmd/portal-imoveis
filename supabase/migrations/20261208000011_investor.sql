-- =====================================================================
-- Fase 4: investidor
--   1. Selo de preço: avaliação de cada anúncio ativo contra os parecidos
--      do bairro (mesma finalidade, tipo e faixa de quartos, sem ele mesmo).
--      Mantida em dia por gatilho (só o grupo afetado é recalculado) e pelo
--      job diário. Os limiares (85%, 115%, mínimo de 5) ficam no código
--      (src/config/rules.ts) e são passados às consultas.
--   2. Plano do investidor e limite de cidades nos alertas.
--   3. Oportunidades e casamento de alertas (investidor e busca salva).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Avaliação de preço por anúncio
-- ---------------------------------------------------------------------
create table public.listing_price_evals (
  listing_id uuid primary key references public.listings(id) on delete cascade,
  comparables int not null,
  median_price_per_m2 numeric(14, 2),
  p25_price_per_m2 numeric(14, 2),
  p75_price_per_m2 numeric(14, 2),
  -- preço/m² do anúncio ÷ mediana dos comparáveis (nulo sem comparáveis)
  ratio numeric(8, 4),
  computed_at timestamptz not null default now()
);
create index listing_price_evals_ratio_idx on public.listing_price_evals(ratio);

alter table public.listing_price_evals enable row level security;
grant select on public.listing_price_evals to anon, authenticated;
create policy "avaliação de preço pública" on public.listing_price_evals for select using (true);

-- Recalcula um grupo (bairro + tipo + finalidade + faixa de quartos)
create or replace function public.refresh_price_group(
  p_neighborhood uuid, p_type public.property_type, p_purpose public.listing_purpose, p_bucket text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Anúncios do grupo que não estão mais ativos perdem a avaliação
  delete from public.listing_price_evals e
  using public.listings l
  where e.listing_id = l.id and l.status <> 'active'
    and l.neighborhood_id = p_neighborhood and l.property_type = p_type and l.purpose = p_purpose
    and public.bedroom_bucket(l.bedrooms) = p_bucket;

  insert into public.listing_price_evals as e
    (listing_id, comparables, median_price_per_m2, p25_price_per_m2, p75_price_per_m2, ratio, computed_at)
  select
    l.id,
    count(o.id),
    percentile_cont(0.5) within group (order by o.price_per_m2),
    percentile_cont(0.25) within group (order by o.price_per_m2),
    percentile_cont(0.75) within group (order by o.price_per_m2),
    l.price_per_m2 / nullif(percentile_cont(0.5) within group (order by o.price_per_m2), 0),
    now()
  from public.listings l
  left join public.listings o
    on o.neighborhood_id = l.neighborhood_id and o.property_type = l.property_type and o.purpose = l.purpose
   and public.bedroom_bucket(o.bedrooms) = public.bedroom_bucket(l.bedrooms)
   and o.status = 'active' and o.id <> l.id
  where l.status = 'active'
    and l.neighborhood_id = p_neighborhood and l.property_type = p_type and l.purpose = p_purpose
    and public.bedroom_bucket(l.bedrooms) = p_bucket
  group by l.id, l.price_per_m2
  on conflict (listing_id) do update set
    comparables = excluded.comparables,
    median_price_per_m2 = excluded.median_price_per_m2,
    p25_price_per_m2 = excluded.p25_price_per_m2,
    p75_price_per_m2 = excluded.p75_price_per_m2,
    ratio = excluded.ratio,
    computed_at = excluded.computed_at;

  -- Estatística do grupo inteiro (cache para páginas de bairro e análises)
  delete from public.price_stats
  where neighborhood_id = p_neighborhood and property_type = p_type and purpose = p_purpose and bedroom_bucket = p_bucket;
  insert into public.price_stats
    (city_id, neighborhood_id, property_type, purpose, bedroom_bucket, median_price_per_m2, p25_price_per_m2, p75_price_per_m2, sample_size)
  select
    min(l.city_id::text)::uuid, p_neighborhood, p_type, p_purpose, p_bucket,
    percentile_cont(0.5) within group (order by l.price_per_m2),
    percentile_cont(0.25) within group (order by l.price_per_m2),
    percentile_cont(0.75) within group (order by l.price_per_m2),
    count(*)
  from public.listings l
  where l.status = 'active'
    and l.neighborhood_id = p_neighborhood and l.property_type = p_type and l.purpose = p_purpose
    and public.bedroom_bucket(l.bedrooms) = p_bucket
  having count(*) > 0;
end;
$$;
revoke all on function public.refresh_price_group(uuid, public.property_type, public.listing_purpose, text) from public, anon, authenticated;

-- Tudo de uma vez (job diário e carga inicial)
create or replace function public.refresh_all_price_evals()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  g record;
  n int := 0;
begin
  delete from public.listing_price_evals e using public.listings l where e.listing_id = l.id and l.status <> 'active';
  delete from public.price_stats where true;
  for g in
    select distinct neighborhood_id, property_type, purpose, public.bedroom_bucket(bedrooms) as bucket
    from public.listings where status = 'active'
  loop
    perform public.refresh_price_group(g.neighborhood_id, g.property_type, g.purpose, g.bucket);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.refresh_all_price_evals() from public, anon, authenticated;

-- Gatilho: só recalcula quando muda algo que afeta o preço por m² ou o grupo
create or replace function public.listings_price_eval_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  same_group boolean := false;
begin
  if tg_op = 'UPDATE' then
    if old.status is not distinct from new.status and old.price_cents = new.price_cents and old.area_m2 = new.area_m2
       and old.bedrooms = new.bedrooms and old.property_type = new.property_type and old.purpose = new.purpose
       and old.neighborhood_id = new.neighborhood_id then
      return null;
    end if;
    same_group := old.neighborhood_id = new.neighborhood_id and old.property_type = new.property_type
      and old.purpose = new.purpose and public.bedroom_bucket(old.bedrooms) = public.bedroom_bucket(new.bedrooms);
    if new.status <> 'active' then
      delete from public.listing_price_evals where listing_id = new.id;
    end if;
  end if;

  if tg_op in ('UPDATE', 'DELETE') and old.status = 'active' and not (same_group and new.status = 'active') then
    perform public.refresh_price_group(old.neighborhood_id, old.property_type, old.purpose, public.bedroom_bucket(old.bedrooms));
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.status = 'active' then
    perform public.refresh_price_group(new.neighborhood_id, new.property_type, new.purpose, public.bedroom_bucket(new.bedrooms));
  end if;
  return null;
end;
$$;

create trigger listings_price_eval
  after insert or update or delete on public.listings
  for each row execute function public.listings_price_eval_sync();

-- Cartão do anúncio com as colunas do selo (acrescentadas no fim)
create or replace view public.listing_cards with (security_invoker = true) as
select
  l.id,
  l.title,
  l.purpose,
  l.property_type,
  l.price_cents,
  l.condo_fee_cents,
  l.iptu_cents,
  l.area_m2,
  l.bedrooms,
  l.suites,
  l.bathrooms,
  l.parking_spots,
  l.price_per_m2,
  l.city_id,
  c.slug as city_slug,
  c.name as city_name,
  c.uf as city_uf,
  l.neighborhood_id,
  n.slug as neighborhood_slug,
  n.name as neighborhood_name,
  extensions.st_y(l.geom_public) as lat,
  extensions.st_x(l.geom_public) as lng,
  l.geom_public,
  l.show_exact_address,
  l.advertiser_id,
  l.advertiser_kind,
  l.agency_id,
  coalesce(b.display_name, o.display_name) as advertiser_name,
  b.slug as broker_slug,
  b.creci,
  b.creci_uf,
  coalesce(b.creci_status = 'approved', false) as broker_verified,
  b.avatar_path as advertiser_avatar,
  l.status,
  l.published_at,
  l.confirmed_at,
  l.expires_at,
  case when l.boost_until > now() then l.boost_band else 'none'::public.boost_band end as active_boost,
  l.photo_count,
  l.has_video,
  l.is_sample,
  l.search_tsv,
  l.created_at,
  (
    select m.storage_path from public.listing_media m
    where m.listing_id = l.id and m.kind = 'photo'
    order by m.position
    limit 1
  ) as cover_path,
  -- Selo de preço (Fase 4): comparáveis sem o próprio anúncio
  pe.comparables as price_comparables,
  pe.ratio as price_ratio,
  pe.median_price_per_m2 as price_median_m2
from public.listings l
join public.cities c on c.id = l.city_id
join public.neighborhoods n on n.id = l.neighborhood_id
left join public.brokers b on b.profile_id = l.advertiser_id and l.advertiser_kind = 'broker'
left join public.owners o on o.profile_id = l.advertiser_id and l.advertiser_kind = 'owner'
left join public.listing_price_evals pe on pe.listing_id = l.id;

grant select on public.listing_cards to anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Plano do investidor
-- ---------------------------------------------------------------------
create or replace function public.investor_plan(p_profile uuid)
returns public.plans
language sql
stable
security definer
set search_path = ''
as $$
  select p.*
  from public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.audience = 'investor' and s.profile_id = p_profile and public.subscription_live_until(s) > now()
  order by p.sort_order desc
  limit 1
$$;
revoke all on function public.investor_plan(uuid) from public, anon, authenticated;

create or replace function public.my_investor_plan()
returns public.plans
language sql
stable
security definer
set search_path = ''
as $$ select * from public.investor_plan(auth.uid()) $$;
revoke all on function public.my_investor_plan() from public, anon;
grant execute on function public.my_investor_plan() to authenticated;

-- Regras dos alertas do investidor: plano vigente, limite de cidades, desconto entre 5% e 60%
create or replace function public.investor_alerts_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan public.plans;
  v_cities int;
  v_total int;
begin
  v_plan := public.investor_plan(new.profile_id);
  if v_plan.id is null then
    raise exception 'ALERT_NO_PLAN' using errcode = 'P0001';
  end if;
  if new.min_discount_pct < 5 or new.min_discount_pct > 60 then
    raise exception 'ALERT_DISCOUNT_RANGE' using errcode = 'P0001';
  end if;
  if new.min_price_cents is not null and new.max_price_cents is not null and new.min_price_cents > new.max_price_cents then
    raise exception 'ALERT_PRICE_RANGE' using errcode = 'P0001';
  end if;

  select count(*) into v_total from public.investor_alerts where profile_id = new.profile_id and id <> new.id;
  if v_total >= 20 then
    raise exception 'ALERT_TOO_MANY' using errcode = 'P0001';
  end if;

  if new.active and v_plan.max_cities is not null then
    select count(distinct city_id) into v_cities
    from (
      select city_id from public.investor_alerts where profile_id = new.profile_id and active and id <> new.id
      union all select new.city_id
    ) x;
    if v_cities > v_plan.max_cities then
      raise exception 'ALERT_CITY_LIMIT' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger investor_alerts_check
  before insert or update on public.investor_alerts
  for each row execute function public.investor_alerts_check();

-- ---------------------------------------------------------------------
-- 3. Oportunidades (só para quem tem plano de investidor vigente)
-- ---------------------------------------------------------------------
create or replace function public.investor_opportunities(
  p_city text,
  p_purpose public.listing_purpose default 'sale',
  p_types public.property_type[] default null,
  p_min_discount numeric default 15,
  p_below_ratio numeric default 0.85,
  p_min_comparables int default 5,
  p_limit int default 24,
  p_offset int default 0
)
returns setof jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  if (public.my_investor_plan()).id is null then
    raise exception 'INVESTOR_PLAN_REQUIRED' using errcode = 'P0001';
  end if;
  return query
  select public.card_json(lc)
    || jsonb_build_object('discount_pct', round((1 - lc.price_ratio) * 100, 1), 'total_count', count(*) over ())
  from public.listing_cards lc
  where lc.status = 'active'
    and lc.city_slug = p_city
    and lc.purpose = p_purpose
    and (p_types is null or cardinality(p_types) = 0 or lc.property_type = any (p_types))
    and lc.price_comparables >= p_min_comparables
    and lc.price_ratio < p_below_ratio
    and lc.price_ratio <= 1 - p_min_discount / 100.0
  order by lc.price_ratio asc, lc.id
  limit least(greatest(p_limit, 1), 1000)
  offset greatest(p_offset, 0);
end;
$$;
revoke all on function public.investor_opportunities(text, public.listing_purpose, public.property_type[], numeric, numeric, int, int, int) from public, anon;
grant execute on function public.investor_opportunities(text, public.listing_purpose, public.property_type[], numeric, numeric, int, int, int) to authenticated;

-- Comparáveis de um anúncio (para a análise do investidor)
create or replace function public.listing_comparables(p_listing uuid, p_limit int default 12)
returns setof jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  if (public.my_investor_plan()).id is null then
    raise exception 'INVESTOR_PLAN_REQUIRED' using errcode = 'P0001';
  end if;
  return query
  select public.card_json(lc)
  from public.listings l
  join public.listing_cards lc
    on lc.neighborhood_id = l.neighborhood_id and lc.property_type = l.property_type and lc.purpose = l.purpose
   and public.bedroom_bucket(lc.bedrooms) = public.bedroom_bucket(l.bedrooms)
   and lc.status = 'active' and lc.id <> l.id
  where l.id = p_listing
  order by abs(lc.price_per_m2 - l.price_per_m2) asc, lc.id
  limit least(greatest(p_limit, 1), 50);
end;
$$;
revoke all on function public.listing_comparables(uuid, int) from public, anon;
grant execute on function public.listing_comparables(uuid, int) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Alertas: o que cada alerta ainda não recebeu (só o servidor chama)
-- ---------------------------------------------------------------------
create or replace function public.investor_alert_matches(
  p_frequencies public.alert_frequency[],
  p_below_ratio numeric default 0.85,
  p_min_comparables int default 5
)
returns table (alert_id uuid, profile_id uuid, listing_id uuid, discount_pct numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.profile_id, l.id, round((1 - e.ratio) * 100, 1)
  from public.investor_alerts a
  cross join lateral (select (public.investor_plan(a.profile_id)).*) p
  join public.listings l on l.city_id = a.city_id and l.purpose = a.purpose and l.status = 'active'
  join public.listing_price_evals e on e.listing_id = l.id
  where a.active
    and p.id is not null
    and p.alert_frequency = any (p_frequencies)
    and (cardinality(a.property_types) = 0 or l.property_type = any (a.property_types))
    and (a.min_price_cents is null or l.price_cents >= a.min_price_cents)
    and (a.max_price_cents is null or l.price_cents <= a.max_price_cents)
    and e.comparables >= p_min_comparables
    and e.ratio < p_below_ratio
    and e.ratio <= 1 - a.min_discount_pct / 100.0
    and l.published_at >= a.created_at
    and not exists (
      select 1 from public.alert_deliveries d
      where d.alert_kind = 'investor' and d.alert_id = a.id and d.listing_id = l.id
    )
  order by a.id, e.ratio
$$;
revoke all on function public.investor_alert_matches(public.alert_frequency[], numeric, int) from public, anon, authenticated;

-- Buscas salvas (comprador): imóveis novos desde o último aviso
alter table public.saved_searches add column query text not null default '';

create or replace function public.saved_search_matches()
returns table (search_id uuid, profile_id uuid, listing_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.profile_id, l.id
  from public.saved_searches s
  cross join lateral public.search_candidates(s.filters) c
  join public.listings l on l.id = c.id
  where s.notify
    and l.published_at > coalesce(s.last_notified_at, s.created_at)
    and not exists (
      select 1 from public.alert_deliveries d
      where d.alert_kind = 'search' and d.alert_id = s.id and d.listing_id = l.id
    )
  order by s.id, l.published_at desc
$$;
revoke all on function public.saved_search_matches() from public, anon, authenticated;

-- No máximo 10 buscas salvas por pessoa
create or replace function public.saved_searches_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.saved_searches where profile_id = new.profile_id) >= 10 then
    raise exception 'SAVED_SEARCH_LIMIT' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger saved_searches_check before insert on public.saved_searches
  for each row execute function public.saved_searches_check();

-- Análise por IA (planos Investidor e Profissional): cache por anúncio, só o servidor lê e grava
create table public.listing_ai_analyses (
  listing_id uuid primary key references public.listings(id) on delete cascade,
  content text not null,
  ratio numeric(8, 4),
  source text not null,
  created_at timestamptz not null default now()
);
alter table public.listing_ai_analyses enable row level security;

-- Carga inicial
select public.refresh_all_price_evals();
