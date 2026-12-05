-- =====================================================================
-- Dados de referência: cidades, bairros iniciais e planos
-- (São Paulo é a cidade de lançamento; Campinas entra para testar
--  o que depende de várias cidades.)
-- Os valores dos planos espelham src/config/plans.ts.
-- =====================================================================

insert into public.cities (name, uf, slug, center, default_zoom, launched) values
  ('São Paulo', 'SP', 'sao-paulo', extensions.st_setsrid(extensions.st_makepoint(-46.6555, -23.5629), 4326), 12, true),
  ('Campinas', 'SP', 'campinas', extensions.st_setsrid(extensions.st_makepoint(-47.0608, -22.9056), 4326), 12, false);

insert into public.neighborhoods (city_id, name, slug, center)
select c.id, n.name, public.slugify(n.name), extensions.st_setsrid(extensions.st_makepoint(n.lng, n.lat), 4326)
from (values
  ('sao-paulo', 'Pinheiros',      -23.5667, -46.6917),
  ('sao-paulo', 'Vila Madalena',  -23.5530, -46.6910),
  ('sao-paulo', 'Vila Mariana',   -23.5891, -46.6346),
  ('sao-paulo', 'Moema',          -23.6009, -46.6650),
  ('sao-paulo', 'Itaim Bibi',     -23.5840, -46.6780),
  ('sao-paulo', 'Perdizes',       -23.5360, -46.6770),
  ('sao-paulo', 'Santana',        -23.5020, -46.6250),
  ('sao-paulo', 'Tatuapé',        -23.5400, -46.5760),
  ('sao-paulo', 'Mooca',          -23.5590, -46.5990),
  ('sao-paulo', 'Brooklin',       -23.6120, -46.6890),
  ('sao-paulo', 'Butantã',        -23.5710, -46.7080),
  ('sao-paulo', 'Bela Vista',     -23.5610, -46.6460),
  ('sao-paulo', 'Lapa',           -23.5250, -46.7040),
  ('sao-paulo', 'Saúde',          -23.6180, -46.6390),
  ('campinas',  'Cambuí',         -22.8935, -47.0505),
  ('campinas',  'Centro',         -22.9056, -47.0608),
  ('campinas',  'Taquaral',       -22.8730, -47.0560),
  ('campinas',  'Barão Geraldo',  -22.8190, -47.0790)
) as n(city_slug, name, lat, lng)
join public.cities c on c.slug = n.city_slug;

insert into public.plans
  (id, audience, name, price_cents, max_active_listings, weekly_boosts, boost_band, feed_videos, feed_priority, max_seats, max_cities, alert_frequency, sort_order)
values
  ('gratis',       'broker',   'Grátis',       0,     5,    0,  'none',     false, 0, 1,    null, null,        10),
  ('essencial',    'broker',   'Essencial',    9900,  30,   2,  'home',     true,  1, 1,    null, null,        20),
  ('destaque',     'broker',   'Destaque',     24900, 100,  10, 'destaque', true,  2, 1,    null, null,        30),
  ('topo',         'broker',   'Topo',         49900, null, 30, 'topo',     true,  3, 1,    null, null,        40),
  ('imobiliaria',  'broker',   'Imobiliária',  99000, null, 50, 'topo',     true,  3, 10,   null, null,        50),
  ('proprietario', 'owner',    'Proprietário', 3900,  1,    0,  'none',     false, 0, 1,    null, null,        60),
  ('radar',        'investor', 'Radar',        4900,  null, 0,  'none',     false, 0, null, 1,    'daily',     70),
  ('investidor',   'investor', 'Investidor',   14900, null, 0,  'none',     false, 0, null, 5,    'immediate', 80),
  ('profissional', 'investor', 'Profissional', 39900, null, 0,  'none',     false, 0, null, null, 'immediate', 90);
