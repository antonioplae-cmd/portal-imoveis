-- =====================================================================
-- Tabelas
-- Valores monetários em centavos (bigint).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Localização
-- ---------------------------------------------------------------------
create table public.cities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  uf char(2) not null,
  slug text not null unique,
  center extensions.geometry(Point, 4326) not null,
  default_zoom int not null default 12,
  launched boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.neighborhoods (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references public.cities(id) on delete cascade,
  name text not null,
  slug text not null,
  center extensions.geometry(Point, 4326),
  created_at timestamptz not null default now(),
  unique (city_id, slug)
);
create index neighborhoods_city_idx on public.neighborhoods(city_id);

-- ---------------------------------------------------------------------
-- Pessoas
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.user_role not null default 'buyer',
  full_name text,
  phone text,
  phone_verified_at timestamptz,
  city_id uuid references public.cities(id),
  avatar_path text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create table public.agencies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  creci_juridico text,
  owner_profile_id uuid not null references public.profiles(id),
  logo_path text,
  lead_distribution public.lead_distribution not null default 'listing_owner',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger agencies_updated_at before update on public.agencies
  for each row execute function public.set_updated_at();

create table public.brokers (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  display_name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  avatar_path text,
  bio text,
  creci text not null,
  creci_uf char(2) not null,
  creci_status public.creci_status not null default 'pending',
  creci_reviewed_by uuid references public.profiles(id),
  creci_reviewed_at timestamptz,
  creci_rejection_reason text,
  agency_id uuid references public.agencies(id) on delete set null,
  city_id uuid references public.cities(id),
  show_exact_address_default boolean not null default false,
  is_founder boolean not null default false,
  founder_granted_at timestamptz,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creci, creci_uf)
);
create index brokers_agency_idx on public.brokers(agency_id);
create trigger brokers_updated_at before update on public.brokers
  for each row execute function public.set_updated_at();

-- Proprietário pessoa física anunciando o próprio imóvel
create table public.owners (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  display_name text not null,
  cpf_hash text unique,
  ownership_declared_at timestamptz,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger owners_updated_at before update on public.owners
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Planos e cobrança
-- ---------------------------------------------------------------------
create table public.plans (
  id text primary key,
  audience public.plan_audience not null,
  name text not null,
  price_cents bigint not null check (price_cents >= 0),
  max_active_listings int,              -- nulo = ilimitado
  weekly_boosts int not null default 0,
  boost_band public.boost_band not null default 'none',
  feed_videos boolean not null default false,
  feed_priority int not null default 0,
  max_seats int,
  max_cities int,                        -- investidor; nulo = ilimitado
  alert_frequency public.alert_frequency,
  features jsonb not null default '{}'::jsonb,
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger plans_updated_at before update on public.plans
  for each row execute function public.set_updated_at();

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete cascade,
  agency_id uuid references public.agencies(id) on delete cascade,
  plan_id text not null references public.plans(id),
  audience public.plan_audience not null,
  status public.subscription_status not null default 'active',
  provider text not null,                -- asaas | founder | manual | sample
  provider_customer_id text,
  provider_subscription_id text unique,
  billing_type text,
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  canceled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((profile_id is not null) <> (agency_id is not null))
);
-- No máximo uma assinatura vigente por dono e por público
create unique index subscriptions_one_live_per_profile
  on public.subscriptions(profile_id, audience)
  where status in ('trialing', 'active', 'past_due') and profile_id is not null;
create unique index subscriptions_one_live_per_agency
  on public.subscriptions(agency_id, audience)
  where status in ('trialing', 'active', 'past_due') and agency_id is not null;
create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function public.set_updated_at();

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  provider_payment_id text unique,
  amount_cents bigint not null,
  status text not null,
  billing_type text,
  due_date date,
  paid_at timestamptz,
  invoice_url text,
  created_at timestamptz not null default now()
);
create index payments_subscription_idx on public.payments(subscription_id);

create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text not null,
  type text not null,
  payload jsonb not null,
  processed_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  unique (provider, provider_event_id)
);

