-- =====================================================================
-- Visitas com identidade confirmada e avaliação de corretores
--
-- 1. Verificação do visitante: nome, CPF (só o hash), data de nascimento,
--    foto do documento e selfie. O servidor confere; o anunciante só vê
--    o nome, a selfie e o selo "identidade confirmada".
-- 2. Antecedentes criminais: só quando o anunciante exige. O portal consulta
--    um provedor com o consentimento da pessoa e guarda só o resultado
--    (válido por 90 dias). Nada é mostrado ao anunciante além de "conferido".
-- 3. Visitas: pedido, confirmação, cancelamento, realizada / não compareceu,
--    denúncia de visitante.
-- 4. Avaliações: nota de 1 a 5 só para quem teve visita com o corretor,
--    resposta pública do corretor e denúncia moderada pela equipe.
-- =====================================================================

create type public.identity_status as enum ('pending', 'approved', 'rejected');
create type public.background_status as enum ('pending', 'clear', 'review', 'denied', 'error');
create type public.visit_status as enum ('requested', 'confirmed', 'declined', 'cancelled', 'done', 'no_show');
create type public.review_visibility as enum ('published', 'removed');

-- ---------------------------------------------------------------------
-- 1. Identidade do visitante
-- ---------------------------------------------------------------------
create table public.visitor_verifications (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  full_name text not null check (char_length(full_name) between 5 and 120),
  cpf_hash text not null,
  birth_date date not null,
  document_path text not null,
  selfie_path text not null,
  status public.identity_status not null default 'pending',
  -- conferência automática (provedor ou simulada) ou "manual"
  source text not null default 'manual',
  rejection_reason text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  -- bloqueado pela equipe (denúncias): não agenda mais visitas
  blocked_at timestamptz,
  blocked_reason text,
  is_sample boolean not null default false,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Um CPF, uma conta (cadastros recusados não contam)
create unique index visitor_verifications_cpf_idx on public.visitor_verifications(cpf_hash) where status <> 'rejected';
create trigger visitor_verifications_updated_at before update on public.visitor_verifications
  for each row execute function public.set_updated_at();

alter table public.visitor_verifications enable row level security;
grant select on public.visitor_verifications to authenticated;
create policy "visitante vê a própria verificação" on public.visitor_verifications for select to authenticated
  using (profile_id = auth.uid() or public.is_admin());
-- Envio e decisão só pelo servidor

create or replace function public.identity_approved(p_profile uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.visitor_verifications v
    where v.profile_id = p_profile and v.status = 'approved' and v.blocked_at is null
  )
$$;
revoke all on function public.identity_approved(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Antecedentes
-- ---------------------------------------------------------------------
create table public.background_checks (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null,
  reference text,
  status public.background_status not null default 'pending',
  -- só para a equipe, apagado depois da decisão
  findings jsonb,
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  expires_at timestamptz,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz
);
create index background_checks_profile_idx on public.background_checks(profile_id, requested_at desc);

alter table public.background_checks enable row level security;
grant select (id, profile_id, status, requested_at, completed_at, expires_at) on public.background_checks to authenticated;
create policy "visitante vê o status das próprias consultas" on public.background_checks for select to authenticated
  using (profile_id = auth.uid());

create or replace function public.background_clear(p_profile uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.background_checks b
    where b.profile_id = p_profile and b.status = 'clear' and b.expires_at > now()
  )
$$;
revoke all on function public.background_clear(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Visitas
-- ---------------------------------------------------------------------
create table public.visit_settings (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  accepts_visits boolean not null default true,
  require_background boolean not null default false,
  updated_at timestamptz not null default now()
);
create trigger visit_settings_updated_at before update on public.visit_settings
  for each row execute function public.set_updated_at();
alter table public.visit_settings enable row level security;
grant select, insert, update on public.visit_settings to authenticated;
create policy "anunciante vê as próprias regras de visita" on public.visit_settings for select to authenticated
  using (profile_id = auth.uid());
create policy "anunciante cria as próprias regras de visita" on public.visit_settings for insert to authenticated
  with check (profile_id = auth.uid());
create policy "anunciante muda as próprias regras de visita" on public.visit_settings for update to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

-- Regras de visita de um anúncio (para a página do imóvel)
create or replace function public.listing_visit_rules(p_listing uuid)
returns table (accepts_visits boolean, require_background boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(s.accepts_visits, true), coalesce(s.require_background, false)
  from public.listings l
  left join public.visit_settings s on s.profile_id = l.advertiser_id
  where l.id = p_listing and l.status = 'active'
$$;
grant execute on function public.listing_visit_rules(uuid) to anon, authenticated;

create table public.visits (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  advertiser_id uuid not null references public.profiles(id) on delete cascade,
  visitor_id uuid not null references public.profiles(id) on delete cascade,
  scheduled_at timestamptz not null,
  status public.visit_status not null default 'requested',
  visitor_note text check (char_length(visitor_note) <= 500),
  required_background boolean not null default false,
  response_note text check (char_length(response_note) <= 300),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  cancelled_by uuid references public.profiles(id),
  finished_at timestamptz
);
create index visits_advertiser_idx on public.visits(advertiser_id, scheduled_at desc);
create index visits_visitor_idx on public.visits(visitor_id, scheduled_at desc);

alter table public.visits enable row level security;
grant select on public.visits to authenticated;
create policy "visitante e anunciante veem a visita" on public.visits for select to authenticated
  using (visitor_id = auth.uid() or advertiser_id = auth.uid() or public.is_admin());
-- Mudanças só pelas funções abaixo

create table public.visitor_reports (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.visits(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  visitor_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(reason) between 5 and 1000),
  status public.review_status not null default 'open',
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (visit_id, reporter_id)
);
alter table public.visitor_reports enable row level security;
grant select on public.visitor_reports to authenticated;
create policy "quem denunciou vê a denúncia" on public.visitor_reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin());

-- Pedir visita: identidade confirmada, antecedentes se o anunciante exigir,
-- horário entre 7h e 20h (Brasília), de 2 horas a 60 dias à frente
create or replace function public.request_visit(p_listing uuid, p_when timestamptz, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_listing public.listings;
  v_rules record;
  v_local timestamp;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'VISIT_LOGIN' using errcode = 'P0001';
  end if;
  select * into v_listing from public.listings where id = p_listing and status = 'active';
  if v_listing.id is null then
    raise exception 'VISIT_LISTING' using errcode = 'P0001';
  end if;
  if v_listing.advertiser_id = v_uid then
    raise exception 'VISIT_OWN_LISTING' using errcode = 'P0001';
  end if;
  select * into v_rules from public.listing_visit_rules(p_listing);
  if not v_rules.accepts_visits then
    raise exception 'VISIT_CLOSED' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.visitor_verifications where profile_id = v_uid and blocked_at is not null) then
    raise exception 'VISIT_BLOCKED' using errcode = 'P0001';
  end if;
  if not public.identity_approved(v_uid) then
    raise exception 'VISIT_IDENTITY' using errcode = 'P0001';
  end if;
  if v_rules.require_background and not public.background_clear(v_uid) then
    raise exception 'VISIT_BACKGROUND' using errcode = 'P0001';
  end if;

  v_local := p_when at time zone 'America/Sao_Paulo';
  if p_when < now() + interval '2 hours' or p_when > now() + interval '60 days'
     or extract(hour from v_local) < 7 or extract(hour from v_local) >= 20 then
    raise exception 'VISIT_TIME' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.visits
    where listing_id = p_listing and visitor_id = v_uid and status in ('requested', 'confirmed') and scheduled_at > now()
  ) then
    raise exception 'VISIT_DUPLICATE' using errcode = 'P0001';
  end if;
  if (select count(*) from public.visits where visitor_id = v_uid and status = 'requested') >= 5 then
    raise exception 'VISIT_TOO_MANY' using errcode = 'P0001';
  end if;

  insert into public.visits (listing_id, advertiser_id, visitor_id, scheduled_at, visitor_note, required_background)
  values (p_listing, v_listing.advertiser_id, v_uid, p_when, nullif(left(trim(coalesce(p_note, '')), 500), ''), v_rules.require_background)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.request_visit(uuid, timestamptz, text) from public, anon;
grant execute on function public.request_visit(uuid, timestamptz, text) to authenticated;

-- Anunciante confirma ou recusa
create or replace function public.respond_visit(p_visit uuid, p_accept boolean, p_note text default null)
returns public.visit_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.visits;
begin
  select * into v from public.visits where id = p_visit for update;
  if v.id is null or v.advertiser_id <> auth.uid() then
    raise exception 'VISIT_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v.status <> 'requested' or v.scheduled_at <= now() then
    raise exception 'VISIT_STATE' using errcode = 'P0001';
  end if;
  update public.visits
  set status = case when p_accept then 'confirmed'::public.visit_status else 'declined'::public.visit_status end,
      responded_at = now(),
      response_note = nullif(left(trim(coalesce(p_note, '')), 300), '')
  where id = p_visit;
  return case when p_accept then 'confirmed'::public.visit_status else 'declined'::public.visit_status end;
end;
$$;
revoke all on function public.respond_visit(uuid, boolean, text) from public, anon;
grant execute on function public.respond_visit(uuid, boolean, text) to authenticated;

-- Qualquer um dos dois cancela antes do horário
create or replace function public.cancel_visit(p_visit uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.visits;
begin
  select * into v from public.visits where id = p_visit for update;
  if v.id is null or auth.uid() not in (v.advertiser_id, v.visitor_id) then
    raise exception 'VISIT_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v.status not in ('requested', 'confirmed') or v.scheduled_at <= now() then
    raise exception 'VISIT_STATE' using errcode = 'P0001';
  end if;
  update public.visits
  set status = 'cancelled', cancelled_by = auth.uid(), responded_at = coalesce(responded_at, now()),
      response_note = coalesce(nullif(left(trim(coalesce(p_note, '')), 300), ''), response_note)
  where id = p_visit;
end;
$$;
revoke all on function public.cancel_visit(uuid, text) from public, anon;
grant execute on function public.cancel_visit(uuid, text) to authenticated;

-- Depois do horário, o anunciante marca se a visita aconteceu
create or replace function public.finish_visit(p_visit uuid, p_happened boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.visits;
begin
  select * into v from public.visits where id = p_visit for update;
  if v.id is null or v.advertiser_id <> auth.uid() then
    raise exception 'VISIT_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v.status <> 'confirmed' or v.scheduled_at > now() then
    raise exception 'VISIT_STATE' using errcode = 'P0001';
  end if;
  update public.visits
  set status = case when p_happened then 'done'::public.visit_status else 'no_show'::public.visit_status end, finished_at = now()
  where id = p_visit;
end;
$$;
revoke all on function public.finish_visit(uuid, boolean) from public, anon;
grant execute on function public.finish_visit(uuid, boolean) to authenticated;

-- Denúncia de visitante (vai para a equipe, que pode bloquear)
create or replace function public.report_visitor(p_visit uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.visits;
begin
  select * into v from public.visits where id = p_visit;
  if v.id is null or v.advertiser_id <> auth.uid() then
    raise exception 'VISIT_NOT_FOUND' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'REPORT_REASON' using errcode = 'P0001';
  end if;
  insert into public.visitor_reports (visit_id, reporter_id, visitor_id, reason)
  values (p_visit, auth.uid(), v.visitor_id, left(trim(p_reason), 1000))
  on conflict (visit_id, reporter_id) do update set reason = excluded.reason, status = 'open';
end;
$$;
revoke all on function public.report_visitor(uuid, text) from public, anon;
grant execute on function public.report_visitor(uuid, text) to authenticated;

-- Visitas do anunciante, com o que ele pode ver do visitante
create or replace function public.advertiser_visits(p_limit int default 100)
returns table (
  id uuid, listing_id uuid, listing_title text, scheduled_at timestamptz, status public.visit_status,
  visitor_note text, response_note text, created_at timestamptz, required_background boolean,
  visitor_name text, visitor_selfie_path text, identity_approved boolean, background_clear boolean, reported boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select vi.id, vi.listing_id, l.title, vi.scheduled_at, vi.status, vi.visitor_note, vi.response_note, vi.created_at,
    vi.required_background, vv.full_name, vv.selfie_path,
    public.identity_approved(vi.visitor_id),
    public.background_clear(vi.visitor_id),
    exists (select 1 from public.visitor_reports r where r.visit_id = vi.id and r.reporter_id = auth.uid())
  from public.visits vi
  join public.listings l on l.id = vi.listing_id
  left join public.visitor_verifications vv on vv.profile_id = vi.visitor_id
  where vi.advertiser_id = auth.uid()
  order by (vi.status = 'requested') desc, vi.scheduled_at desc
  limit least(greatest(p_limit, 1), 500)
$$;
revoke all on function public.advertiser_visits(int) from public, anon;
grant execute on function public.advertiser_visits(int) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Avaliações de corretores
-- ---------------------------------------------------------------------
create table public.broker_reviews (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(profile_id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  visit_id uuid references public.visits(id) on delete set null,
  -- "Maria S.": nome curto guardado no momento da avaliação
  reviewer_name text not null,
  rating smallint not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 1000),
  status public.review_visibility not null default 'published',
  reply text check (char_length(reply) <= 1000),
  replied_at timestamptz,
  removed_reason text,
  removed_by uuid references public.profiles(id),
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (broker_id, reviewer_id)
);
create index broker_reviews_broker_idx on public.broker_reviews(broker_id, created_at desc);
create trigger broker_reviews_updated_at before update on public.broker_reviews
  for each row execute function public.set_updated_at();

alter table public.broker_reviews enable row level security;
grant select (id, broker_id, reviewer_name, rating, comment, status, reply, replied_at, created_at, updated_at) on public.broker_reviews to anon, authenticated;
grant select (reviewer_id, visit_id) on public.broker_reviews to authenticated;
create policy "avaliações publicadas são públicas" on public.broker_reviews for select
  using (status = 'published' or reviewer_id = auth.uid() or broker_id = auth.uid() or public.is_admin());

create table public.review_reports (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.broker_reviews(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(reason) between 5 and 1000),
  status public.review_status not null default 'open',
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (review_id, reporter_id)
);
alter table public.review_reports enable row level security;
grant select on public.review_reports to authenticated;
create policy "quem denunciou vê a denúncia da avaliação" on public.review_reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin());

-- Nota média por corretor (só avaliações publicadas)
create table public.broker_rating_stats (
  broker_id uuid primary key references public.brokers(profile_id) on delete cascade,
  reviews int not null,
  average numeric(3, 2) not null,
  updated_at timestamptz not null default now()
);
alter table public.broker_rating_stats enable row level security;
grant select on public.broker_rating_stats to anon, authenticated;
create policy "nota média pública" on public.broker_rating_stats for select using (true);

create or replace function public.refresh_broker_rating(p_broker uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.broker_rating_stats where broker_id = p_broker;
  insert into public.broker_rating_stats (broker_id, reviews, average)
  select p_broker, count(*), round(avg(rating)::numeric, 2)
  from public.broker_reviews
  where broker_id = p_broker and status = 'published'
  having count(*) > 0;
end;
$$;
revoke all on function public.refresh_broker_rating(uuid) from public, anon, authenticated;

create or replace function public.broker_reviews_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.refresh_broker_rating(old.broker_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and (tg_op = 'INSERT' or new.broker_id <> old.broker_id or new.rating <> old.rating or new.status <> old.status) then
    perform public.refresh_broker_rating(new.broker_id);
  end if;
  return null;
end;
$$;
create trigger broker_reviews_sync after insert or update or delete on public.broker_reviews
  for each row execute function public.broker_reviews_sync();

-- Quem pode avaliar: teve visita com o corretor que aconteceu (ou cujo horário
-- confirmado já passou), ou um pedido que ficou 48 horas sem resposta.
-- Visitas marcadas como "não compareceu" não contam.
create or replace function public.review_eligible_visit(p_reviewer uuid, p_broker uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select v.id
  from public.visits v
  where v.visitor_id = p_reviewer and v.advertiser_id = p_broker
    and (
      v.status = 'done'
      or (v.status = 'confirmed' and v.scheduled_at < now() - interval '1 hour')
      or (v.status = 'requested' and v.created_at < now() - interval '48 hours')
    )
  order by v.scheduled_at desc
  limit 1
$$;
revoke all on function public.review_eligible_visit(uuid, uuid) from public, anon, authenticated;

create or replace function public.can_review_broker(p_broker uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and auth.uid() <> p_broker and public.review_eligible_visit(auth.uid(), p_broker) is not null
$$;
grant execute on function public.can_review_broker(uuid) to authenticated;

-- Cria ou edita a própria avaliação
create or replace function public.submit_review(p_broker uuid, p_rating int, p_comment text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_visit uuid;
  v_name text;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'REVIEW_LOGIN' using errcode = 'P0001';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'REVIEW_RATING' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.brokers where profile_id = p_broker and creci_status = 'approved') or p_broker = v_uid then
    raise exception 'REVIEW_BROKER' using errcode = 'P0001';
  end if;
  v_visit := public.review_eligible_visit(v_uid, p_broker);
  if v_visit is null then
    raise exception 'REVIEW_NOT_ELIGIBLE' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.broker_reviews where broker_id = p_broker and reviewer_id = v_uid and status = 'removed') then
    raise exception 'REVIEW_REMOVED' using errcode = 'P0001';
  end if;

  -- "Maria Souza" -> "Maria S."
  select coalesce(
    nullif(trim(split_part(trim(vv.full_name), ' ', 1) ||
      case when position(' ' in trim(vv.full_name)) > 0
           then ' ' || upper(left(regexp_replace(trim(vv.full_name), '^.*\s', ''), 1)) || '.' else '' end), ''),
    'Visitante')
  into v_name
  from public.visitor_verifications vv where vv.profile_id = v_uid;

  insert into public.broker_reviews (broker_id, reviewer_id, visit_id, reviewer_name, rating, comment)
  values (p_broker, v_uid, v_visit, coalesce(v_name, 'Visitante'), p_rating, nullif(left(trim(coalesce(p_comment, '')), 1000), ''))
  on conflict (broker_id, reviewer_id) do update
    set rating = excluded.rating, comment = excluded.comment, visit_id = excluded.visit_id
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.submit_review(uuid, int, text) from public, anon;
grant execute on function public.submit_review(uuid, int, text) to authenticated;

-- Resposta pública do corretor
create or replace function public.reply_review(p_review uuid, p_reply text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.broker_reviews
  set reply = nullif(left(trim(coalesce(p_reply, '')), 1000), ''), replied_at = now()
  where id = p_review and broker_id = auth.uid() and status = 'published';
  if not found then
    raise exception 'REVIEW_NOT_FOUND' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function public.reply_review(uuid, text) from public, anon;
grant execute on function public.reply_review(uuid, text) to authenticated;

-- Denúncia de avaliação (a avaliação continua no ar até a equipe decidir)
create or replace function public.report_review(p_review uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'REVIEW_LOGIN' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'REPORT_REASON' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.broker_reviews where id = p_review and status = 'published') then
    raise exception 'REVIEW_NOT_FOUND' using errcode = 'P0001';
  end if;
  insert into public.review_reports (review_id, reporter_id, reason)
  values (p_review, auth.uid(), left(trim(p_reason), 1000))
  on conflict (review_id, reporter_id) do update set reason = excluded.reason, status = 'open';
end;
$$;
revoke all on function public.report_review(uuid, text) from public, anon;
grant execute on function public.report_review(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Nota do corretor nos cartões (colunas novas no fim da view)
-- ---------------------------------------------------------------------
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
  pe.comparables as price_comparables,
  pe.ratio as price_ratio,
  pe.median_price_per_m2 as price_median_m2,
  -- Nota do corretor
  rs.average as advertiser_rating,
  coalesce(rs.reviews, 0) as advertiser_reviews
from public.listings l
join public.cities c on c.id = l.city_id
join public.neighborhoods n on n.id = l.neighborhood_id
left join public.brokers b on b.profile_id = l.advertiser_id and l.advertiser_kind = 'broker'
left join public.owners o on o.profile_id = l.advertiser_id and l.advertiser_kind = 'owner'
left join public.listing_price_evals pe on pe.listing_id = l.id
left join public.broker_rating_stats rs on rs.broker_id = b.profile_id;
grant select on public.listing_cards to anon, authenticated;
