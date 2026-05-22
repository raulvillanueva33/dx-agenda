import { NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { syncUnread } from "@/lib/sync";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST() {
  try {
    const user = await requireUser();
    const result = await syncUnread(user.id);
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 401 });
  }
}
