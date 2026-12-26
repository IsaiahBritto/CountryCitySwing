import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/adminAuth";
import { supabaseServer } from "@/lib/supabaseServer";
import { GIFT_CARD_ADMIN_SELECT } from "@/lib/giftCards/types";

export async function GET(req: NextRequest) {
  const auth = await requireAdminAuth(req);
  if (!auth.ok) return auth.response;

  const rawLimit = Number(req.nextUrl.searchParams.get("limit") ?? "100");
  const limit = Number.isFinite(rawLimit)
    ? Math.min(500, Math.max(1, Math.floor(rawLimit)))
    : 100;

  const { data, error } = await supabaseServer
    .from("gift_cards")
    .select(GIFT_CARD_ADMIN_SELECT)
    .eq("paid", true)
    .eq("status", "active")
    .gt("balance_remaining", 0)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ cards: data ?? [] });
}