-- ---------------------------------------------------------------------
-- Imóveis
-- ---------------------------------------------------------------------
create table public.listings (
  id uuid primary key default gen_random_uuid(),
  advertiser_id uuid not null references public.profiles(id) on delete cascade,
  advertiser_kind public.advertiser_kind not null,
  agency_id uuid references public.agencies(id) on delete set null,

  purpose public.listing_purpose not null,
  property_type public.property_type not null,
  price_cents bigint not null check (price_cents > 0),
  condo_fee_cents bigint check (condo_fee_cents >= 0),
  iptu_cents bigint check (iptu_cents >= 0),

  area_m2 numeric(10, 2) not null check (area_m2 > 0),
  bedrooms int not null default 0 check (bedrooms >= 0),
  suites int not null default 0 check (suites >= 0),
  bathrooms int not null default 0 check (bathrooms >= 0),
  parking_spots int not null default 0 check (parking_spots >= 0),
  amenities text[] not null default '{}',

  city_id uuid not null references public.cities(id),
  neighborhood_id uuid not null references public.neighborhoods(id),
  -- Ponto público: exato ou deslocado 150-300 m, conforme show_exact_address.
  -- O endereço exato fica em listing_private, visível só para o anunciante.
  geom_public extensions.geometry(Point, 4326) not null,
  show_exact_address boolean not null default false,

  title text not null check (char_length(title) between 10 and 120),
  description text not null default '',
  ai_generated boolean not null default false,

  status public.listing_status not null default 'draft',
  paused_reason public.paused_reason,
  published_at timestamptz,
  confirmed_at timestamptz,
  expires_at timestamptz,

  boost_band public.boost_band not null default 'none',
  boost_until timestamptz,

  photo_count int not null default 0,
  has_video boolean not null default false,
  price_per_m2 numeric(14, 2) generated always as (round(price_cents / 100.0 / area_m2, 2)) stored,
  search_tsv tsvector generated always as (
    setweight(to_tsvector('portuguese', public.immutable_unaccent(coalesce(title, ''))), 'A') ||
    setweight(to_tsvector('portuguese', public.immutable_unaccent(coalesce(description, ''))), 'B')
  ) stored,

  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index listings_search_idx on public.listings(city_id, purpose, status);
create index listings_comparables_idx on public.listings(neighborhood_id, property_type, purpose, bedrooms) where status = 'active';
create index listings_advertiser_idx on public.listings(advertiser_id, status);
create index listings_expiry_idx on public.listings(status, expires_at);
create index listings_geom_idx on public.listings using gist(geom_public);
create index listings_tsv_idx on public.listings using gin(search_tsv);
create trigger listings_updated_at before update on public.listings
  for each row execute function public.set_updated_at();

create table public.listing_private (
  listing_id uuid primary key references public.listings(id) on delete cascade,
  cep text,
  street text,
  number text,
  complement text,
  address_normalized text,
  geom_exact extensions.geometry(Point, 4326),
  updated_at timestamptz not null default now()
);
create index listing_private_address_idx on public.listing_private(address_normalized);
create trigger listing_private_updated_at before update on public.listing_private
  for each row execute function public.set_updated_at();

create table public.listing_media (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  kind public.media_kind not null,
  storage_path text not null,
  position int not null default 0,
  width int,
  height int,
  duration_s numeric(6, 1),
  alt_text text,
  dhash text,                  -- 16 caracteres hex (64 bits)
  sha256 text,
  poster_path text,
  created_at timestamptz not null default now()
);
create index listing_media_listing_idx on public.listing_media(listing_id, kind, position);
create index listing_media_dhash_idx on public.listing_media(dhash) where dhash is not null;

-- Mantém photo_count e has_video em listings
create or replace function public.refresh_listing_media_counts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid := coalesce(new.listing_id, old.listing_id);
begin
  update public.listings l set
    photo_count = (select count(*) from public.listing_media m where m.listing_id = target and m.kind = 'photo'),
    has_video = exists (select 1 from public.listing_media m where m.listing_id = target and m.kind = 'video')
  where l.id = target;
  return null;
end;
$$;
create trigger listing_media_counts after insert or update or delete on public.listing_media
  for each row execute function public.refresh_listing_media_counts();

create table public.boosts (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  advertiser_id uuid not null references public.profiles(id) on delete cascade,
  band public.boost_band not null,
  week_start date not null,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index boosts_quota_idx on public.boosts(advertiser_id, week_start);

create table public.price_stats (
  city_id uuid not null references public.cities(id) on delete cascade,
  neighborhood_id uuid not null references public.neighborhoods(id) on delete cascade,
  property_type public.property_type not null,
  purpose public.listing_purpose not null,
  bedroom_bucket text not null,
  median_price_per_m2 numeric(14, 2) not null,
  p25_price_per_m2 numeric(14, 2),
  p75_price_per_m2 numeric(14, 2),
  sample_size int not null,
  computed_at timestamptz not null default now(),
  primary key (neighborhood_id, property_type, purpose, bedroom_bucket)
);

-- ---------------------------------------------------------------------
-- Leads e consentimento
-- ---------------------------------------------------------------------
create table public.otp_challenges (
  id uuid primary key default gen_random_uuid(),
  phone_e164 text not null,
  code_hash text not null,
  purpose text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  verified_at timestamptz,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index otp_phone_idx on public.otp_challenges(phone_e164, created_at desc);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  advertiser_id uuid not null references public.profiles(id) on delete cascade,
  agency_id uuid references public.agencies(id) on delete set null,
  buyer_profile_id uuid references public.profiles(id) on delete set null,
  buyer_name text not null,
  buyer_phone_e164 text not null,
  phone_verified_at timestamptz not null,
  message text,
  status public.lead_status not null default 'new',
  duplicate_of uuid references public.leads(id) on delete set null,
  sender_is_broker boolean not null default false,
  disputed_at timestamptz,
  dispute_reason text,
  dispute_status public.dispute_status,
  source text not null default 'listing',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index leads_advertiser_idx on public.leads(advertiser_id, created_at desc);
create index leads_dedup_idx on public.leads(advertiser_id, buyer_phone_e164, created_at desc);
create trigger leads_updated_at before update on public.leads
  for each row execute function public.set_updated_at();

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  subject_phone_e164 text,
  profile_id uuid references public.profiles(id) on delete set null,
  purpose text not null,
  text_version text not null,
  text_snapshot text not null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  ip_hash text,
  user_agent text,
  lead_id uuid references public.leads(id) on delete set null
);
create index consents_phone_idx on public.consents(subject_phone_e164);

-- ---------------------------------------------------------------------
-- Comprador e investidor
-- ---------------------------------------------------------------------
create table public.favorites (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, listing_id)
);

create table public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  filters jsonb not null,
  notify boolean not null default true,
  last_notified_at timestamptz,
  created_at timestamptz not null default now()
);
create index saved_searches_profile_idx on public.saved_searches(profile_id);

