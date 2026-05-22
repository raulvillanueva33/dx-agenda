import { NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";

export async function GET() {
  const id = getSessionUserId();
  if (!id) return NextResponse.json({ ok: false, authenticated: false });
  const sb = supabaseAdmin();
  const { data: user } = await sb.from("users").select("id,email,name,ack_mode").eq("id", id).single();
  if (!user) return NextResponse.json({ ok: false, authenticated: false });
  const { data: conn } = await sb
    .from("gmail_connections")
    .select("email,history_id,watch_expiration")
    .eq("user_id", id)
    .single();
  return NextResponse.json({ ok: true, authenticated: true, user, connection: conn ?? null });
}

export async function PATCH(req: Request) {
  const id = getSessionUserId();
  if (!id) return NextResponse.json({ ok: false }, { status: 401 });
  const body = await req.json();
  const ackMode = body.ack_mode as string;
  if (!["off", "suggest", "auto"].includes(ackMode)) {
    return NextResponse.json({ ok: false, error: "invalid_ack_mode" }, { status: 400 });
  }
  await supabaseAdmin().from("users").update({ ack_mode: ackMode }).eq("id", id);
  return NextResponse.json({ ok: true });
}
