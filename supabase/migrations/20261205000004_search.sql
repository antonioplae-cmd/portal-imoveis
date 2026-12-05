-- =====================================================================
-- Busca
--
-- Ordenação justa (ver /como-ordenamos):
--   1. Faixas pagas identificadas ("Topo", "Destaque") com no máximo N
--      anúncios por página, em rodízio diário entre os elegíveis.
--   2. Dentro de cada faixa e na lista geral, a ordem segue a relevância
--      (ou a ordenação escolhida pelo usuário).
--   3. Nenhum anúncio ativo que bate com os filtros é escondido.
-- A montagem final das faixas acontece em src/lib/domain/ranking.ts.
-- =====================================================================

-- Cartão de anúncio: o que a busca, a home e as vitrines precisam.
-- security_invoker: as regras de RLS das tabelas de origem valem para quem consulta.
create view public.listing_cards with (security_invoker = true) as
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
  ) as cover_path
from public.listings l
join public.cities c on c.id = l.city_id
join public.neighborhoods n on n.id = l.neighborhood_id
left join public.brokers b on b.profile_id = l.advertiser_id and l.advertiser_kind = 'broker'
left join public.owners o on o.profile_id = l.advertiser_id and l.advertiser_kind = 'owner';

grant select on public.listing_cards to anon, authenticated;

-- ---------------------------------------------------------------------
-- Candidatos: anúncios ativos que batem com os filtros, com a relevância.
--
-- Filtros aceitos (jsonb):
--   city (slug), neighborhoods (slugs[]), purpose (sale|rent), types (property_type[]),
--   price_min, price_max (centavos), bedrooms_min, bathrooms_min, parking_min,
--   area_min, area_max, advertiser_kind (broker|owner), advertiser_id (uuid),
--   q (texto livre), bbox ([oeste, sul, leste, norte]).
--
-- Relevância (0 a ~3):
--   + 2 x aderência ao texto buscado (ts_rank)
--   + 0,5 x atualização (1 = confirmado hoje, 0 = há 30 dias ou mais)
--   + 0,2 x fotos (10 ou mais fotos = completo)
--   + 0,1 se tem vídeo
-- O plano do anunciante NÃO entra na relevância.
-- ---------------------------------------------------------------------
create or replace function public.search_candidates(p_filters jsonb)
returns table (id uuid, relevance double precision)
language sql
stable
set search_path = ''
as $$
  with f as (
    select
      nullif(p_filters ->> 'city', '') as city,
      case when jsonb_typeof(p_filters -> 'neighborhoods') = 'array' and jsonb_array_length(p_filters -> 'neighborhoods') > 0
           then array(select jsonb_array_elements_text(p_filters -> 'neighborhoods')) end as neighborhoods,
      nullif(p_filters ->> 'purpose', '')::public.listing_purpose as purpose,
      case when jsonb_typeof(p_filters -> 'types') = 'array' and jsonb_array_length(p_filters -> 'types') > 0
           then array(select jsonb_array_elements_text(p_filters -> 'types'))::public.property_type[] end as types,
      (p_filters ->> 'price_min')::bigint as price_min,
      (p_filters ->> 'price_max')::bigint as price_max,
      (p_filters ->> 'bedrooms_min')::int as bedrooms_min,
      (p_filters ->> 'bathrooms_min')::int as bathrooms_min,
      (p_filters ->> 'parking_min')::int as parking_min,
      (p_filters ->> 'area_min')::numeric as area_min,
      (p_filters ->> 'area_max')::numeric as area_max,
      nullif(p_filters ->> 'advertiser_kind', '')::public.advertiser_kind as advertiser_kind,
      nullif(p_filters ->> 'advertiser_id', '')::uuid as advertiser_id,
      case when nullif(trim(p_filters ->> 'q'), '') is not null
           then websearch_to_tsquery('portuguese', public.immutable_unaccent(p_filters ->> 'q')) end as query,
      case when jsonb_typeof(p_filters -> 'bbox') = 'array' and jsonb_array_length(p_filters -> 'bbox') = 4
           then extensions.st_makeenvelope(
             (p_filters -> 'bbox' ->> 0)::float8, (p_filters -> 'bbox' ->> 1)::float8,
             (p_filters -> 'bbox' ->> 2)::float8, (p_filters -> 'bbox' ->> 3)::float8, 4326) end as bbox
  )
  select
    l.id,
    (case when f.query is not null then ts_rank(l.search_tsv, f.query) * 2 else 0 end)
      + 0.5 * greatest(0, 1 - extract(epoch from (now() - coalesce(l.confirmed_at, l.published_at, l.created_at))) / (30 * 86400.0))
      + 0.2 * least(l.photo_count, 10) / 10.0
      + 0.1 * (l.has_video::int)
      as relevance
  from public.listings l
  join public.cities c on c.id = l.city_id
  join public.neighborhoods n on n.id = l.neighborhood_id
  cross join f
  where l.status = 'active'
    and (f.city is null or c.slug = f.city)
    and (f.neighborhoods is null or n.slug = any (f.neighborhoods))
    and (f.purpose is null or l.purpose = f.purpose)
    and (f.types is null or l.property_type = any (f.types))
    and (f.price_min is null or l.price_cents >= f.price_min)
    and (f.price_max is null or l.price_cents <= f.price_max)
    and (f.bedrooms_min is null or l.bedrooms >= f.bedrooms_min)
    and (f.bathrooms_min is null or l.bathrooms >= f.bathrooms_min)
    and (f.parking_min is null or l.parking_spots >= f.parking_min)
    and (f.area_min is null or l.area_m2 >= f.area_min)
    and (f.area_max is null or l.area_m2 <= f.area_max)
    and (f.advertiser_kind is null or l.advertiser_kind = f.advertiser_kind)
    and (f.advertiser_id is null or l.advertiser_id = f.advertiser_id)
    and (f.query is null or l.search_tsv @@ f.query)
    and (f.bbox is null or extensions.st_intersects(l.geom_public, f.bbox))