create table public.investor_alerts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  city_id uuid not null references public.cities(id),
  property_types public.property_type[] not null default '{}',
  purpose public.listing_purpose not null default 'sale',
  min_price_cents bigint,
  max_price_cents bigint,
  min_discount_pct numeric(5, 2) not null default 15,
  active boolean not null default true,
  last_run_at timestamptz,
  created_at timestamptz not null default now()
);
create index investor_alerts_profile_idx on public.investor_alerts(profile_id);

create table public.alert_deliveries (
  id uuid primary key default gen_random_uuid(),
  alert_kind text not null,
  alert_id uuid not null,
  listing_id uuid not null references public.listings(id) on delete cascade,
  sent_at timestamptz not null default now(),
  unique (alert_kind, alert_id, listing_id)
);

-- ---------------------------------------------------------------------
-- Moderação, métricas e controle
-- ---------------------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  reporter_profile_id uuid references public.profiles(id) on delete set null,
  reason public.report_reason not null,
  details text,
  status public.review_status not null default 'open',
  resolved_by uuid references public.profiles(id),
  resolution_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index reports_status_idx on public.reports(status, created_at);

create table public.duplicate_flags (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  other_listing_id uuid not null references public.listings(id) on delete cascade,
  reason text not null,          -- address | photo | both
  score numeric(5, 2),
  status public.duplicate_status not null default 'open',
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (listing_id, other_listing_id)
);

create table public.events (
  id bigserial primary key,
  listing_id uuid references public.listings(id) on delete cascade,
  advertiser_id uuid references public.profiles(id) on delete cascade,
  type public.event_type not null,
  session_hash text,
  created_at timestamptz not null default now()
);
create index events_listing_idx on public.events(listing_id, type, created_at);
create index events_advertiser_idx on public.events(advertiser_id, created_at);

create table public.notifications_log (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete set null,
  channel text not null,      -- email | whatsapp
  template text not null,
  recipient text not null,
  payload jsonb,
  sent_at timestamptz not null default now(),
  error text
);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);

create table public.audit_log (
  id bigserial primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_table text,
  target_id text,
  details jsonb,
  created_at timestamptz not null default now()
);
