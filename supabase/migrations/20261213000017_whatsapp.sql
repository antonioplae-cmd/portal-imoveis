-- Passo 2: WhatsApp oficial (Cloud API da Meta)
-- Código de confirmação e avisos ao anunciante pelo WhatsApp, com acompanhamento da entrega
-- (o webhook da Meta avisa: enviada, entregue, lida ou falhou).

alter table public.otp_challenges
  add column if not exists provider text,
  add column if not exists provider_message_id text,
  add column if not exists delivery_status text check (delivery_status in ('accepted', 'sent', 'delivered', 'read', 'failed')),
  add column if not exists delivery_error_code integer,
  add column if not exists delivery_error text,
  add column if not exists delivery_updated_at timestamptz;

create index if not exists otp_challenges_provider_message_idx
  on public.otp_challenges (provider_message_id) where provider_message_id is not null;

alter table public.notifications_log
  add column if not exists provider_message_id text,
  add column if not exists delivery_status text check (delivery_status in ('accepted', 'sent', 'delivered', 'read', 'failed')),
  add column if not exists delivery_error_code integer,
  add column if not exists delivery_updated_at timestamptz;

create index if not exists notifications_log_provider_message_idx
  on public.notifications_log (provider_message_id) where provider_message_id is not null;

-- Autorização ativa para avisos pelo WhatsApp (uma por pessoa)
create index if not exists consents_whatsapp_active_idx
  on public.consents (profile_id) where purpose = 'whatsapp_notifications' and revoked_at is null;

/**
 * Aviso de entrega vindo do webhook. Não volta atrás: "entregue" que chega depois de "lida" é ignorado.
 * Devolve quantas linhas mudaram (código de confirmação e histórico de avisos).
 */
create or replace function public.whatsapp_delivery_update(p_message_id text, p_status text, p_error_code integer default null, p_error text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rank integer := case p_status when 'sent' then 1 when 'delivered' then 2 when 'read' then 3 when 'failed' then 4 else null end;
  v_otp integer;
  v_log integer;
begin
  if v_rank is null or p_message_id is null then
    return 0;
  end if;

  update public.otp_challenges
     set delivery_status = p_status,
         delivery_error_code = coalesce(p_error_code, delivery_error_code),
         delivery_error = coalesce(left(p_error, 300), delivery_error),
         delivery_updated_at = now()
   where provider_message_id = p_message_id
     and coalesce(case delivery_status when 'accepted' then 0 when 'sent' then 1 when 'delivered' then 2 when 'read' then 3 when 'failed' then 4 end, -1) < v_rank;
  get diagnostics v_otp = row_count;

  update public.notifications_log
     set delivery_status = p_status,
         delivery_error_code = coalesce(p_error_code, delivery_error_code),
         error = case when p_status = 'failed' then coalesce(left(p_error, 300), error, 'falha na entrega') else error end,
         delivery_updated_at = now()
   where provider_message_id = p_message_id
     and coalesce(case delivery_status when 'accepted' then 0 when 'sent' then 1 when 'delivered' then 2 when 'read' then 3 when 'failed' then 4 end, -1) < v_rank;
  get diagnostics v_log = row_count;

  return v_otp + v_log;
end;
$$;

revoke execute on function public.whatsapp_delivery_update(text, text, integer, text) from public, anon, authenticated;
grant execute on function public.whatsapp_delivery_update(text, text, integer, text) to service_role;

/**
 * Pedido de saída ("SAIR") recebido no WhatsApp: encerra as autorizações de avisos daquele número.
 * Devolve quantas autorizações foram encerradas.
 */
create or replace function public.whatsapp_opt_out(p_phone_e164 text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.consents
     set revoked_at = now()
   where purpose = 'whatsapp_notifications'
     and revoked_at is null
     and subject_phone_e164 = p_phone_e164;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.whatsapp_opt_out(text) from public, anon, authenticated;
grant execute on function public.whatsapp_opt_out(text) to service_role;
