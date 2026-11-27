
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getAuthenticatedClient() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Sua sessão expirou. Entre novamente.");
  }

  return { supabase, user };
}

async function getAuthorizedClient() {
  const { supabase, user } = await getAuthenticatedClient();

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (error || !profile?.is_active) {
    throw new Error("Não foi possível validar sua permissão.");
  }

  const role = (profile.role ?? "").trim().toLowerCase();

  if (!["leader", "co_leader", "coleader"].includes(role)) {
    throw new Error(
      "Somente líder ou colíder ativo pode gerenciar os ganchos."
    );
  }

  return { supabase, user };
}

function getSaoPauloDate(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
}

function calculateReturnDate(appliedOn: string, durationWars: number | null) {
  if (durationWars === null) return null;

  const [year, month, day] = appliedOn.split("-").map(Number);
  const returnDate = new Date(
    Date.UTC(year, month - 1, day + durationWars * 2)
  );

  return returnDate.toISOString().slice(0, 10);
}

export async function updateHook(input: {
  id: string;
  member_name: string;
  punishment_label: string;
  duration_wars: number | null;
  reason: string;
  return_date: string;
  source_note: string;
}) {
  try {
    if (!UUID_PATTERN.test(input.id)) {
      throw new Error("Identificador de registro inválido.");
    }

    const memberName = input.member_name.trim();
    const punishmentLabel = input.punishment_label.trim();

    if (!memberName || !punishmentLabel) {
      throw new Error("Preencha o membro e a punição.");
    }

    if (
      memberName.length > 200 ||
      punishmentLabel.length > 200 ||
      input.reason.length > 5000 ||
      input.source_note.length > 5000
    ) {
      throw new Error("Um dos campos excede o limite permitido.");
    }

    if (
      input.duration_wars !== null &&
      (!Number.isInteger(input.duration_wars) ||
        input.duration_wars < 0 ||
        input.duration_wars > 10000)
    ) {
      throw new Error("A duração deve ser um número inteiro válido.");
    }

    if (
      input.return_date &&
      !/^\d{4}-\d{2}-\d{2}$/.test(input.return_date)
    ) {
      throw new Error("A data de retorno é inválida.");
    }

    const { supabase, user } = await getAuthorizedClient();

    const { data, error } = await supabase
      .from("punishments")
      .update({
        member_name: memberName,
        punishment_label: punishmentLabel,
        duration_wars: input.duration_wars,
        reason: input.reason.trim() || null,
        return_date: input.return_date || null,
        source_note: input.source_note.trim() || null,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.id)
      .eq("status", "active")
      .select("id")
      .maybeSingle();

    if (error) throw new Error(error.message);

    if (!data) {
      throw new Error(
        "Registro não encontrado, já não está ativo ou você não tem permissão."
      );
    }

    revalidatePath("/ganchos");
    revalidatePath("/historico");

    return { success: true as const };
  } catch (error) {
    return {
      success: false as const,
      error:
        error instanceof Error
          ? error.message
          : "Não foi possível atualizar o gancho.",
    };
  }
}

export async function cancelHook(id: string) {
  try {
    if (!UUID_PATTERN.test(id)) {
      throw new Error("Identificador de registro inválido.");
    }

    const { supabase, user } = await getAuthorizedClient();

    const { data, error } = await supabase
      .from("punishments")
      .update({
        status: "cancelled",
        cancellation_reason: "hook_deactivated",
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("status", "active")
      .select("id")
      .maybeSingle();

    if (error) throw new Error(error.message);

    if (!data) {
      throw new Error(
        "Registro não encontrado, já não está ativo ou você não tem permissão."
      );
    }

    revalidatePath("/ganchos");
    revalidatePath("/historico");

    return { success: true as const };
  } catch (error) {
    return {
      success: false as const,
      error:
        error instanceof Error
          ? error.message
          : "Não foi possível cancelar o gancho.",
    };
  }
}

export async function createHook(input: {
  member_name: string;
  punishment_label: string;
  duration_wars: number | null;
  reason: string;
}) {
  try {
    const memberName = input.member_name.trim();
    const punishmentLabel = input.punishment_label.trim();
    const historyPunishmentLabel = /gancho/i.test(punishmentLabel)
  ? punishmentLabel
  : `Gancho - ${punishmentLabel}`;

    if (!memberName || !punishmentLabel) {
      throw new Error("Preencha o jogador e a punição.");
    }

    if (
      memberName.length > 200 ||
      punishmentLabel.length > 200 ||
      input.reason.length > 5000
    ) {
      throw new Error("Um dos campos excede o limite permitido.");
    }

    if (
      input.duration_wars !== null &&
      (!Number.isInteger(input.duration_wars) ||
        input.duration_wars < 0 ||
        input.duration_wars > 10000)
    ) {
      throw new Error("A duração deve ser um número inteiro válido.");
    }

    const { supabase, user } = await getAuthorizedClient();

    const now = new Date();
    const appliedOn = getSaoPauloDate(now);
    const returnDate = calculateReturnDate(
      appliedOn,
      input.duration_wars
    );

    const { data, error } = await supabase
      .from("punishments")
      .insert({
        member_name: memberName,
        punishment_label: historyPunishmentLabel,
        duration_wars: input.duration_wars,
        reason: input.reason.trim() || null,
        applied_on: appliedOn,
        applied_at: now.toISOString(),
        return_date: returnDate,
        status: "active",
        created_by: user.id,
        updated_by: user.id,
      })
      .select("id")
      .single();

    if (error) throw new Error(error.message);
    if (!data) throw new Error("O gancho não foi criado.");

    revalidatePath("/ganchos");
    revalidatePath("/historico");

    return { success: true as const };
  } catch (error) {
    return {
      success: false as const,
      error:
        error instanceof Error
          ? error.message
          : "Não foi possível cadastrar o gancho.",
    };
  }
}
