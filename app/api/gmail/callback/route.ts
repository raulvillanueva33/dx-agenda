import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { google } from "googleapis";
import { oauthClient, startWatch } from "@/lib/gmail";
import { supabaseAdmin } from "@/lib/supabase";
import { encryptToken } from "@/lib/crypto";
import { setSessionUserId } from "@/lib/session";
import { audit } from "@/lib/audit";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const stored = cookies().get("dx_oauth_state")?.value;

  if (!code || !state || state !== stored) {
    return NextResponse.json({ error: "invalid_state" }, { status: 400 });
  }
  cookies().delete("dx_oauth_state");

  const oauth = oauthClient();
  const { tokens } = await oauth.getToken(code);
  if (!tokens.access_token || !tokens.refresh_token) {
    return NextResponse.json(
      { error: "missing_tokens", hint: "Revoke app access and reconnect to force consent." },
      { status: 400 }
    );
  }
  oauth.setCredentials(tokens);

  // Get user email
  const oauth2 = google.oauth2({ version: "v2", auth: oauth });
  const me = await oauth2.userinfo.get();
  const email = me.data.email!;

  const sb = supabaseAdmin();

  // Upsert user
  const { data: user, error: uerr } = await sb
    .from("users")
    .upsert({ email, name: me.data.name ?? null }, { onConflict: "email" })
    .select()
    .single();
  if (uerr || !user) {
    return NextResponse.json({ error: "user_upsert_failed", detail: uerr?.message }, { status: 500 });
  }

  // Upsert connection (encrypted)
  const expiry = tokens.expiry_date
    ? new Date(tokens.expiry_date).toISOString()
    : new Date(Date.now() + 3600 * 1000).toISOString();

  const { error: cerr } = await sb
    .from("gmail_connections")
    .upsert(
      {
        user_id: user.id,
        email,
        access_token: encryptToken(tokens.access_token),
        refresh_token: encryptToken(tokens.refresh_token),
        expiry,
      },
      { onConflict: "user_id,email" }
    );
  if (cerr) {
    return NextResponse.json({ error: "conn_upsert_failed", detail: cerr.message }, { status: 500 });
  }

  setSessionUserId(user.id);

  // Activate Pub/Sub watch (best-effort — don't fail callback if it fails)
  try {
    await startWatch(user.id);
  } catch (e) {
    console.error("[callback] watch failed:", e);
    await audit({
      action: "gmail.watch.failed",
      userId: user.id,
      actor: "system",
      metadata: { error: (e as Error).message },
    });
  }

  await audit({ action: "gmail.connected", userId: user.id, actor: "user", metadata: { email } });

  return NextResponse.redirect(new URL("/", process.env.NEXT_PUBLIC_APP_URL!));
}
