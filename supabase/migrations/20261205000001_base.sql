-- =====================================================================
-- Base: extensões, enums, funções utilitárias
-- =====================================================================

create extension if not exists postgis with schema extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- unaccent() não é IMMUTABLE; este wrapper permite usar em índices e colunas geradas
create or replace function public.immutable_unaccent(text)
returns text
language sql
immutable
parallel safe
strict
set search_path = ''
as $$ select extensions.unaccent('extensions.unaccent'::regdictionary, $1) $$;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type public.user_role as enum ('buyer', 'broker', 'owner', 'agency_admin', 'investor', 'admin');
create type public.creci_status as enum ('pending', 'approved', 'rejected');
create type public.plan_audience as enum ('broker', 'owner', 'investor');
create type public.search_band as enum ('standard', 'destaque', 'topo');
create type public.boost_band as enum ('none', 'home', 'destaque', 'topo');
create type public.alert_frequency as enum ('daily', 'immediate');
create type public.subscription_status as enum ('trialing', 'active', 'past_due', 'canceled', 'expired');
create type public.listing_purpose as enum ('sale', 'rent');
create type public.property_type as enum ('apartment', 'house', 'condo_house', 'studio', 'penthouse', 'land', 'commercial', 'farm');
create type public.listing_status as enum ('draft', 'pending_review', 'active', 'paused', 'sold', 'rented', 'removed');
create type public.paused_reason as enum ('expired', 'manual', 'plan_limit', 'moderation');
create type public.advertiser_kind as enum ('broker', 'owner');
create type public.media_kind as enum ('photo', 'video');
create type public.lead_status as enum ('new', 'contacted', 'visit_scheduled', 'lost', 'closed');
create type public.dispute_status as enum ('open', 'accepted', 'rejected');
create type public.report_reason as enum ('fake', 'sold', 'wrong_price', 'wrong_photos', 'offensive', 'other');
create type public.review_status as enum ('open', 'resolved', 'dismissed');
create type public.duplicate_status as enum ('open', 'confirmed', 'dismissed');
create type public.event_type as enum ('view', 'contact_click', 'phone_reveal', 'share', 'favorite', 'video_view');
create type public.lead_distribution as enum ('listing_owner', 'round_robin');

-- ---------------------------------------------------------------------
-- updated_at automático
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Faixa de quartos usada no selo de preço e nos comparáveis
create or replace function public.bedroom_bucket(bedrooms int)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when bedrooms is null or bedrooms <= 1 then '0-1'
    when bedrooms = 2 then '2'
    when bedrooms = 3 then '3'
    else '4+'
  end
$$;

-- Slug simples (minúsculas, sem acento, hífens)
create or replace function public.slugify(value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select trim(both '-' from regexp_replace(lower(public.immutable_unaccent(coalesce(value, ''))), '[^a-z0-9]+', '-', 'g'))
$$;
