-- =====================================================================
-- Busca com IA
--
-- O texto que a pessoa escreve é traduzido (no servidor) para os filtros
-- da busca. Dois filtros novos:
--   amenities (text[]): comodidades exigidas; o anúncio precisa ter todas.
--   prefs (text[]): preferências que NÃO excluem anúncios, só sobem na
--     ordem os que as mencionam (no título, na descrição ou nas comodidades).
--     Peso: até +1 na relevância, proporcional a quantas preferências o anúncio atende.
-- O plano do anunciante continua fora da relevância.
-- =====================================================================

-- O anúncio atende a uma preferência se o texto dele a menciona ou se
-- alguma comodidade cadastrada contém a palavra (ex.: "pet" -> "Pet friendly").
create or replace function public.listing_matches_pref(p_tsv tsvector, p_amenities text[], p_pref text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select nullif(trim(p_pref), '') is not null and (
    p_tsv @@ websearch_to_tsquery('portuguese', public.immutable_unaccent(p_pref))
    or exists (
      select 1 from unnest(p_amenities) as a(name)
      where lower(public.immutable_unaccent(a.name)) like '%' || lower(public.immutable_unaccent(trim(p_pref))) || '%'
    )
  )
$$;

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
      case when jsonb_typeof(p_filters -> 'amenities') = 'array' and jsonb_array_length(p_filters -> 'amenities') > 0
           then array(select jsonb_array_elements_text(p_filters -> 'amenities')) end as amenities,
      case when jsonb_typeof(p_filters -> 'prefs') = 'array' and jsonb_array_length(p_filters -> 'prefs') > 0
           then (array(select jsonb_array_elements_text(p_filters -> 'prefs')))[1:6] end as prefs,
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
      + case when f.prefs is not null then
          (select count(*) from unnest(f.prefs) as t(pref)
           where public.listing_matches_pref(l.search_tsv, l.amenities, t.pref))::float8 / cardinality(f.prefs)
        else 0 end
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
    and (f.amenities is null or l.amenities @> f.amenities)
    and (f.bbox is null or extensions.st_intersects(l.geom_public, f.bbox))
$$;

-- Quais preferências cada anúncio da página atende (para mostrar no cartão)
create or replace function public.pref_matches(p_ids uuid[], p_prefs text[])
returns table (id uuid, pref text)
language sql
stable
set search_path = ''
as $$
  select l.id, t.pref
  from public.listings l
  cross join unnest(p_prefs[1:6]) as t(pref)
  where l.id = any (p_ids[1:100])
    and l.status = 'active'
    and public.listing_matches_pref(l.search_tsv, l.amenities, t.pref)
$$;

grant execute on function public.listing_matches_pref(tsvector, text[], text) to anon, authenticated;
grant execute on function public.search_candidates(jsonb) to anon, authenticated;
grant execute on function public.pref_matches(uuid[], text[]) to anon, authenticated;
