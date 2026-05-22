import { NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase";
import { audit } from "@/lib/audit";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireUser();
    const sb = supabaseAdmin();
    const { data, error } = await sb
      .from("messages")
      .select("*")
      .eq("id", params.id)
      .eq("user_id", user.id)
      .single();
    if (error || !data) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });

    // Mark as 'reviewing' on first open (does NOT touch Gmail)
    if (data.status === "new") {
      await sb.from("messages").update({ status: "reviewing" }).eq("id", data.id);
      await audit({ action: "status.reviewing", messageId: data.id, userId: user.id, actor: "user" });
    }
    return NextResponse.json({ ok: true, message: data });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 401 });
  }
}
