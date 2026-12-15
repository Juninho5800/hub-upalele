import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Não autenticado." },
        { status: 401 }
      );
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role,is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      return NextResponse.json(
        { error: "Erro ao validar permissões." },
        { status: 500 }
      );
    }

    if (
      profile?.is_active !== true ||
      !["leader", "co_leader"].includes(profile.role ?? "")
    ) {
      return NextResponse.json(
        { error: "Sem permissão para encerrar a CWL." },
        { status: 403 }
      );
    }

    const { data: season, error: seasonError } = await supabase
      .from("cwl_seasons")
      .select("id,season,closed_at")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (seasonError) throw seasonError;

    if (!season) {
      return NextResponse.json(
        { error: "Nenhuma temporada CWL encontrada." },
        { status: 404 }
      );
    }

    if (season.closed_at) {
      return NextResponse.json({
        success: true,
        alreadyClosed: true,
        message: "Esta temporada já foi encerrada.",
      });
    }

    const closedAt = new Date().toISOString();

    const { data: updatedSeason, error: updateError } = await supabase
      .from("cwl_seasons")
      .update({
        closed_at: closedAt,
        closed_by: user.id,
        updated_at: closedAt,
      })
      .eq("id", season.id)
      .is("closed_at", null)
      .select("id")
      .maybeSingle();

    if (updateError) throw updateError;

    if (!updatedSeason) {
      return NextResponse.json({
        success: true,
        alreadyClosed: true,
        message: "Esta temporada já foi encerrada.",
      });
    }

    return NextResponse.json({
      success: true,
      message: `Temporada ${season.season} encerrada com sucesso.`,
      closedAt,
    });

  } catch (error) {
    console.error("Erro ao encerrar CWL:", error);

    return NextResponse.json(
      { error: "Não foi possível encerrar a temporada CWL." },
      { status: 500 }
    );
  }
}
