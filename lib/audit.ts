import { supabaseAdmin } from "./supabase";

export type AuditActor = "system" | "user" | "webhook";

export async function audit(params: {
  action: string;
  messageId?: string | null;
  userId?: string | null;
  actor?: AuditActor;
  metadata?: Record<string, unknown>;
}) {
  try {
    await supabaseAdmin().from("audit_log").insert({
      action: params.action,
      message_id: params.messageId ?? null,
      user_id: params.userId ?? null,
      actor: params.actor ?? "system",
      metadata: params.metadata ?? null,
    });
  } catch (err) {
    console.error("[audit] failed:", err);
  }
}
