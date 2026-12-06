import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = {
  id: string;
  email: string | null;
  fullName: string | null;
  role: "buyer" | "broker" | "owner" | "agency_admin" | "investor" | "admin";
};

/** Usuário logado (validado pelo servidor do Supabase) ou null. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (error || !sub) return null;
  const { data: profile } = await supabase.from("profiles").select("full_name, role, suspended_at").eq("id", sub).maybeSingle();
  // Conta suspensa pela equipe: o login já é bloqueado no Auth; uma sessão aberta antes deixa de valer aqui
  if (profile?.suspended_at) return null;
  return {
    id: sub,
    email: (data.claims.email as string | undefined) ?? null,
    fullName: profile?.full_name ?? null,
    role: (profile?.role as CurrentUser["role"]) ?? "buyer",
  };
});

export const ROLE_LABEL: Record<CurrentUser["role"], string> = {
  buyer: "Comprador",
  broker: "Corretor",
  owner: "Proprietário",
  agency_admin: "Imobiliária",
  investor: "Investidor",
  admin: "Administrador",
};
