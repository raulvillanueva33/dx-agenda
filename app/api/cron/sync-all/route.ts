import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { syncUnread } from "@/lib/sync";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Vercel Cron — sincroniza unread para TODAS las connections.
 * Auth: header `Authorization: Bearer <CRON_SECRET>` (Vercel Cron lo añade automáticamente
 * cuando CRON_SECRET está en env vars).
 */
export async function GET(req: Request) {
  const auth = req.headers.get("authorization");
  const expected = `Bearer ${process.env.CRON_SECRET ?? ""}`;
  if (!process.env.CRON_SECRET || auth !== expected) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const sb = supabaseAdmin();
  const { data: conns, error } = await sb
    .from("gmail_connections")
    .select("user_id");
  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const results: Array<{ userId: string; ok: boolean; detail?: unknown }> = [];
  for (const c of conns ?? []) {
    try {
      const r = await syncUnread(c.user_id);
      results.push({ userId: c.user_id, ok: true, detail: r });
    } catch (e) {
      results.push({ userId: c.user_id, ok: false, detail: (e as Error).message });
    }
  }
  return NextResponse.json({ ok: true, processed: results.length, results });
}
