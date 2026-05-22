import { NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { gmailClientForUser } from "@/lib/gmail";

export const runtime = "nodejs";

/** Force-refresh access token. Auto-refresh also happens inside gmailClientForUser. */
export async function POST() {
  try {
    const user = await requireUser();
    await gmailClientForUser(user.id); // triggers internal refresh if expired
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 401 });
  }
}
