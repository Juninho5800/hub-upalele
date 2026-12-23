
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeTag } from "@/lib/clash/strategy";
import { AppShell } from "@/components/app-shell";
import { RosterNotesManager } from "@/components/roster-notes-manager";

export const dynamic = "force-dynamic";

type ClanMember = {
  tag: string;
  name: string;
  role?: string;
  expLevel?: number;
  trophies?: number;
  donations?: number;
  donationsReceived?: number;
  clanRank?: number;
};

type ClanMembersResponse = {
  memberList?: ClanMember[];
  message?: string;
};

function mapClashRole(role?: string) {
  switch (role) {
    case "leader":
      return "leader";
    case "coLeader":
      return "co_leader";
    case "admin":
      return "elder";
    case "member":
      return "member";
    default:
      return null;
  }
}

const roleLabels: Record<string, string> = {
  leader: "Líder",
  coLeader: "Colíder",
  admin: "Ancião",
  member: "Membro",
};

export default async function MembersPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  let { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("in_game_name, role, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile?.is_active) redirect("/login");

  const token = process.env.CLASH_OF_CLANS_API_TOKEN;
  const clanTag = process.env.CLASH_OF_CLANS_CLAN_TAG;

  let members: ClanMember[] = [];
  let apiError = "";
  let syncError = "";

  if (!token || !clanTag) {
    apiError =
      "A integração com o Clash of Clans não está configurada no servidor.";
  } else {
    try {
      const normalizedClanTag = clanTag.trim().replace(/^#/, "");
      const encodedTag = encodeURIComponent(`#${normalizedClanTag}`);

      const response = await fetch(
        `https://cocproxy.royaleapi.dev/v1/clans/${encodedTag}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
          },
          cache: "no-store",
        }
      );

      if (!response.ok) {
        const details = await response.text();

        console.error(
          "Erro ao consultar membros do Clash of Clans:",
          response.status,
          details
        );

        apiError =
          response.status === 403
            ? "A API recusou a consulta. Confira as permissões e a validade do token."
            : "Não foi possível carregar os membros do clã. Tente novamente mais tarde.";
      } else {
        const result =
          (await response.json()) as ClanMembersResponse;

        const receivedMembers = result.memberList;

        if (!Array.isArray(receivedMembers)) {
          throw new Error("A API não retornou uma lista válida de membros.");
        }

        members = receivedMembers;

        members.sort(
          (a, b) =>
            (a.clanRank ?? Number.MAX_SAFE_INTEGER) -
            (b.clanRank ?? Number.MAX_SAFE_INTEGER)
        );

        // Sincronização dos cargos oficiais com os perfis do HUB.
        if (members.length > 0) {
          const uniqueTags = new Set(
            members.map((member) => normalizeTag(member.tag))
          );

          const validMembers = members.every(
            (member) =>
              Boolean(normalizeTag(member.tag)) &&
              Boolean(member.name) &&
              Boolean(mapClashRole(member.role))
          );

          if (
            !validMembers ||
            uniqueTags.size !== members.length
          ) {
            throw new Error(
              "Lista de membros inválida. Sincronização cancelada."
            );
          }

          try {
            const admin = createAdminClient();

            const { data: linkedProfiles, error: profilesError } =
              await admin
                .from("profiles")
                .select("id, player_tag, role")
                .not("player_tag", "is", null);

            if (profilesError) throw profilesError;

            const membersByTag = new Map(
              members.map((member) => [
                normalizeTag(member.tag),
                member,
              ])
            );

            for (const linkedProfile of linkedProfiles ?? []) {
              const member = membersByTag.get(
                normalizeTag(linkedProfile.player_tag ?? "")
              );

              if (!member) continue;

              const newRole = mapClashRole(member.role);

              if (!newRole || linkedProfile.role === newRole) {
                continue;
              }

              const { error: updateError } = await admin
                .from("profiles")
                .update({
                  role: newRole,
                  in_game_name: member.name,
                })
                .eq("id", linkedProfile.id);

              if (updateError) throw updateError;

              console.log(
                "[CLASH ROLE SYNC] Perfil atualizado:",
                linkedProfile.player_tag,
                linkedProfile.role,
                "->",
                newRole
              );
            }

            // Atualiza o perfil da sessão para refletir o novo cargo.
            const { data: updatedProfile, error: updatedProfileError } =
              await supabase
                .from("profiles")
                .select("in_game_name, role, is_active")
                .eq("id", user.id)
                .maybeSingle();

            if (updatedProfileError) {
              throw updatedProfileError;
            }

            if (updatedProfile) {
              profile = updatedProfile;
            }
          } catch (error) {
            console.error(
              "[CLASH ROLE SYNC] Falha ao sincronizar cargos:",
              error
            );

            syncError =
              "Os membros foram carregados, mas não foi possível sincronizar os cargos do HUB.";
          }
        }
      }
    } catch (error) {
      console.error(
        "Erro durante a consulta dos membros:",
        error
      );

      apiError =
        "Falha ao consultar ou validar os membros do Clash of Clans.";
    }
  }

  // Se o perfil foi desativado, não mantém acesso à página.
  if (!profile?.is_active) redirect("/login");

  const { data: notes, error: notesError } = await supabase
    .from("roster_notes")
    .select("id, member_name, note_type, details, is_active")
    .eq("is_active", true)
    .order("note_type");

  const canManageNotes = [
    "leader",
    "co_leader",
  ].includes(profile.role ?? "");

  const playerNames = Array.from(
    new Set([
      ...members.map((member) => member.name),
      ...(notes ?? []).map((note) => note.member_name),
    ])
  ).sort((a, b) => a.localeCompare(b, "pt-BR"));

  return (
    <AppShell
      title="Membros"
      userName={profile.in_game_name || "Jogador"}
      role={profile.role}
    >
      <section className="card">
        <div className="section-head">
          <div>
            <h2>Elenco oficial do UPALELE</h2>
            <p>
              Participantes atuais do clã, carregados pela API
              do Clash of Clans.
            </p>
          </div>

          <span className="badge">
            {members.length} jogadores
          </span>
        </div>

        {apiError ? (
          <p className="error">{apiError}</p>
        ) : members.length === 0 ? (
          <p className="muted">
            A API não retornou membros para este clã.
          </p>
        ) : (
          <>
            <div className="member-summary">
              <div>
                <span className="stat-label">
                  Membros encontrados
                </span>
                <strong>{members.length}</strong>
              </div>

              <div>
                <span className="stat-label">Liderança</span>
                <strong>
                  {members.filter(
                    (member) =>
                      member.role === "leader" ||
                      member.role === "coLeader"
                  ).length}
                </strong>
              </div>

              <div>
                <span className="stat-label">
                  Troféus totais
                </span>
                <strong>
                  {members
                    .reduce(
                      (sum, member) =>
                        sum + (member.trophies ?? 0),
                      0
                    )
                    .toLocaleString("pt-BR")}
                </strong>
              </div>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Pos.</th>
                    <th>Jogador</th>
                    <th>Tag</th>
                    <th>Cargo</th>
                    <th>Nível</th>
                    <th>Troféus</th>
                  </tr>
                </thead>

                <tbody>
                  {members.map((member, index) => (
                    <tr key={member.tag}>
                      <td>{member.clanRank ?? index + 1}</td>

                      <td>
                        <strong>{member.name}</strong>
                      </td>

                      <td>
                        <code>{member.tag}</code>
                      </td>

                      <td>
                        <span className="badge">
                          {roleLabels[member.role ?? "member"] ??
                            "Membro"}
                        </span>
                      </td>

                      <td>{member.expLevel ?? "—"}</td>

                      <td>
                        {(member.trophies ?? 0).toLocaleString(
                          "pt-BR"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {syncError && (
          <p className="error" style={{ marginTop: 12 }}>
            {syncError}
          </p>
        )}
      </section>

      {notesError ? (
        <section className="card" style={{ marginTop: 16 }}>
          <p className="error">
            Não foi possível carregar as observações:{" "}
            {notesError.message}
          </p>
        </section>
      ) : (
        <RosterNotesManager
          notes={notes ?? []}
          playerNames={playerNames}
          canManage={canManageNotes}
        />
      )}
    </AppShell>
  );
}
