import { NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase";
import { gmailClientForUser } from "@/lib/gmail";
import { audit } from "@/lib/audit";
import { z } from "zod";

export const runtime = "nodejs";

const Body = z.object({ messageId: z.string().uuid() });

/**
 * CRITICAL: this is the ONLY endpoint that removes the UNREAD label in Gmail.
 * No other code path may call users.messages.modify removeLabelIds:['UNREAD'].
 */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const json = await req.json();
    const { messageId } = Body.parse(json);

    const sb = supabaseAdmin();
    const { data: msg, error } = await sb
      .from("messages")
      .select("*")
      .eq("id", messageId)
      .eq("user_id", user.id)
      .single();
    if (error || !msg) {
      return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
    }
    if (msg.status === "worked") {
      return NextResponse.json({ ok: true, alreadyWorked: true });
    }

    // 1) DB first: mark as worked
    await sb
      .from("messages")
      .update({
        status: "worked",
        worked_at: new Date().toISOString(),
        worked_by: user.id,
      })
      .eq("id", messageId);

    await audit({
      action: "status.worked",
      messageId,
      userId: user.id,
      actor: "user",
    });

    // 2) Now (and ONLY now) remove UNREAD in Gmail
    try {
      const { gmail } = await gmailClientForUser(user.id);
      await gmail.users.messages.modify({
        userId: "me",
        id: msg.gmail_id,
        requestBody: { removeLabelIds: ["UNREAD"] },
      });
      await sb.from("messages").update({ gmail_is_unread: false }).eq("id", messageId);
      await audit({
        action: "gmail.unread.removed",
        messageId,
        userId: user.id,
        actor: "user",
      });
    } catch (e) {
      // If Gmail call fails, keep status=worked but log so user knows label may still show UNREAD
      await audit({
        action: "gmail.unread.remove_failed",
        messageId,
        userId: user.id,
        actor: "system",
        metadata: { error: (e as Error).message },
      });
      return NextResponse.json({
        ok: true,
        warning: "marked_worked_but_gmail_label_failed",
      });
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 400 });
  }
}
