-- =====================================================================
-- 1. Visita em imóvel de corretor precisa da aprovação do proprietário.
--    O corretor aceita o pedido, informa o contato do proprietário e o
--    portal manda um link seguro (sem login) para ele aprovar ou recusar.
--    Imóvel anunciado pelo próprio dono: a confirmação dele já basta.
-- 2. Contato público do corretor: WhatsApp, e-mail profissional, telefone
--    fixo e endereço do escritório. O celular é o confirmado por código.
-- =====================================================================

-- Contato do proprietário do imóvel (só o anunciante vê: mesma regra do endereço exato)
alter table public.listing_private
  add column owner_name text check (char_length(owner_name) <= 120),
  add column owner_phone text check (char_length(owner_phone) <= 20),
  add column owner_email text check (char_length(owner_email) <= 200);

-- Link de aprovação enviado ao proprietário. O código do link é derivado de
-- (visita, nonce) com o segredo do servidor; o banco guarda só o nonce e o hash do código,
-- então quem lê o banco não consegue montar o link.
create table public.visit_owner_approvals (
  visit_id uuid primary key references public.visits(id) on delete cascade,
  nonce text not null,
  token_hash text not null unique,
  owner_name text not null,
  channel text not null check (channel in ('email', 'whatsapp', 'email+whatsapp')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  decided_at timestamptz,
  approved boolean,
  note text check (char_length(note) <= 300)
);
alter table public.visit_owner_approvals enable row level security;
-- Sem acesso direto: só o servidor (com a chave secreta) lê e grava

-- O proprietário tem contato suficiente para receber o link?
create or replace function public.listing_owner_contact_ok(p_listing uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.listing_private p
    where p.listing_id = p_listing
      and nullif(trim(p.owner_name), '') is not null
      and (nullif(trim(p.owner_phone), '') is not null or nullif(trim(p.owner_email), '') is not null)
  )
$$;
revoke all on function public.listing_owner_contact_ok(uuid) from public, anon, authenticated;

-- Pedido: pedidos aguardando o proprietário também contam como abertos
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
    where listing_id = p_listing and visitor_id = v_uid
      and status in ('requested', 'awaiting_owner', 'confirmed') and scheduled_at > now()
  ) then
    raise exception 'VISIT_DUPLICATE' using errcode = 'P0001';
  end if;
  if (select count(*) from public.visits where visitor_id = v_uid and status in ('requested', 'awaiting_owner')) >= 5 then
    raise exception 'VISIT_TOO_MANY' using errcode = 'P0001';
  end if;

  insert into public.visits (listing_id, advertiser_id, visitor_id, scheduled_at, visitor_note, required_background)
  values (p_listing, v_listing.advertiser_id, v_uid, p_when, nullif(left(trim(coalesce(p_note, '')), 500), ''), v_rules.require_background)
  returning id into v_id;
  return v_id;
end;
$$;

-- Resposta do anunciante. Corretor que aceita: vai para "aguardando o proprietário"
create or replace function public.respond_visit(p_visit uuid, p_accept boolean, p_note text default null)
returns public.visit_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.visits;
  v_kind public.advertiser_kind;
  v_next public.visit_status;
begin
  select * into v from public.visits where id = p_visit for update;
  if v.id is null or v.advertiser_id <> auth.uid() then
    raise exception 'VISIT_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v.status <> 'requested' or v.scheduled_at <= now() then
    raise exception 'VISIT_STATE' using errcode = 'P0001';
  end if;
  select advertiser_kind into v_kind from public.listings where id = v.listing_id;

  if not p_accept then
    v_next := 'declined';
  elsif v_kind = 'owner' then
    v_next := 'confirmed';
  else
    if not public.listing_owner_contact_ok(v.listing_id) then
      raise exception 'VISIT_OWNER_CONTACT' using errcode = 'P0001';
    end if;
    v_next := 'awaiting_owner';
  end if;

  update public.visits
  set status = v_next, responded_at = now(), response_note = nullif(left(trim(coalesce(p_note, '')), 300), '')
  where id = p_visit;
  return v_next;
end;
$$;

-- Decisão do proprietário pelo link (só o servidor chama, depois de conferir o código)
create or replace function public.owner_decide_visit(p_token_hash text, p_approve boolean, p_note text default null)
returns table (decided_visit uuid, decided_status public.visit_status)
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.visit_owner_approvals;
  v public.visits;
  v_next public.visit_status;
