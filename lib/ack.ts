import { gmailClientForUser, buildRawMessage } from "./gmail";
import { supabaseAdmin } from "./supabase";
import { audit } from "./audit";

const BLOCKED_CATEGORIES = ["publicidad"]; // never auto-ack
const BLOCKED_FROM_HINTS = ["no-reply", "noreply", "do-not-reply", "donotreply", "mailer-daemon"];

export function canAutoAck(opts: {
  category: string;
  from: string;
  ackMode: "off" | "suggest" | "auto";
}): boolean {
  if (opts.ackMode !== "auto") return false;
  if (BLOCKED_CATEGORIES.includes(opts.category)) return false;
  const fromLow = opts.from.toLowerCase();
  if (BLOCKED_FROM_HINTS.some((h) => fromLow.includes(h))) return false;
  return true;
}

export const DEFAULT_ACK_BODY =
  "Hola,\n\nRecibido. Estoy revisando tu mensaje y te respondo a la brevedad.\n\nGracias,\nDiSignXpress";

export async function sendAck(params: {
  userId: string;
  messageId: string; // Supabase row id
}): Promise<{ ok: boolean; error?: string }> {
  const sb = supabaseAdmin();
  const { data: msg, error } = await sb
    .from("messages")
    .select("*")
    .eq("id", params.messageId)
    .single();
  if (error || !msg) return { ok: false, error: "message not found" };
  if (msg.ack_sent) return { ok: true };

  const { gmail, email } = await gmailClientForUser(params.userId);

  const toEmail = (msg.from.match(/<([^>]+)>/)?.[1] ?? msg.from).trim();
  const subject = msg.subject?.toLowerCase().startsWith("re:")
    ? msg.subject
    : `Re: ${msg.subject ?? ""}`;

  const raw = buildRawMessage({
    to: toEmail,
    from: email,
    subject,
    body: DEFAULT_ACK_BODY,
  });

  await gmail.users.messages.send({
    userId: "me",
    requestBody: { raw, threadId: msg.thread_id },
  });

  await sb
    .from("messages")
    .update({ ack_sent: true, ack_sent_at: new Date().toISOString() })
    .eq("id", msg.id);

  await audit({
    action: "ack.sent",
    messageId: msg.id,
    userId: params.userId,
    actor: "user",
    metadata: { to: toEmail },
  });

  // CRITICAL: do NOT remove UNREAD label here.
  return { ok: true };
}
