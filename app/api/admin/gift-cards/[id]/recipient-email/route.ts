import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/adminAuth";
import { updateGiftCardRecipientEmail } from "@/lib/giftCards/adminRecipientEmail";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth(req);
  if (!auth.ok) return auth.response;

  const { id } = await params;
  let body: { recipientEmail?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (typeof body.recipientEmail !== "string") {
    return NextResponse.json(
      { error: "recipientEmail is required." },
      { status: 400 }
    );
  }

  const result = await updateGiftCardRecipientEmail(id, body.recipientEmail);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ ok: true, card: result.card });
}