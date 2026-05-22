"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import ThemeToggle from "./ThemeToggle";
import MessageDetail from "./MessageDetail";

type Msg = {
  id: string;
  gmail_id: string;
  thread_id: string;
  from: string;
  subject: string;
  snippet: string;
  summary: string | null;
  received_at: string;
  category: "negocio" | "proveedor" | "finanzas" | "publicidad" | "otros";
  priority: "low" | "normal" | "high" | "urgent";
  gmail_is_unread: boolean;
  status: "new" | "reviewing" | "worked";
  ack_sent: boolean;
};

const CATEGORIES: Array<Msg["category"] | "all"> = [
  "all",
  "negocio",
  "proveedor",
  "finanzas",
  "publicidad",
  "otros",
];

const CAT_COLORS: Record<Msg["category"], string> = {
  negocio: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
  proveedor: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  finanzas: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  publicidad: "bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400",
  otros: "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
};

const PRI_COLORS: Record<Msg["priority"], string> = {
  low: "text-zinc-500",
  normal: "text-zinc-700 dark:text-zinc-300",
  high: "text-orange-600",
  urgent: "text-red-600 font-semibold",
};

export default function Dashboard({ user }: { user: { id: string; email: string; ack_mode: string } }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [filter, setFilter] = useState<(typeof CATEGORIES)[number]>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ackMode, setAckMode] = useState(user.ack_mode);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await fetch("/api/messages", { cache: "no-store" });
    const j = await r.json();
    if (j.ok) setMsgs(j.messages);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function sync() {
    setSyncing(true);
    await fetch("/api/gmail/sync", { method: "POST" });
    await load();
    setSyncing(false);
  }

  async function changeAckMode(mode: string) {
    setAckMode(mode);
    await fetch("/api/me", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ack_mode: mode }),
    });
  }

  const filtered = useMemo(
    () => (filter === "all" ? msgs : msgs.filter((m) => m.category === filter)),
    [msgs, filter]
  );

  const counts = useMemo(() => {
    const out: Record<string, number> = { all: msgs.length };
    for (const m of msgs) out[m.category] = (out[m.category] ?? 0) + 1;
    return out;
  }, [msgs]);

  return (
    <main className="min-h-screen">
      <nav className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 sticky top-0 bg-white/80 dark:bg-zinc-950/80 backdrop-blur z-10">
        <div className="flex items-center gap-3">
          <div className="font-semibold tracking-tight">DX Agenda</div>
          <span className="text-xs text-zinc-500">{user.email}</span>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={ackMode}
            onChange={(e) => changeAckMode(e.target.value)}
            className="h-9 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-transparent text-sm"
          >
            <option value="off">Acuse: off</option>
            <option value="suggest">Acuse: sugerir</option>
            <option value="auto">Acuse: auto</option>
          </select>
          <button
            onClick={sync}
            disabled={syncing}
            className="h-9 px-3 rounded-md bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 text-sm disabled:opacity-50 transition"
          >
            {syncing ? "Sincronizando…" : "Sincronizar"}
          </button>
          <ThemeToggle />
        </div>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] min-h-[calc(100vh-65px)]">
        {/* Sidebar */}
        <aside className="border-r border-zinc-200 dark:border-zinc-800 p-4 space-y-1">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setFilter(c)}
              className={`w-full text-left px-3 py-2 rounded-md text-sm flex justify-between items-center transition ${
                filter === c
                  ? "bg-zinc-100 dark:bg-zinc-900"
                  : "hover:bg-zinc-50 dark:hover:bg-zinc-900/50"
              }`}
            >
              <span className="capitalize">{c === "all" ? "Todas" : c}</span>
              <span className="text-xs text-zinc-500">{counts[c] ?? 0}</span>
            </button>
          ))}
        </aside>

        {/* List */}
        <section className="p-6">
          {loading ? (
            <div className="text-zinc-500">Cargando…</div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-20 text-zinc-500">
              <p>No hay correos UNREAD en esta categoría.</p>
              <button onClick={sync} className="mt-3 text-sm underline">
                Sincronizar ahora
              </button>
            </div>
          ) : (
            <ul className="space-y-3">
              {filtered.map((m) => (
                <li
                  key={m.id}
                  onClick={() => setSelectedId(m.id)}
                  className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 cursor-pointer hover:border-zinc-300 dark:hover:border-zinc-700 transition bg-white dark:bg-zinc-950"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className={`text-xs px-2 py-0.5 rounded-full ${CAT_COLORS[m.category]}`}>
                          {m.category}
                        </span>
                        <span className={`text-xs ${PRI_COLORS[m.priority]}`}>{m.priority}</span>
                        {m.gmail_is_unread && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-50 text-red-600 dark:bg-red-950 dark:text-red-400 border border-red-200 dark:border-red-900">
                            UNREAD en Gmail
                          </span>
                        )}
                        {m.ack_sent && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                            Acuse enviado
                          </span>
                        )}
                      </div>
                      <div className="font-medium truncate">{m.subject || "(sin asunto)"}</div>
                      <div className="text-sm text-zinc-500 truncate">{m.from}</div>
                      <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-300 line-clamp-2">
                        {m.summary || m.snippet}
                      </p>
                    </div>
                    <div className="text-xs text-zinc-400 whitespace-nowrap">
                      {new Date(m.received_at).toLocaleDateString("es-PR", {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {selectedId && (
        <MessageDetail
          id={selectedId}
          onClose={() => setSelectedId(null)}
          onChanged={load}
        />
      )}
    </main>
  );
}
