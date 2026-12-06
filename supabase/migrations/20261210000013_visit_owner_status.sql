-- Novo estado da visita: o corretor aceitou e falta a aprovação do proprietário do imóvel.
-- (Fica em arquivo próprio porque um valor novo de enum só pode ser usado depois do commit.)
alter type public.visit_status add value if not exists 'awaiting_owner' after 'requested';
