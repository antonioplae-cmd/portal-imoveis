import "server-only";
import { notFound } from "next/navigation";
import { getCurrentUser } from "./auth";

/** Páginas e ações de administração: só perfil admin. Para os demais, a página "não existe". */
export async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") notFound();
  return user;
}
