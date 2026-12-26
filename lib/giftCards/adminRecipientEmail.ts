import { supabaseServer } from "@/lib/supabaseServer";
import { GIFT_CARD_ADMIN_SELECT, type GiftCardRow } from "@/lib/giftCards/types";
import {
  normalizeRecipientEmail,
  parseRecipientEmailInput,
} from "@/lib/giftCards/emailAddress";

function recipientEmailStatusAfterUpdate(
  card: { purchased_for_self: boolean; buyer_email: string },
  newEmail: string
): { recipient_email_status: string; recipient_email_sent_at: string | null } {
  if (
    card.purchased_for_self &&
    normalizeRecipientEmail(card.buyer_email) === newEmail
  ) {
    return { recipient_email_status: "skipped", recipient_email_sent_at: null };
  }
  return { recipient_email_status: "pending", recipient_email_sent_at: null };
}

export async function updateGiftCardRecipientEmail(
  giftCardId: string,
  rawEmail: string
): Promise<
  | { ok: true; card: GiftCardRow }
  | { ok: false; error: string; status: number }
> {
  const parsed = parseRecipientEmailInput(rawEmail);
  if (!parsed.ok) {
    return { ok: false, error: parsed.message, status: 400 };
  }

  const { data: existing, error: fetchErr } = await supabaseServer
    .from("gift_cards")
    .select("id,buyer_email,purchased_for_self,recipient_email")
    .eq("id", giftCardId)
    .single();

  if (fetchErr || !existing) {
    return { ok: false, error: "Gift card not found.", status: 404 };
  }

  const previous = normalizeRecipientEmail(existing.recipient_email ?? "");
  if (previous === parsed.email) {
    const { data: card } = await supabaseServer
      .from("gift_cards")
      .select(GIFT_CARD_ADMIN_SELECT)
      .eq("id", giftCardId)
      .single();
    if (!card) {
      return { ok: false, error: "Gift card not found.", status: 404 };
    }
    return { ok: true, card: card as GiftCardRow };
  }

  const statusPatch = recipientEmailStatusAfterUpdate(existing, parsed.email);

  const { error: updateErr } = await supabaseServer
    .from("gift_cards")
    .update({
      recipient_email: parsed.email,
      ...statusPatch,
      updated_at: new Date().toISOString(),
    })
    .eq("id", giftCardId);

  if (updateErr) {
    console.error("updateGiftCardRecipientEmail", updateErr);
    return { ok: false, error: "Could not update recipient email.", status: 500 };
  }

  const { data: card, error: reloadErr } = await supabaseServer
    .from("gift_cards")
    .select(GIFT_CARD_ADMIN_SELECT)
    .eq("id", giftCardId)
    .single();

  if (reloadErr || !card) {
    return { ok: false, error: "Updated but failed to reload card.", status: 500 };
  }

  return { ok: true, card: card as GiftCardRow };
}