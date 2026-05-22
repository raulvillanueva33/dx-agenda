"use client";
import { useEffect, useState } from "react";

type Full = {
  id: string;
  from: string;
  subject: string;
  body_text: string;
  summary: string | null;
  category: string;
  priority: string;
  gmail_is_unread: boolean;
  status: string;
  ack_sent: boolean;
  received_at: string;
};

export default function MessageDetail({
  id,
  onClose,
  onChanged,
}: {
  id: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [msg, setMsg] = useState<Full | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/messages/${id}`)
      .then((r) => r.json())
      .then((j) => {
        if (j.ok) setMsg(j.message);
      });
  }, [id]);

  async function ack() {
    setBusy("ack");
    await fetch(`/api/messages/${id}/ack`, { method: "POST" });
    const r = await fetch(`/api/messages/${id}`);
    const j = await r.json();
    if (j.ok) setMsg(j.message);
    onChanged();
    setBusy(null);
  }

  async function confirmWorked() {
    if (!confirm("¿Confirmar como trabajado? Esto marcará el correo como READ en Gmail.")) return;
    setBusy("worked");
    const r = await fetch("/api/gmail/confirm-worked", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messageId: id }),
    });
    const j = await r.json();
    setBusy(null);
    if (j.ok) {
      onChanged();
      onClose();
    } else {
      alert(j.error || "Error");
    }
  }

  return (
    <div className="fixed inset-0 z-20 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6">
      <div className="bg-white dark:bg-zinc-950 w-full max-w-2xl rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 max-h-[90vh] flex flex-col">
        <header className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="font-medium">Detalle del correo</div>
          <button onClick={onClose} className="text-zinc-500 hover:text-zinc-900 dark:hover:text-white">
            Cerrar
          </button>
        </header>

        {!msg ? (
          <div className="p-6 text-zinc-500">Cargando…</div>
        ) : (
          <>
            <div className="p-6 overflow-y-auto flex-1 space-y-4">
              <div>
                <div className="text-xs text-zinc-500">De</div>
                <div className="font-medium">{msg.from}</div>
              </div>
              <div>
                <div className="text-xs text-zinc-500">Asunto</div>
                <div className="font-semibold">{msg.subject || "(sin asunto)"}</div>
              </div>
              <div className="flex gap-2 flex-wrap text-xs">
                <span className="px-2 py-1 rounded-full bg-zinc-100 dark:bg-zinc-900 capitalize">{msg.category}</span>
                <span className="px-2 py-1 rounded-full bg-zinc-100 dark:bg-zinc-900">prioridad: {msg.priority}</span>
                <span className="px-2 py-1 rounded-full bg-zinc-100 dark:bg-zinc-900">estado: {msg.status}</span>
                {msg.gmail_is_unread && (
                  <span className="px-2 py-1 rounded-full bg-red-50 text-red-600 dark:bg-red-950 dark:text-red-400 border border-red-200 dark:border-red-900">
                    Sigue UNREAD en Gmail
                  </span>
                )}
              </div>
              {msg.summary && (
                <div className="border-l-2 border-zinc-300 dark:border-zinc-700 pl-3 text-sm text-zinc-700 dark:text-zinc-300">
                  <div className="text-xs text-zinc-500 mb-1">Resumen</div>
                  {msg.summary}
                </div>
              )}
              <div>
                <div className="text-xs text-zinc-500 mb-1">Cuerpo</div>
                <pre className="whitespace-pre-wrap text-sm text-zinc-800 dark:text-zinc-200 font-sans bg-zinc-50 dark:bg-zinc-900 p-3 rounded-md border border-zinc-200 dark:border-zinc-800">
                  {msg.body_text || "(sin contenido de texto)"}
                </pre>
              </div>
            </div>

            <footer className="p-4 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap gap-2 justify-end">
              <a
                href={`https://mail.google.com/mail/u/0/#inbox/${id}`}
                target="_blank"
                rel="noreferrer"
                className="h-10 px-4 rounded-md border border-zinc-200 dark:border-zinc-800 text-sm flex items-center hover:bg-zinc-50 dark:hover:bg-zinc-900"
              >
                Abrir en Gmail
              </a>
              <button
                onClick={ack}
                disabled={busy !== null || msg.ack_sent}
                className="h-10 px-4 rounded-md border border-zinc-200 dark:border-zinc-800 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-900 disabled:opacity-50"
              >
                {msg.ack_sent ? "Acuse enviado" : busy === "ack" ? "Enviando…" : "Responder recibido"}
              </button>
              <button
                onClick={confirmWorked}
                disabled={busy !== null}
                className="h-10 px-4 rounded-md bg-emerald-600 text-white text-sm hover:bg-emerald-700 disabled:opacity-50"
              >
                {busy === "worked" ? "Confirmando…" : "Confirmar trabajado"}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
