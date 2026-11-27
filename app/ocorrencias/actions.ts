"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function finalizePendingOccurrences(): Promise<{
  success: boolean;
  message: string;
}> {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, message: "Sua sessão expirou. Entre novamente." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (
    profileError ||
    !profile?.is_active ||
    !["leader", "co_leader", "coLeader"].includes(profile.role)
  ) {
    return {
      success: false,
      message: "Somente líder ou colíder ativo pode finalizar as ocorrências pendentes.",
    };
  }

  const now = new Date().toISOString();

  const { data: finalized, error } = await supabase
    .from("war_occurrences")
    .update({
      status: "resolved",
      resolution: "Finalizada em lote pela liderança, sem aplicação automática de punição.",
      resolved_by: user.id,
      resolved_at: now,
      updated_at: now,
    })
    .eq("status", "pending")
    .select("id");

  if (error) {
    return {
      success: false,
      message: `Erro ao finalizar ocorrências: ${error.message}`,
    };
  }

  const total = finalized?.length ?? 0;
  revalidatePath("/ocorrencias");

  return {
    success: true,
    message:
      total > 0
        ? `${total} ocorrência(s) finalizada(s). Os registros foram preservados.`
        : "Não havia ocorrências pendentes para finalizar.",
  };
}
