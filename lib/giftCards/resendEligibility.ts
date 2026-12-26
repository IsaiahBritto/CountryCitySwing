export function canResendGiftCardRecipientEmail(card: {
  paid?: boolean;
  code?: string | null;
  recipient_email?: string | null;
}): { ok: true } | { ok: false; error: string } {
  if (!card.paid) {
    return { ok: false, error: "Gift card is not paid." };
  }
  if (!card.code?.trim()) {
    return { ok: false, error: "Gift card has no code." };
  }
  if (!card.recipient_email?.trim()) {
    return { ok: false, error: "Gift card has no recipient email." };
  }
  return { ok: true };
}