$$;

-- Remove colunas internas do cartão antes de devolver ao cliente
create or replace function public.card_json(c public.listing_cards)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select to_jsonb(c) - 'search_tsv' - 'geom_public'
$$;

-- ---------------------------------------------------------------------
-- Lista geral (todas as faixas juntas), paginada, com total
-- p_sort: relevance | price_asc | price_desc | recent | area_desc
-- ---------------------------------------------------------------------
create or replace function public.search_listings(
  p_filters jsonb default '{}'::jsonb,
  p_sort text default 'relevance',
  p_limit int default 24,
  p_offset int default 0
)
returns setof jsonb
language sql
stable
set search_path = ''
as $$
  select public.card_json(lc)
    || jsonb_build_object('relevance', round(s.relevance::numeric, 4), 'total_count', count(*) over ())
  from public.search_candidates(p_filters) s
  join public.listing_cards lc on lc.id = s.id
  order by
    case when p_sort = 'price_asc' then lc.price_cents end asc nulls last,
    case when p_sort = 'price_desc' then lc.price_cents end desc nulls last,
    case when p_sort = 'recent' then lc.published_at end desc nulls last,
    case when p_sort = 'area_desc' then lc.area_m2 end desc nulls last,
    s.relevance desc,
    lc.id
  limit least(greatest(p_limit, 1), 60)
  offset greatest(p_offset, 0)
$$;

-- ---------------------------------------------------------------------
-- Faixa paga de uma página: até p_limit anúncios com destaque ativo na
-- faixa pedida, em rodízio. A ordem do rodízio muda a cada dia e cada
-- página mostra o próximo grupo, voltando ao início quando acaba.
-- ---------------------------------------------------------------------
create or replace function public.search_band(
  p_filters jsonb,
  p_band public.boost_band,
  p_limit int default 3,
  p_page int default 0
)
returns setof jsonb
language sql
stable
set search_path = ''
as $$
  with base as (
    select lc, s.relevance
    from public.search_candidates(p_filters) s
    join public.listing_cards lc on lc.id = s.id
    where lc.active_boost = p_band
  ),
  ranked as (
    select lc, relevance,
      row_number() over (order by md5((lc).id::text || current_date::text)) - 1 as rn,
      count(*) over () as n
    from base
  )
  select public.card_json(lc)
    || jsonb_build_object('relevance', round(relevance::numeric, 4), 'band_pool_size', n)
  from ranked
  order by ((rn - (greatest(p_page, 0)::bigint * p_limit) % n) + n) % n
  limit least(greatest(p_limit, 0), 12)
$$;

-- ---------------------------------------------------------------------
-- Destaques da home de uma cidade (qualquer destaque ativo: home,
-- destaque ou topo), com "Topo" primeiro e rodízio diário.
-- ---------------------------------------------------------------------
create or replace function public.featured_listings(p_city_slug text, p_limit int default 8)
returns setof jsonb
language sql
stable
set search_path = ''
as $$
  select public.card_json(lc)
  from public.listing_cards lc
  where lc.status = 'active'
    and lc.city_slug = p_city_slug
    and lc.active_boost <> 'none'
  order by
    case lc.active_boost when 'topo' then 0 when 'destaque' then 1 else 2 end,
    md5(lc.id::text || current_date::text)
  limit least(greatest(p_limit, 1), 24)
$$;

grant execute on function public.search_candidates(jsonb) to anon, authenticated;
grant execute on function public.card_json(public.listing_cards) to anon, authenticated;
grant execute on function public.search_listings(jsonb, text, int, int) to anon, authenticated;
grant execute on function public.search_band(jsonb, public.boost_band, int, int) to anon, authenticated;
grant execute on function public.featured_listings(text, int) to anon, authenticated;
