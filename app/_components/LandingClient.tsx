"use client";
import ThemeToggle from "./ThemeToggle";

export default function LandingClient() {
  return (
    <main className="min-h-screen flex flex-col">
      <nav className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
        <div className="font-semibold tracking-tight">DX Agenda</div>
        <ThemeToggle />
      </nav>
      <section className="flex-1 grid place-items-center px-6">
        <div className="max-w-xl text-center space-y-6">
          <h1 className="text-4xl md:text-5xl font-semibold tracking-tight">
            Tu bandeja UNREAD,<br />bajo control.
          </h1>
          <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Lee, resume y clasifica tus correos sin marcarlos como leídos.
            Solo tú decides cuándo cerrar un correo, presionando{" "}
            <span className="font-medium text-zinc-900 dark:text-zinc-100">Confirmar trabajado</span>.
          </p>
          <a
            href="/api/gmail/connect"
            className="inline-flex h-11 items-center px-5 rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 hover:opacity-90 transition"
          >
            Conectar Gmail
          </a>
          <p className="text-xs text-zinc-500">
            Pedimos acceso a Gmail con OAuth 2.0. Nunca quitamos el label UNREAD sin tu confirmación.
          </p>
        </div>
      </section>
    </main>
  );
}