begin
  select * into a from public.visit_owner_approvals where token_hash = p_token_hash for update;
  if a.visit_id is null then
    raise exception 'OWNER_LINK_INVALID' using errcode = 'P0001';
  end if;
  if a.decided_at is not null then
    raise exception 'OWNER_LINK_USED' using errcode = 'P0001';
  end if;
  select * into v from public.visits where id = a.visit_id for update;
  if a.expires_at <= now() or v.status <> 'awaiting_owner' or v.scheduled_at <= now() then
    raise exception 'OWNER_LINK_EXPIRED' using errcode = 'P0001';
  end if;
  v_next := case when p_approve then 'confirmed'::public.visit_status else 'declined'::public.visit_status end;
  update public.visit_owner_approvals
  set decided_at = now(), approved = p_approve, note = nullif(left(trim(coalesce(p_note, '')), 300), '')
  where visit_id = a.visit_id;
  update public.visits
  set status = v_next,
      response_note = case when p_approve then response_note else coalesce(nullif(left(trim(coalesce(p_note, '')), 300), ''), 'O proprietário não autorizou este horário.') end
  where id = a.visit_id;
  return query select a.visit_id, v_next;
end;
$$;
revoke all on function public.owner_decide_visit(text, boolean, text) from public, anon, authenticated;

-- Cancelar também vale enquanto aguarda o proprietário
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
  if v.status not in ('requested', 'awaiting_owner', 'confirmed') or v.scheduled_at <= now() then
    raise exception 'VISIT_STATE' using errcode = 'P0001';
  end if;
  update public.visits
  set status = 'cancelled', cancelled_by = auth.uid(), responded_at = coalesce(responded_at, now()),
      response_note = coalesce(nullif(left(trim(coalesce(p_note, '')), 300), ''), response_note)
  where id = p_visit;
end;
$$;

-- Visitas do anunciante, agora com a situação do link do proprietário
drop function public.advertiser_visits(int);
create function public.advertiser_visits(p_limit int default 100)
returns table (
  id uuid, listing_id uuid, listing_title text, advertiser_kind public.advertiser_kind, scheduled_at timestamptz, status public.visit_status,
  visitor_note text, response_note text, created_at timestamptz, required_background boolean,
  visitor_name text, visitor_selfie_path text, identity_approved boolean, background_clear boolean, reported boolean,
  owner_contact_ok boolean, owner_link_sent_at timestamptz, owner_link_channel text, owner_note text
)
language sql
stable
security definer
set search_path = ''
as $$
  select vi.id, vi.listing_id, l.title, l.advertiser_kind, vi.scheduled_at, vi.status, vi.visitor_note, vi.response_note, vi.created_at,
    vi.required_background, vv.full_name, vv.selfie_path,
    public.identity_approved(vi.visitor_id),
    public.background_clear(vi.visitor_id),
    exists (select 1 from public.visitor_reports r where r.visit_id = vi.id and r.reporter_id = auth.uid()),
    public.listing_owner_contact_ok(vi.listing_id),
    oa.created_at, oa.channel, oa.note
  from public.visits vi
  join public.listings l on l.id = vi.listing_id
  left join public.visitor_verifications vv on vv.profile_id = vi.visitor_id
  left join public.visit_owner_approvals oa on oa.visit_id = vi.id
  where vi.advertiser_id = auth.uid()
  order by (vi.status in ('requested', 'awaiting_owner')) desc, vi.scheduled_at desc
  limit least(greatest(p_limit, 1), 500)
$$;
revoke all on function public.advertiser_visits(int) from public, anon;
grant execute on function public.advertiser_visits(int) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Contato público do corretor
-- ---------------------------------------------------------------------
create table public.broker_contacts (
  profile_id uuid primary key references public.brokers(profile_id) on delete cascade,
  -- o celular confirmado por código também atende no WhatsApp?
  whatsapp boolean not null default true,
  public_email text check (public_email is null or (char_length(public_email) <= 200 and public_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  office_phone text check (char_length(office_phone) <= 20),
  office_address text check (char_length(office_address) <= 200),
  updated_at timestamptz not null default now()
);
create trigger broker_contacts_updated_at before update on public.broker_contacts
  for each row execute function public.set_updated_at();
alter table public.broker_contacts enable row level security;
grant select, insert, update on public.broker_contacts to authenticated;
create policy "corretor vê o próprio contato" on public.broker_contacts for select to authenticated using (profile_id = auth.uid());
create policy "corretor cria o próprio contato" on public.broker_contacts for insert to authenticated with check (profile_id = auth.uid());
create policy "corretor edita o próprio contato" on public.broker_contacts for update to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());
-- O público vê pelo servidor (botão "Ver telefone"), com limite por IP e contagem nas estatísticas
