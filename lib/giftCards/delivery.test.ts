import { describe, expect, it } from "vitest";
import { canResendGiftCardRecipientEmail } from "@/lib/giftCards/resendEligibility";

describe("canResendGiftCardRecipientEmail", () => {
  it("allows resend when paid, code, and recipient email exist", () => {
    expect(
      canResendGiftCardRecipientEmail({
        paid: true,
        code: "CCS-ABCD-EFGH",
        recipient_email: "gift@example.com",
      })
    ).toEqual({ ok: true });
  });

  it("rejects unpaid cards", () => {
    expect(
      canResendGiftCardRecipientEmail({
        paid: false,
        code: "CCS-ABCD-EFGH",
        recipient_email: "gift@example.com",
      })
    ).toEqual({ ok: false, error: "Gift card is not paid." });
  });

  it("rejects missing code or recipient", () => {
    expect(
      canResendGiftCardRecipientEmail({
        paid: true,
        code: null,
        recipient_email: "gift@example.com",
      })
    ).toEqual({ ok: false, error: "Gift card has no code." });

    expect(
      canResendGiftCardRecipientEmail({
        paid: true,
        code: "CCS-ABCD-EFGH",
        recipient_email: "  ",
      })
    ).toEqual({ ok: false, error: "Gift card has no recipient email." });
  });
});