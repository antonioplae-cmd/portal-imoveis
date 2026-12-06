-- =====================================================================
-- Apoio ao cadastro sem e-mail de confirmação (versão de teste):
-- localizar a conta pelo e-mail para confirmá-la pelo servidor.
-- =====================================================================
create or replace function public.auth_user_id_by_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1;
$$;
revoke all on function public.auth_user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.auth_user_id_by_email(text) to service_role;
