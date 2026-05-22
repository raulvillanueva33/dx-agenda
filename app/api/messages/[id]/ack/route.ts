import { NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { sendAck } from "@/lib/ack";

export const runtime = "nodejs";

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireUser();
    const r = await sendAck({ userId: user.id, messageId: params.id });
    if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 401 });
  }
}
