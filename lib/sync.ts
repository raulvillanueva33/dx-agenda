import { gmailClientForUser, parseMessage } from "./gmail";
import { classify } from "./classifier";
import { summarize } from "./summarizer";
import { supabaseAdmin } from "./supabase";
import { audit } from "./audit";
import { canAutoAck, sendAck } from "./ack";

export interface SyncResult {
  fetched: number;
  inserted: number;
  updated: number;
  errors: number;
}

/** Pull all UNREAD messages in INBOX and persist (no Gmail label changes). */
export async function syncUnread(userId: string): Promise<SyncResult> {
  const { gmail } = await gmailClientForUser(userId);
  const sb = supabaseAdmin();

  const { data: user } = await sb.from("users").select("ack_mode").eq("id", userId).single();
  const ackMode = (user?.ack_mode as "off" | "suggest" | "auto") ?? "suggest";

  const result: SyncResult = { fetched: 0, inserted: 0, updated: 0, errors: 0 };

  let pageToken: string | undefined;
  do {
    const list = await gmail.users.messages.list({
      userId: "me",
      q: "in:inbox is:unread",
      maxResults: 100,
      pageToken,
    });
    const items = list.data.messages ?? [];
    result.fetched += items.length;
    pageToken = list.data.nextPageToken ?? undefined;

    for (const ref of items) {
      try {
        await ingestOne(userId, ref.id!, ackMode, result);
      } catch (e) {
        console.error("[sync] ingest failed:", ref.id, e);
        result.errors++;
      }
    }
  } while (pageToken);

  await audit({
    action: "sync.completed",
    userId,
    actor: "system",
    metadata: result as unknown as Record<string, unknown>,
  });
  return result;
}

export async function ingestOne(
  userId: string,
  gmailId: string,
  ackMode: "off" | "suggest" | "auto",
  counters?: SyncResult
) {
  const { gmail } = await gmailClientForUser(userId);
  const sb = supabaseAdmin();

  const full = await gmail.users.messages.get({
    userId: "me",
    id: gmailId,
    format: "full",
  });
  const parsed = parseMessage(full.data);

  // Check if already in DB
  const { data: existing } = await sb
    .from("messages")
    .select("id, status, gmail_is_unread")
    .eq("user_id", userId)
    .eq("gmail_id", parsed.gmail_id)
    .maybeSingle();

  if (existing) {
    // Sync UNREAD flag in case label changed externally; never trigger label changes ourselves.
    if (existing.gmail_is_unread !== parsed.is_unread) {
      await sb
        .from("messages")
        .update({ gmail_is_unread: parsed.is_unread })
        .eq("id", existing.id);
      counters && counters.updated++;
    }
    return existing.id;
  }

  // Classify + summarize
  const cls = await classify({
    userId,
    from: parsed.from,
    fromDomain: parsed.from_domain,
    subject: parsed.subject,
    snippet: parsed.snippet,
    bodyText: parsed.body_text,
  });
  const summary = await summarize({
    subject: parsed.subject,
    snippet: parsed.snippet,
    bodyText: parsed.body_text,
  });

  const { data: ins, error } = await sb
    .from("messages")
    .insert({
      user_id: userId,
      gmail_id: parsed.gmail_id,
      thread_id: parsed.thread_id,
      from: parsed.from,
      from_domain: parsed.from_domain,
      subject: parsed.subject,
      snippet: parsed.snippet,
      body_text: parsed.body_text,
      received_at: parsed.received_at,
      category: cls.category,
      priority: cls.priority,
      summary,
      gmail_is_unread: parsed.is_unread,
      status: "new",
    })
    .select("id")
    .single();
  if (error) throw error;
  counters && counters.inserted++;

  await audit({
    action: "sync.created",
    messageId: ins.id,
    userId,
    actor: "system",
    metadata: { category: cls.category, priority: cls.priority, source: cls.source },
  });

  // Optional auto-ack (NEVER marks as read)
  const ackOk =
    cls.autoAck ||
    canAutoAck({ category: cls.category, from: parsed.from, ackMode });
  if (ackOk) {
    await sendAck({ userId, messageId: ins.id }).catch((e) =>
      console.error("[sync] auto-ack failed:", e)
    );
  }

  return ins.id;
}
