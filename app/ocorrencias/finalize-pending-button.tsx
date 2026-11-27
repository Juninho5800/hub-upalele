
"use client";

import { useState } from "react";
import { finalizePendingOccurrences } from "./actions";

export function FinalizePendingButton({ count }: { count: number }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  async function handleFinalize() {
    const confirmed = window.confirm(
      `Deseja realmente finalizar ${count} ocorrência(s) pendente(s)?\n\n` +
        "Elas serão marcadas como resolvidas. Nenhuma punição será criada e os registros serão preservados."
    );

    if (!confirmed) return;

    setBusy(true);
    setMessage("");
    setError(false);

    try {
      const result = await finalizePendingOccurrences();
      setMessage(result.message);
      setError(!result.success);
    } catch {
      setMessage("Não foi possível finalizar as ocorrências. Tente novamente.");
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 8, justifyItems: "end" }}>
      <button
        type="button"
        onClick={() => void handleFinalize()}
        disabled={busy || count === 0}
        title="Finalizar todas as ocorrências pendentes"
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
          padding: "10px 14px",
          borderRadius: 10,
          border: "1px solid rgba(220, 90, 105, 0.28)",
          background:
            count > 0
              ? "rgba(150, 45, 60, 0.13)"
              : "rgba(255,255,255,0.035)",
          color: count > 0 ? "#e9a0a8" : "#858b98",
          fontSize: 13,
          fontWeight: 650,
          cursor: busy || count === 0 ? "not-allowed" : "pointer",
          opacity: busy ? 0.65 : 1,
          transition: "all 0.2s ease",
        }}
      >
        <span style={{ fontSize: 16 }}>
          {busy ? "◌" : "✓"}
        </span>

        <span>
          {busy ? "Finalizando..." : "Finalizar pendências"}
        </span>

        <span
          style={{
            minWidth: 23,
            height: 23,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 7,
            padding: "0 5px",
            background:
              count > 0
                ? "rgba(220, 90, 105, 0.18)"
                : "rgba(255,255,255,0.07)",
            color: count > 0 ? "#f0b1b7" : "#9298a5",
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          {count}
        </span>
      </button>

      {message && (
        <span
          role={error ? "alert" : "status"}
          style={{
            color: error ? "#fca5a5" : "#86efac",
            fontSize: 12,
            maxWidth: 300,
            textAlign: "right",
          }}
        >
          {message}
        </span>
      )}
    </div>
  );
}
