export type GiftCardStatus = "pending_payment" | "active" | "depleted" | "void";

export type GiftCardTransactionType = "purchase" | "redeem" | "refund" | "adjust" | "void";

export type GiftCardReferenceType = "signup" | "comp_signup" | "merch_order" | "gift_card";

export type GiftCardRow = {
  id: string;
  code: string | null;
  initial_amount: number;
  balance_remaining: number;
  status: GiftCardStatus;
  payment_method: "stripe" | "cash" | null;
  paid: boolean;
  purchased_for_self: boolean;
  buyer_email: string;
  buyer_name: string | null;
  buyer_profile_id: string | null;
  recipient_email: string | null;
  recipient_name: string | null;
  recipient_profile_id: string | null;
  recipient_email_status: string;
  recipient_email_sent_at: string | null;
  deliver_at: string | null;
  deliver_timezone: string | null;
  personal_message: string | null;
  paid_at: string | null;
  created_at: string;
};

/** Fields returned by admin list/detail APIs. */
export const GIFT_CARD_ADMIN_SELECT =
  "id, code, initial_amount, balance_remaining, status, payment_method, paid, paid_at, created_at, purchased_for_self, buyer_email, buyer_name, buyer_profile_id, recipient_email, recipient_name, recipient_profile_id, personal_message, deliver_at, deliver_timezone, recipient_email_status, recipient_email_sent_at";