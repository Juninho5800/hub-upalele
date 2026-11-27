
"use client";

import { useState } from "react";
import {
  cancelHook,
  updateHook,
  createHook,
} from "@/app/ganchos/actions";

type HookRecord = {
  id: string;
  member_name: string;
  punishment_label: string;
  duration_wars: number | null;
  reason: string | null;
  return_date: string | null;
  source_note: string | null;
  status: string;
  applied_on: string | null;
  created_at: string;
};

type Props = {
  rows: HookRecord[];
  canManage: boolean;
};

function formatDate(value: string | null) {
  if (!value) return "Não informada";

  const date = value.slice(0, 10);
  const [year, month, day] = date.split("-");

  if (!year || !month || !day) return "Não informada";

  return `${day}/${month}/${year}`;
}

function originalDate(hook: HookRecord) {
  return formatDate(hook.created_at);
}

export function HooksManager({ rows, canManage }: Props) {
  const [editing, setEditing] = useState<HookRecord | null>(null);
  const [creating, setCreating] = useState(false);

  const [memberName, setMemberName] = useState("");
  const [punishmentLabel, setPunishmentLabel] = useState("");
  const [durationWars, setDurationWars] = useState("");
  const [reason, setReason] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [sourceNote, setSourceNote] = useState("");

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");

  function resetForm() {
    setEditing(null);
    setCreating(false);
    setMemberName("");
    setPunishmentLabel("");
    setDurationWars("");
    setReason("");
    setReturnDate("");
    setSourceNote("");
  }

  function startCreating() {
    resetForm();
    setCreating(true);
    setFeedback("");
  }

  function startEditing(hook: HookRecord) {
    setCreating(false);
    setEditing(hook);
    setMemberName(hook.member_name);
    setPunishmentLabel(hook.punishment_label);
    setDurationWars(
      hook.duration_wars === null ? "" : String(hook.duration_wars)
    );
    setReason(hook.reason ?? "");
    setReturnDate(hook.return_date ?? "");
    setSourceNote(hook.source_note ?? "");
    setFeedback("");
  }

  async function saveCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setFeedback("");

    const result = await createHook({
      member_name: memberName,
      punishment_label: punishmentLabel,
      duration_wars:
        durationWars.trim() === "" ? null : Number(durationWars),
      reason,
    });

    setBusy(false);

    if (!result.success) {
      setFeedback(result.error);
      return;
    }

    setFeedback("Novo gancho cadastrado com sucesso.");
    resetForm();
    window.location.reload();
  }

  async function saveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || busy) return;

    setBusy(true);
    setFeedback("");

    const result = await updateHook({
      id: editing.id,
      member_name: memberName,
      punishment_label: punishmentLabel,
      duration_wars:
        durationWars.trim() === "" ? null : Number(durationWars),
      reason,
      return_date: returnDate,
      source_note: sourceNote,
    });

    setBusy(false);

    if (!result.success) {
      setFeedback(result.error);
      return;
    }

    setFeedback("Gancho atualizado com sucesso.");
    resetForm();
    window.location.reload();
  }

  async function deactivate(hook: HookRecord) {
    if (busy) return;

    const confirmed = window.confirm(
      `Deseja cancelar o gancho de ${hook.member_name}?\n\nO registro será preservado no banco, mas sairá da lista de ganchos ativos.`
    );

    if (!confirmed) return;

    setBusy(true);
    setFeedback("");

    const result = await cancelHook(hook.id);

    setBusy(false);

    if (!result.success) {
      setFeedback(result.error);
      return;
    }

    setFeedback("Gancho cancelado. O registro foi preservado.");
    window.location.reload();
  }

  return (
    <>
      {feedback && (
        <p className="historical-feedback" role="status">
          {feedback}
        </p>
      )}

      {canManage && !creating && !editing && (
        <div style={{ marginBottom: 16 }}>
          <button
            className="btn primary"
            type="button"
            onClick={startCreating}
            disabled={busy}
          >
            + Adicionar gancho
          </button>
        </div>
      )}

      {(creating || editing) && (
        <form
          className="roster-note-form historical-edit-form"
          onSubmit={creating ? saveCreate : saveEdit}
        >
          <h3>{creating ? "Cadastrar novo gancho" : "Editar gancho"}</h3>

          <label className="field-label">Jogador</label>
          <input
            className="field"
            value={memberName}
            onChange={(e) => setMemberName(e.target.value)}
            maxLength={200}
            required
          />

          <label className="field-label">Punição</label>
          <input
            className="field"
            value={punishmentLabel}
            onChange={(e) => setPunishmentLabel(e.target.value)}
            maxLength={200}
            required
          />

          <label className="field-label">Duração (guerras)</label>
          <input
            className="field"
            type="number"
            min="0"
            max="10000"
            step="1"
            value={durationWars}
            onChange={(e) => setDurationWars(e.target.value)}
          />

          <label className="field-label">Problema / motivo</label>
          <textarea
            className="field"
            rows={3}
            maxLength={5000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />

          {editing && (
            <>
              <label className="field-label">
                Data de retorno (somente punições por dias)
              </label>
              <input
                className="field"
                type="date"
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
              />

              <label className="field-label">Nota de origem</label>
              <textarea
                className="field"
                rows={3}
                maxLength={5000}
                value={sourceNote}
                onChange={(e) => setSourceNote(e.target.value)}
              />
            </>
          )}

          {creating && (
            <p className="muted">
              A data de aplicação será registrada automaticamente e o
              retorno será calculado com base em 2 dias corridos por guerra.
            </p>
          )}

          <div className="roster-note-actions">
            <button className="btn primary" type="submit" disabled={busy}>
              {busy
                ? "Salvando..."
                : creating
                  ? "Cadastrar gancho"
                  : "Salvar alterações"}
            </button>

            <button
              className="btn"
              type="button"
              disabled={busy}
              onClick={resetForm}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      {rows.length === 0 ? (
        <p className="muted">Nenhum gancho ativo no momento.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Jogador</th>
                <th>Punição</th>
                <th>Problema</th>
                <th>Data original</th>
                <th>Retorno</th>
                {canManage && <th>Ações</th>}
              </tr>
            </thead>

            <tbody>
              {rows.map((hook) => (
                <tr key={hook.id}>
                  <td>
                    <b>{hook.member_name}</b>
                  </td>
                  <td>{hook.punishment_label}</td>
                  <td>{hook.reason || "Não informado"}</td>
                  <td>{originalDate(hook)}</td>
                  <td>
                    <b>{formatDate(hook.return_date)}</b>
                  </td>

                  {canManage && (
                    <td>
                      <div className="roster-note-actions">
                        <button
                          className="btn"
                          type="button"
                          disabled={busy || creating || !!editing}
                          onClick={() => startEditing(hook)}
                        >
                          Editar
                        </button>

                        <button
                          className="btn"
                          type="button"
                          disabled={busy || creating || !!editing}
                          onClick={() => deactivate(hook)}
                        >
                          Desativar
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
