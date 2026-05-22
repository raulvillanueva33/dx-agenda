import { google, gmail_v1 } from "googleapis";
import { OAuth2Client } from "google-auth-library";
import { supabaseAdmin } from "./supabase";
import { decryptToken, encryptToken } from "./crypto";
import { audit } from "./audit";

export const SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/userinfo.email",
  "openid",
];

export function oauthClient(): OAuth2Client {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );
}

export function authUrl(state: string): string {
  return oauthClient().generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: SCOPES,
    include_granted_scopes: true,
    state,
  });
}

/** Get a Gmail client with auto-refresh. Persists refreshed token to DB. */
export async function gmailClientForUser(userId: string): Promise<{
  gmail: gmail_v1.Gmail;
  email: string;
  connectionId: string;
}> {
  const sb = supabaseAdmin();
  const { data: conn, error } = await sb
    .from("gmail_connections")
    .select("*")
    .eq("user_id", userId)
    .single();
  if (error || !conn) throw new Error("Gmail connection not found");

  const oauth = oauthClient();
  oauth.setCredentials({
    access_token: decryptToken(conn.access_token),
    refresh_token: decryptToken(conn.refresh_token),
    expiry_date: new Date(conn.expiry).getTime(),
  });

  // Auto-persist refreshed tokens
  oauth.on("tokens", async (tokens) => {
    const update: Record<string, unknown> = {};
    if (tokens.access_token) update.access_token = encryptToken(tokens.access_token);
    if (tokens.refresh_token) update.refresh_token = encryptToken(tokens.refresh_token);
    if (tokens.expiry_date) update.expiry = new Date(tokens.expiry_date).toISOString();
    if (Object.keys(update).length) {
      await sb.from("gmail_connections").update(update).eq("id", conn.id);
      await audit({ action: "gmail.token.refreshed", userId, actor: "system" });
    }
  });

  // Force a refresh if expired or near expiry
  if (Date.now() >= (conn.expiry ? new Date(conn.expiry).getTime() : 0) - 60_000) {
    const r = await oauth.refreshAccessToken().catch(() => null);
    if (r?.credentials?.access_token) {
      oauth.setCredentials(r.credentials);
    }
  }

  const gmail = google.gmail({ version: "v1", auth: oauth });
  return { gmail, email: conn.email, connectionId: conn.id };
}

export async function startWatch(userId: string): Promise<void> {
  const { gmail } = await gmailClientForUser(userId);
  const topicName = process.env.PUBSUB_TOPIC!;
  const res = await gmail.users.watch({
    userId: "me",
    requestBody: {
      topicName,
      labelIds: ["INBOX", "UNREAD"],
      labelFilterAction: "include",
    },
  });
  const sb = supabaseAdmin();
  await sb
    .from("gmail_connections")
    .update({
      history_id: res.data.historyId?.toString() ?? null,
      watch_expiration: res.data.expiration
        ? new Date(Number(res.data.expiration)).toISOString()
        : null,
    })
    .eq("user_id", userId);
  await audit({ action: "gmail.watch.started", userId, actor: "system" });
}

/** Parse simple message metadata from Gmail full message payload. */
export function parseMessage(m: gmail_v1.Schema$Message) {
  const headers = m.payload?.headers ?? [];
  const h = (n: string) =>
    headers.find((x) => x.name?.toLowerCase() === n.toLowerCase())?.value ?? "";
  const from = h("From");
  const subject = h("Subject");
  const date = h("Date");
  const fromEmail = (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase();
  const fromDomain = fromEmail.split("@")[1] ?? "";
  const bodyText = extractText(m.payload);
  return {
    gmail_id: m.id!,
    thread_id: m.threadId!,
    from,
    from_domain: fromDomain,
    subject,
    snippet: m.snippet ?? "",
    body_text: bodyText.slice(0, 8000),
    received_at: date ? new Date(date).toISOString() : new Date().toISOString(),
    is_unread: (m.labelIds ?? []).includes("UNREAD"),
  };
}

function extractText(part: gmail_v1.Schema$MessagePart | undefined): string {
  if (!part) return "";
  if (part.mimeType === "text/plain" && part.body?.data) {
    return Buffer.from(part.body.data, "base64url").toString("utf8");
  }
  if (part.parts && part.parts.length) {
    return part.parts.map(extractText).join("\n");
  }
  if (part.body?.data) {
    return Buffer.from(part.body.data, "base64url").toString("utf8");
  }
  return "";
}

/** Build a base64url RFC-2822 message for Gmail send. */
export function buildRawMessage(opts: {
  to: string;
  from: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  references?: string;
}): string {
  const headers = [
    `From: ${opts.from}`,
    `To: ${opts.to}`,
    `Subject: ${opts.subject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
  ];
  if (opts.inReplyTo) headers.push(`In-Reply-To: ${opts.inReplyTo}`);
  if (opts.references) headers.push(`References: ${opts.references}`);
  const raw = `${headers.join("\r\n")}\r\n\r\n${opts.body}`;
  return Buffer.from(raw, "utf8").toString("base64url");
}
