import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { gmailClientForUser } from "@/lib/gmail";
import { ingestOne } from "@/lib/sync";
import { audit } from "@/lib/audit";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Pub/Sub push endpoint.
 * Configure subscription with verification_token query param matching env var.
 * Body shape: { message: { data: base64({ emailAddress, historyId }) }, subscription: ... }
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  if (token !== process.env.PUBSUB_VERIFICATION_TOKEN) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  let payload: { emailAddress: string; historyId: string | number };
  try {
    const body = await req.json();
    const dataB64 = body?.message?.data;
    if (!dataB64) return NextResponse.json({ ok: true, skipped: "no_data" });
    payload = JSON.parse(Buffer.from(dataB64, "base64").toString("utf8"));
  } catch (e) {
    return NextResponse.json({ error: "bad_payload" }, { status: 400 });
  }

  const sb = supabaseAdmin();
  const { data: conn } = await sb
    .from("gmail_connections")
    .select("user_id, history_id")
    .eq("email", payload.emailAddress)
    .single();
  if (!conn) return NextResponse.json({ ok: true, skipped: "no_connection" });

  const startHistoryId = conn.history_id ?? String(payload.historyId);
  try {
    const { gmail } = await gmailClientForUser(conn.user_id);
    const ackMode = "suggest" as const; // webhook never auto-acks unless user mode=auto
    const { data: user } = await sb
      .from("users")
      .select("ack_mode")
      .eq("id", conn.user_id)
      .single();
    const mode = (user?.ack_mode as "off" | "suggest" | "auto") ?? "suggest";

    let pageToken: string | undefined;
    const seen = new Set<string>();
    do {
      const h = await gmail.users.history.list({
        userId: "me",
        startHistoryId,
        historyTypes: ["messageAdded", "labelAdded", "labelRemoved"],
        pageToken,
      });
      const records = h.data.history ?? [];
      for (const rec of records) {
        const ids = [
          ...(rec.messagesAdded?.map((m) => m.message?.id).filter(Boolean) ?? []),
          ...(rec.labelsAdded?.map((m) => m.message?.id).filter(Boolean) ?? []),
          ...(rec.labelsRemoved?.map((m) => m.message?.id).filter(Boolean) ?? []),
        ];
        for (const id of ids) {
          if (!id || seen.has(id)) continue;
          seen.add(id);
          try {
            await ingestOne(conn.user_id, id, mode);
          } catch (e) {
            console.error("[webhook] ingest err:", id, e);
          }
        }
      }
      pageToken = h.data.nextPageToken ?? undefined;
    } while (pageToken);

    await sb
      .from("gmail_connections")
      .update({ history_id: String(payload.historyId) })
      .eq("user_id", conn.user_id);

    await audit({
      action: "webhook.processed",
      userId: conn.user_id,
      actor: "webhook",
      metadata: { processed: seen.size, historyId: payload.historyId },
    });
  } catch (e) {
    console.error("[webhook] failed:", e);
    return NextResponse.json({ ok: false, error: (e as Error).message });
  }

  return NextResponse.json({ ok: true });
}
