"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type VoteOption = {
  id: string;
  vote_id: string;
  label: string;
  sort_order: number;
};

type Ballot = {
  id: string;
  vote_id: string;
  option_id: string;
  voter_id: string;
  created_at: string;
};

type Vote = {
  id: string;
  title: string;
  description: string;
  category: string;
  punishment_member_name: string | null;
  punishment_player_tag: string | null;
  punishment_label: string | null;
  punishment_duration_wars: number | null;
  punishment_reason: string | null;
  punishment_approval_option_id: string | null;
  occurrence_id: string | null;
  archived_at: string | null;
  status: "open" | "closed" | "cancelled";
  created_by: string;
  deadline: string;
  tie_break_option_id: string | null;
  tie_break_custom_label: string | null;
  decided_at: string | null;
  created_at: string;
};

type Profile = {
  id: string;
  in_game_name: string;
  role: string;
};

type FullVote = Vote & {
  options: VoteOption[];
  ballots: Ballot[];
};

export function VotingContent({
  userId,
  role,
}: {
  userId: string;
  role: string;
}) {
  const supabase = useMemo(() => createClient(), []);

  const [votes, setVotes] = useState<FullVote[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Punição");
  const [hours, setHours] = useState("24");

  const [optionsText, setOptionsText] = useState(
    "Advertência\nGancho de 1 guerra\nGancho de 2 guerras\nGancho de 3 guerras\nGancho de 5 guerras\nGancho de 7 dias\nGancho de 14 dias\nGancho de 30 dias\nKick definitivo\nOutra punição\nNão aplicar punição"
  );

  const [filter, setFilter] = useState("Todas");
  const [punishedMember, setPunishedMember] = useState("");
  const [punishmentLabel, setPunishmentLabel] = useState("Gancho");
  const [punishmentWars, setPunishmentWars] = useState("1");
  const [punishmentReason, setPunishmentReason] = useState("");
  const [punishmentDays, setPunishmentDays] = useState("7");
  const [customPunishment, setCustomPunishment] = useState("");
  const [customTieBreak, setCustomTieBreak] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");

    const [v, o, b, p] = await Promise.all([
      supabase
        .from("leadership_votes")
        .select("*")
        .order("created_at", { ascending: false }),

      supabase
        .from("leadership_vote_options")
        .select("*")
        .order("sort_order"),

      supabase.from("leadership_vote_ballots").select("*"),

      supabase
        .from("profiles")
        .select("id,in_game_name,role")
        .eq("is_active", true),
    ]);

    const firstError = v.error || o.error || b.error || p.error;

    if (firstError) {
      setError(
        firstError.message.includes("does not exist") ||
          firstError.message.includes("schema cache")
          ? "Verifique se as tabelas e colunas do sistema de votação existem no Supabase."
          : firstError.message
      );

      setLoading(false);
      return;
    }

    const opts = (o.data || []) as VoteOption[];
    const ballots = (b.data || []) as Ballot[];

    setProfiles((p.data || []) as Profile[]);

    setVotes(
      ((v.data || []) as Vote[])
        .filter(
          (vote) =>
            vote.category === "Punição" && !vote.archived_at
        )
        .map((vote) => ({
          ...vote,
          options: opts.filter((x) => x.vote_id === vote.id),
          ballots: ballots.filter((x) => x.vote_id === vote.id),
        }))
    );

    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createVote(e: React.FormEvent) {
    e.preventDefault();

    setBusy(true);
    setError("");
    setNotice("");

    if (category !== "Punição") {
      setError("Esta página aceita somente votações de punição.");
      setBusy(false);
      return;
    }

    const rawOptionLabels = optionsText
      .split("\n")
      .map((x) => x.trim())
      .filter(Boolean);

    const hasCustomPunishmentOption = rawOptionLabels.some(
      (x) => x.toLocaleLowerCase("pt-BR") === "outra punição"
    );

    if (hasCustomPunishmentOption && !customPunishment.trim()) {
      setError(
        "Preencha o campo Punição personalizada ou remova a opção 'Outra punição'."
      );
      setBusy(false);
      return;
    }

    const optionLabels = rawOptionLabels
      .map((x) =>
        x.toLocaleLowerCase("pt-BR") === "outra punição"
          ? customPunishment.trim()
          : x
      )
      .filter(Boolean);

    if (optionLabels.length < 2) {
      setError("Adicione pelo menos duas opções, uma por linha.");
      setBusy(false);
      return;
    }

    if (
      new Set(
        optionLabels.map((x) => x.toLocaleLowerCase("pt-BR"))
      ).size !== optionLabels.length
    ) {
      setError("Existem opções repetidas. Ajuste antes de criar.");
      setBusy(false);
      return;
    }

    if (!punishedMember.trim() || !punishmentReason.trim()) {
      setError("Para votação de punição, informe o membro e o motivo.");
      setBusy(false);
      return;
    }

    const deadline = new Date(
      Date.now() + Math.max(1, Number(hours) || 24) * 60 * 60 * 1000
    ).toISOString();

    const { data: vote, error: voteError } = await supabase
      .from("leadership_votes")
      .insert({
        title: title.trim(),
        description: description.trim(),
        category,
        deadline,
        created_by: userId,
        punishment_member_name: punishedMember.trim(),
        punishment_label: punishmentLabel.trim(),
        punishment_duration_wars: punishmentWars
          ? Number(punishmentWars)
          : null,
        punishment_reason: punishmentReason.trim(),
      })
      .select("id")
      .single();

    if (voteError || !vote) {
      setError(voteError?.message || "Não foi possível criar a votação.");
      setBusy(false);
      return;
    }

    const { error: optionError } = await supabase
      .from("leadership_vote_options")
      .insert(
        optionLabels.map((label, index) => ({
          vote_id: vote.id,
          label,
          sort_order: index + 1,
        }))
      );

    if (optionError) {
      setError(
        `A votação foi criada, mas houve erro ao salvar as opções: ${optionError.message}`
      );

      setBusy(false);
      await load();
      return;
    }

    setTitle("");
    setDescription("");
    setCategory("Punição");
    setHours("24");

    setOptionsText(
      "Advertência\nGancho de 1 guerra\nGancho de 2 guerras\nGancho de 3 guerras\nGancho de 5 guerras\nGancho de 7 dias\nGancho de 14 dias\nGancho de 30 dias\nKick definitivo\nOutra punição\nNão aplicar punição"
    );

    setPunishedMember("");
    setPunishmentLabel("Gancho");
    setPunishmentWars("1");
    setPunishmentReason("");
    setPunishmentDays("7");
    setCustomPunishment("");
    setShowCreate(false);

    setNotice("Votação criada. A liderança já pode registrar os votos.");

    setBusy(false);
    await load();
  }

  async function castVote(voteId: string, optionId: string) {
    setBusy(true);
    setError("");
    setNotice("");

    const { error: insertError } = await supabase
      .from("leadership_vote_ballots")
      .insert({
        vote_id: voteId,
        option_id: optionId,
        voter_id: userId,
      });

    if (insertError) {
      setError(
        insertError.code === "23505"
          ? "Você já votou nesta votação. Cada pessoa pode registrar apenas um voto."
          : insertError.message
      );
    } else {
      setNotice("Voto registrado.");
    }

    setBusy(false);
    await load();
  }

  async function cancelVote(vote: FullVote) {
    if (!isLeadership || vote.status !== "open") return;

    const confirmed = window.confirm(
      `Anular a ocorrência "${vote.title}"? A votação será cancelada, sem gerar gancho ou registro no histórico de punições.`
    );
    if (!confirmed) return;

    setBusy(true);
    setError("");
    setNotice("");

    if (vote.occurrence_id) {
      const { error: occurrenceError } = await supabase
        .from("war_occurrences")
        .update({
          status: "dismissed",
          resolution: "Ocorrência anulada pela liderança. Nenhuma punição aplicada.",
          resolved_by: userId,
          resolved_at: new Date().toISOString(),
        })
        .eq("id", vote.occurrence_id);

      if (occurrenceError) {
        setError(`Não foi possível anular a ocorrência: ${occurrenceError.message}`);
        setBusy(false);
        await load();
        return;
      }
    }

    const { error: cancelError } = await supabase
      .from("leadership_votes")
      .update({ status: "cancelled", decided_at: new Date().toISOString() })
      .eq("id", vote.id)
      .eq("status", "open");

    if (cancelError) {
      setError(`A ocorrência foi marcada como anulada, mas a votação não pôde ser cancelada: ${cancelError.message}`);
    } else {
      setNotice("Ocorrência anulada. Nenhum gancho ou registro de punição foi criado.");
    }

    setBusy(false);
    await load();
  }

  async function closeVote(vote: FullVote) {
    if (!isLeadership) return;

    setBusy(true);
    setError("");
    setNotice("");

    const max = maxVotes(vote);
    const winners = vote.options.filter(
      (o) => count(vote, o.id) === max && max > 0
    );
    const tied = winners.length > 1;
    const noVotes = max === 0;

    if ((tied || noVotes) && !vote.tie_break_option_id && !vote.tie_break_custom_label?.trim()) {
      setError(
        noVotes
          ? "Nenhum colíder votou. O líder precisa definir a punição ou escolher não aplicar punição."
          : "A votação está empatada. O líder precisa registrar o desempate antes de concluir."
      );
      setBusy(false);
      return;
    }

    const chosenId = vote.tie_break_option_id || (winners.length === 1 ? winners[0].id : null);
    const winningOption = vote.options.find((o) => o.id === chosenId);
    const winningLabel =
      vote.tie_break_custom_label?.trim() ||
      winningOption?.label ||
      vote.punishment_label ||
      "Punição definida pela liderança";

    const noPunishment =
      winningLabel.trim().toLocaleLowerCase("pt-BR") ===
      "não aplicar punição";

    if (noPunishment) {
      if (vote.occurrence_id) {
        const { error: occurrenceError } = await supabase
          .from("war_occurrences")
          .update({
            status: "dismissed",
            resolution: "Decisão final do líder: não aplicar punição.",
            resolved_by: userId,
            resolved_at: new Date().toISOString(),
          })
          .eq("id", vote.occurrence_id);

        if (occurrenceError) {
          setError(`Não foi possível atualizar a ocorrência: ${occurrenceError.message}`);
          setBusy(false);
          await load();
          return;
        }
      }

      setNotice("Decisão registrada. A liderança decidiu não aplicar punição.");
    } else {
      const warsMatch = winningLabel.match(/(\d+)\s*(?:guerra|guerras)\b/i);
      const daysMatch = winningLabel.match(/(\d+)\s*dias?\b/i);
      const durationWars = warsMatch ? Number(warsMatch[1]) : null;
      const appliedOn = new Date();
      const durationDays = warsMatch
        ? Number(warsMatch[1]) * 2
        : daysMatch
          ? Number(daysMatch[1])
          : null;
      const returnDate = durationDays !== null
        ? new Date(appliedOn.getFullYear(), appliedOn.getMonth(), appliedOn.getDate() + durationDays)
        : null;
      const formatLocalDate = (date: Date) => {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
      };

      const { data: existing, error: existingError } = await supabase
        .from("punishments")
        .select("id")
        .eq("source_vote_id", vote.id)
        .maybeSingle();

      if (existingError) {
        setError(existingError.message);
        setBusy(false);
        await load();
        return;
      }

      if (!existing) {
        const isKick = /kick|expuls[aã]o definitiva/i.test(winningLabel);
        const { data: punishment, error: punishmentError } = await supabase
          .from("punishments")
          .insert({
            member_name: vote.punishment_member_name,
            player_tag: vote.punishment_player_tag,
            applied_on: formatLocalDate(appliedOn),
            punishment_label: winningLabel,
            duration_wars: durationWars,
            applied_at: appliedOn.toISOString(),
            return_date: returnDate ? formatLocalDate(returnDate) : null,
            reason: vote.punishment_reason,
            status: isKick ? "served" : "active",
            source_note: `${isKick ? "Decisão de kick registrada" : "Decisão aprovada"} pela votação ${vote.id}; revisar execução no clã.`,
            source_vote_id: vote.id,
            created_by: userId,
          })
          .select("id")
          .single();

        if (punishmentError) {
          setError(`Não foi possível criar a punição: ${punishmentError.message}`);
          setBusy(false);
          await load();
          return;
        }

        if (punishment?.id) {
          await supabase.from("punishment_audit").insert({
            punishment_id: punishment.id,
            action: "created",
            new_data: {
              source_vote_id: vote.id,
              member_name: vote.punishment_member_name,
              punishment_label: winningLabel,
              duration_wars: durationWars,
              applied_at: appliedOn.toISOString(),
              return_date: returnDate ? formatLocalDate(returnDate) : null,
              reason: vote.punishment_reason,
            },
            note: "Punição vencedora registrada automaticamente após decisão da liderança.",
            changed_by: userId,
          });
        }
      }

      if (vote.occurrence_id) {
        const { error: occurrenceError } = await supabase
          .from("war_occurrences")
          .update({
            status: "resolved",
            resolution: `Decisão final da liderança: punição aplicada — ${winningLabel}.`,
            resolved_by: userId,
            resolved_at: new Date().toISOString(),
          })
          .eq("id", vote.occurrence_id);

        if (occurrenceError) {
          setError(`Punição registrada, mas não foi possível atualizar a ocorrência: ${occurrenceError.message}`);
          setBusy(false);
          await load();
          return;
        }
      }

      setNotice(
        existing
          ? "Decisão concluída. A punição vinculada já existia; nenhum duplicado foi criado."
          : /kick|expuls[aã]o definitiva/i.test(winningLabel)
            ? "Decisão concluída. O kick foi registrado; a remoção precisa ser executada no Clash of Clans."
            : "Decisão concluída e punição registrada nos ganchos ativos."
      );
    }

    // Encerrar somente depois de concluir a punição e atualizar a ocorrência.
    const { error: closeError } = await supabase
      .from("leadership_votes")
      .update({ status: "closed", decided_at: new Date().toISOString() })
      .eq("id", vote.id)
      .eq("status", "open");

    if (closeError) {
      setError(`A decisão foi aplicada, mas a votação não pôde ser encerrada: ${closeError.message}. Tente atualizar a página; a proteção contra punição duplicada permanece ativa.`);
    }

    setBusy(false);
    await load();
  }

  async function tieBreak(
    vote: FullVote,
    optionId: string | null,
    customLabel?: string
  ) {
    if (!isLeadership) return;

    if (!optionId && !customLabel?.trim()) {
      setError("Informe a punição personalizada.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");

    const { error: updateError } = await supabase
      .from("leadership_votes")
      .update({
        tie_break_option_id: optionId,
        tie_break_custom_label: customLabel?.trim() || null,
      })
      .eq("id", vote.id)
      .eq("status", "open");

    if (updateError) {
      setError(updateError.message);
    } else {
      setCustomTieBreak("");
      setNotice("Decisão do líder registrada. Agora encerre a votação para aplicar a decisão.");
    }

    setBusy(false);
    await load();
  }

  function isClosed(vote: FullVote) {
    return (
      vote.status !== "open" ||
      new Date(vote.deadline) <= new Date()
    );
  }

  async function archiveVote(vote: FullVote) {
    if (vote.status === "open") {
      setError("A votação ainda precisa ser concluída pelo líder antes de ser arquivada.");
      return;
    }

    if (
      !window.confirm(
        `Arquivar a votação "${vote.title}"? Ela sairá da lista principal, mas seu histórico será preservado.`
      )
    ) {
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");

    const { error: archiveError } = await supabase
      .from("leadership_votes")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", vote.id)
      .is("archived_at", null);

    if (archiveError) {
      setError(archiveError.message);
    } else {
      setNotice("Votação arquivada. O histórico foi preservado.");
    }

    setBusy(false);
    await load();
  }

  async function archiveAllClosed() {
    const closedVotes = votes.filter((vote) => vote.status !== "open");

    if (closedVotes.length === 0) {
      setNotice("Não há votações encerradas para arquivar.");
      return;
    }

    if (
      !window.confirm(
        `Deseja arquivar ${closedVotes.length} votação(ões) encerrada(s)? O histórico será preservado.`
      )
    ) {
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");

    const ids = closedVotes.map((vote) => vote.id);

    const { error: archiveError } = await supabase
      .from("leadership_votes")
      .update({ archived_at: new Date().toISOString() })
      .in("id", ids)
      .is("archived_at", null);

    if (archiveError) {
      setError(archiveError.message);
    } else {
      setNotice(
        `${closedVotes.length} votação(ões) arquivada(s). O histórico foi preservado.`
      );
    }

    setBusy(false);
    await load();
  }

  const visibleVotes = votes.filter(
    (v) =>
      filter === "Todas" ||
      (filter === "Abertas" && !isClosed(v)) ||
      (filter === "Encerradas" && isClosed(v))
  );

  const profileName = (id: string) =>
    profiles.find((p) => p.id === id)?.in_game_name ||
    "Membro da liderança";

  const coLeaders = profiles.filter((p) => p.role === "co_leader");
  const isLeadership = role === "leader" || role === "co_leader";
  const leadersCount = profiles.filter((p) => ["leader", "co_leader"].includes(p.role)).length;

  const eligibleBallots = (vote: FullVote) =>
    vote.ballots.filter((ballot) =>
      coLeaders.some((profile) => profile.id === ballot.voter_id)
    );

  const count = (vote: FullVote, optionId: string) =>
    eligibleBallots(vote).filter((b) => b.option_id === optionId).length;

  const maxVotes = (vote: FullVote) =>
    Math.max(0, ...vote.options.map((o) => count(vote, o.id)));

  const openCount = votes.filter(
    (v) => v.status === "open" && !isClosed(v)
  ).length;

  const closedCount = votes.filter((vote) => vote.status !== "open").length;

  const pendingCount =
    role === "co_leader"
      ? votes.filter(
          (v) =>
            !isClosed(v) &&
            !v.ballots.some((b) => b.voter_id === userId)
        ).length
      : 0;

  return (
    <>
      <section className="banner">
        <span className="badge gold">👑 ACESSO RESTRITO</span>
        <h2>Votações da liderança</h2>
        <p>
          Crie votações de punição e acompanhe os votos da liderança. Líder e colíderes podem encerrar ou anular uma votação.
        </p>
        <p className="muted">
          Cada colíder ativo registra um voto. Em caso de empate ou ausência de votos, qualquer integrante da liderança pode definir o desempate antes de encerrar.
        </p>
      </section>

      {/* Indicadores alinhados */}
      <section
        className="grid stats"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 16,
          width: "100%",
        }}
      >
        <div className="card">
          <div className="stat-label">Votações abertas</div>
          <div className="stat-number">{openCount}</div>
        </div>

        <div className="card">
          <div className="stat-label">Votações encerradas</div>
          <div className="stat-number">{closedCount}</div>
        </div>

        <div className="card">
          <div className="stat-label">Liderança ativa</div>
          <div className="stat-number">{leadersCount}</div>
        </div>

        <div className="card">
          <div className="stat-label">Meu voto pendente</div>
          <div className="stat-number">{pendingCount}</div>
        </div>
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <h2>Votações de punição</h2>
            <p>Uma pessoa, um voto por votação.</p>
          </div>

          <div className="inline-form">
            <button
              className="btn primary"
              onClick={() => setShowCreate(!showCreate)}
            >
              {showCreate ? "Cancelar" : "+ Nova votação"}
            </button>
          </div>
        </div>

        {showCreate && (
          <form
            className="card"
            style={{ marginBottom: 16 }}
            onSubmit={createVote}
          >
            <label className="field-label">Título da decisão</label>

            <input
              className="field"
              required
              minLength={3}
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Aplicação de gancho ao membro..."
            />

            <label className="field-label">
              Contexto / justificativa
            </label>

            <textarea
              className="field"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Descreva os fatos para a liderança avaliar."
            />

            <div className="grid two">
              <div>
                <label className="field-label">Categoria</label>
                <input
                  className="field"
                  value="Punição"
                  readOnly
                />
              </div>

              <div>
                <label className="field-label">
                  Prazo em horas
                </label>
                <input
                  className="field"
                  type="number"
                  min="1"
                  max="168"
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  required
                />
              </div>
            </div>

            {category === "Punição" && (
              <div
                className="card"
                style={{ margin: "12px 0" }}
              >
                <h3>Dados da punição</h3>

                <label className="field-label">
                  Nick do membro punido
                </label>

                <input
                  className="field"
                  required
                  value={punishedMember}
                  onChange={(e) => setPunishedMember(e.target.value)}
                  placeholder="Nick exatamente como aparece no clã"
                />

                <label className="field-label">Motivo</label>

                <textarea
                  className="field"
                  rows={2}
                  required
                  value={punishmentReason}
                  onChange={(e) => setPunishmentReason(e.target.value)}
                  placeholder="Regra do memorial e descrição do ocorrido"
                />

                <label className="field-label">
                  Punição personalizada
                </label>

                <input
                  className="field"
                  value={customPunishment}
                  onChange={(e) =>
                    setCustomPunishment(e.target.value)
                  }
                  placeholder="Ex.: gancho de 10 guerras"
                />

                <p className="muted">
                  Se mantiver “Outra punição” na lista, preencha este campo. O texto substituirá essa opção na votação. Em empate ou ausência de votos, o líder também poderá definir uma decisão personalizada.
                </p>
              </div>
            )}

            <label className="field-label">
              Opções de voto (uma por linha; mínimo 2)
            </label>

            <textarea
              className="field"
              rows={5}
              value={optionsText}
              onChange={(e) => setOptionsText(e.target.value)}
              required
            />

            <p className="muted">
              O prazo padrão é 24 horas. O memorial determina que
              votações de punição deem 24 horas para participação.
            </p>

            <button
              className="btn primary"
              disabled={busy}
              type="submit"
            >
              {busy ? "Salvando..." : "Criar votação"}
            </button>
          </form>
        )}

        <div className="section-head" style={{ flexWrap: "wrap" }}>
          <div className="chips">
            {["Todas", "Abertas", "Encerradas"].map((x) => (
              <button
                key={x}
                className={`chip ${filter === x ? "active" : ""}`}
                onClick={() => setFilter(x)}
              >
                {x}
              </button>
            ))}
          </div>

          {closedCount > 0 && (
            <button
              className="btn"
              disabled={busy}
              onClick={() => void archiveAllClosed()}
            >
              {busy
                ? "Processando..."
                : `Arquivar todas as encerradas (${closedCount})`}
            </button>
          )}
        </div>

        {error && <p className="error">{error}</p>}
        {notice && <p className="success">{notice}</p>}

        {loading ? (
          <p className="muted">Carregando votações...</p>
        ) : visibleVotes.length === 0 ? (
          <p className="muted">
            Nenhuma votação encontrada neste filtro.
          </p>
        ) : (
          <div className="list">
            {visibleVotes.map((vote) => {
              const expired =
                new Date(vote.deadline) <= new Date();

              const open = vote.status === "open" && !expired;

              const myBallot = vote.ballots.find(
                (b) => b.voter_id === userId
              );

              const max = maxVotes(vote);

              const noVotes = max === 0;

              const tied =
                vote.options.filter(
                  (o) => count(vote, o.id) === max && max > 0
                ).length > 1;
              const needsLeaderDecision = tied || noVotes;
              const eligibleVoteCount = eligibleBallots(vote).length;

              return (
                <article
                  className="item"
                  key={vote.id}
                  style={{
                    display: "block",
                    padding: 16,
                  }}
                >
                  <div className="section-head">
                    <div>
                      <span className="badge">
                        {vote.category}
                      </span>{" "}
                      <span
                        className={`badge ${open ? "green" : ""}`}
                      >
                        {open
                          ? "Aberta"
                          : vote.status === "open"
                            ? "Prazo encerrado · aguardando líder"
                            : vote.status === "cancelled"
                              ? "Cancelada"
                              : "Encerrada"}
                      </span>

                      <h3 style={{ margin: "9px 0 4px" }}>
                        {vote.title}
                      </h3>
                    </div>

                    <div
                      className="muted"
                      style={{ textAlign: "right" }}
                    >
                      {eligibleVoteCount} voto(s)
                      <br />
                      {open
                        ? `Prazo: ${new Date(
                            vote.deadline
                          ).toLocaleString("pt-BR")}`
                        : `Criada: ${new Date(
                            vote.created_at
                          ).toLocaleDateString("pt-BR")}`}
                    </div>
                  </div>

                  {vote.description && (
                    <p
                      style={{
                        whiteSpace: "pre-wrap",
                        color: "#c2bdcf",
                        fontSize: 13,
                      }}
                    >
                      {vote.description}
                    </p>
                  )}

                  <div className="list">
                    {vote.options.map((option) => {
                      const n = count(vote, option.id);

                      const percent = eligibleVoteCount
                        ? Math.round((n / eligibleVoteCount) * 100)
                        : 0;

                      const isLeaderTieBreak =
                        vote.tie_break_option_id === option.id;

                      return (
                        <div
                          key={option.id}
                          style={{
                            padding: "9px 0",
                            borderBottom: "1px solid var(--line)",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              gap: 10,
                              alignItems: "center",
                            }}
                          >
                            <b style={{ fontSize: 13 }}>
                              {option.label}
                              {isLeaderTieBreak
                                ? " · desempate do líder"
                                : ""}
                            </b>

                            <span className="muted">
                              {n} ({percent}%)
                            </span>
                          </div>

                          <div
                            style={{
                              height: 6,
                              background: "#15131e",
                              borderRadius: 9,
                              margin: "7px 0",
                              overflow: "hidden",
                            }}
                          >
                            <div
                              style={{
                                width: `${percent}%`,
                                height: "100%",
                                background: "var(--gold)",
                              }}
                            />
                          </div>

                          {open && role === "co_leader" && !myBallot && (
                            <button
                              className="btn"
                              disabled={busy}
                              onClick={() =>
                                void castVote(vote.id, option.id)
                              }
                            >
                              Votar nesta opção
                            </button>
                          )}

                          {myBallot?.option_id === option.id && (
                            <span className="badge green">
                              Seu voto
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div
                    className="muted"
                    style={{ marginTop: 10 }}
                  >
                    Criada por {profileName(vote.created_by)} ·{" "}
                    {eligibleVoteCount} de {coLeaders.length} votos
                    da liderança
                  </div>

                  {myBallot && open && role === "co_leader" && (
                    <p className="success">
                      Seu voto já foi registrado e não pode ser alterado.
                    </p>
                  )}

                  {vote.status === "open" && isLeadership && (
                    <div className="inline-form" style={{ marginTop: 12 }}>
                      {needsLeaderDecision && (
                        <>
                          <span className="muted" style={{ alignSelf: "center" }}>
                            {noVotes ? "Nenhum voto registrado: decisão da liderança" : "Empate: decisão da liderança"}
                          </span>

                          {vote.options
                            .filter((o) => noVotes || count(vote, o.id) === max)
                            .map((o) => (
                              <button
                                key={o.id}
                                className="btn"
                                disabled={busy}
                                onClick={() => void tieBreak(vote, o.id)}
                              >
                                {noVotes ? `Escolher: ${o.label}` : `Desempatar: ${o.label}`}
                              </button>
                            ))}

                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", width: "100%" }}>
                            <input
                              className="field"
                              value={customTieBreak}
                              onChange={(e) => setCustomTieBreak(e.target.value)}
                              placeholder="Outra decisão da liderança (ex.: gancho de 10 guerras)"
                              maxLength={160}
                              style={{ flex: "1 1 260px" }}
                            />
                            <button
                              className="btn"
                              disabled={busy || !customTieBreak.trim()}
                              onClick={() => void tieBreak(vote, null, customTieBreak)}
                            >
                              Registrar decisão personalizada
                            </button>
                          </div>

                          {vote.tie_break_custom_label && (
                            <p className="success" style={{ width: "100%" }}>
                              Decisão personalizada registrada pela liderança: {vote.tie_break_custom_label}
                            </p>
                          )}
                          {vote.tie_break_option_id && (
                            <p className="success" style={{ width: "100%" }}>
                              Opção escolhida pela liderança: {vote.options.find((o) => o.id === vote.tie_break_option_id)?.label}
                            </p>
                          )}
                        </>
                      )}

                      <button
                        className="btn primary"
                        disabled={busy || (needsLeaderDecision && !vote.tie_break_option_id && !vote.tie_break_custom_label?.trim())}
                        onClick={() => void closeVote(vote)}
                      >
                        {needsLeaderDecision ? "Confirmar decisão e encerrar" : "Encerrar votação e aplicar resultado"}
                      </button>
                      <button
                        className="btn"
                        disabled={busy}
                        onClick={() => void cancelVote(vote)}
                        style={{ borderColor: "#dc6464", color: "#ff8585" }}
                      >
                        Anular ocorrência
                      </button>
                    </div>
                  )}

                  {vote.status !== "open" && (
                    <div
                      className="inline-form"
                      style={{ marginTop: 12 }}
                    >
                      <button
                        className="btn"
                        disabled={busy}
                        onClick={() => void archiveVote(vote)}
                      >
                        Arquivar votação
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}