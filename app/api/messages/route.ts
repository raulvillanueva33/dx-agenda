import { NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const url = new URL(req.url);
    const category = url.searchParams.get("category");
    const status = url.searchParams.get("status");

    let q = supabaseAdmin()
      .from("messages")
      .select(
        "id,gmail_id,thread_id,from,subject,snippet,summary,received_at,category,priority,gmail_is_unread,status,worked_at,ack_sent"
      )
      .eq("user_id", user.id)
      .order("received_at", { ascending: false })
      .limit(200);

    if (category) q = q.eq("category", category);
    if (status) q = q.eq("status", status);
    else q = q.neq("status", "worked"); // default: hide worked

    const { data, error } = await q;
    if (error) throw error;
    return NextResponse.json({ ok: true, messages: data });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 401 });
  }
}
