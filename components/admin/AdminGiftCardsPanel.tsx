"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import {
  normalizeRecipientEmail,
  parseRecipientEmailInput,
} from "@/lib/giftCards/emailAddress";
import { canResendGiftCardRecipientEmail } from "@/lib/giftCards/resendEligibility";
import { formatDeliverAtForEmail } from "@/lib/giftCards/schedule";
import type { GiftCardRow } from "@/lib/giftCards/types";

type PendingCard = {
  id: string;
  initial_amount: number;
  buyer_email: string;
  buyer_name: string | null;
  recipient_email: string | null;
  recipient_name: string | null;
  created_at: string;
};

type GiftCardTx = {
  id: string;
  gift_card_id: string;
  type: string;
  amount: number;
  balance_after: number;
  note: string | null;
  created_at: string;
};

function emailStatusBadgeClass(status: string): string {
  switch (status) {
    case "sent":
      return "bg-green-900/50 text-green-300";
    case "failed":
      return "bg-red-900/50 text-red-300";
    case "pending":
      return "bg-amber-900/50 text-amber-200";
    default:
      return "bg-neutral-700 text-neutral-300";
  }
}

function formatGiftType(card: GiftCardRow): string {
  if (card.purchased_for_self) return "Self";
  const name = card.recipient_name?.trim();
  return name ? `Gift for ${name}` : "Gift for someone else";
}

export default function AdminGiftCardsPanel() {
  const [pending, setPending] = useState<PendingCard[]>([]);
  const [lookupQ, setLookupQ] = useState("");
  const [listMode, setListMode] = useState<"active" | "search">("active");
  const [activeCards, setActiveCards] = useState<GiftCardRow[]>([]);
  const [searchCards, setSearchCards] = useState<GiftCardRow[]>([]);
  const [transactions, setTransactions] = useState<GiftCardTx[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundNote, setRefundNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [recipientEmailDraft, setRecipientEmailDraft] = useState("");

  const displayCards = listMode === "active" ? activeCards : searchCards;

  const token = async () => {
    const { data } = await supabaseBrowser.auth.getSession();
    return data.session?.access_token;
  };

  const loadPending = useCallback(async () => {
    const t = await token();
    if (!t) return;
    const res = await fetch("/api/admin/gift-cards/pending", {
      headers: { Authorization: `Bearer ${t}` },
    });
    if (res.ok) {
      const data = await res.json();
      setPending(data.cards ?? []);
    }
  }, []);

  const loadActive = useCallback(async (preserveSelection?: string | null) => {
    const t = await token();
    if (!t) return;
    const res = await fetch("/api/admin/gift-cards/active", {
      headers: { Authorization: `Bearer ${t}` },
    });
    if (!res.ok) {
      setError("Could not load active gift cards.");
      return;
    }
    const data = await res.json();
    const list = (data.cards ?? []) as GiftCardRow[];
    setActiveCards(list);
    setListMode("active");
    setTransactions([]);
    setSelectedId((prev) => {
      const keep = preserveSelection !== undefined ? preserveSelection : prev;
      if (keep && list.some((c) => c.id === keep)) return keep;
      return list[0]?.id ?? null;
    });
  }, []);

  useEffect(() => {
    void loadPending();
    void loadActive();
  }, [loadPending, loadActive]);

  const selectedCard =
    displayCards.find((c) => c.id === selectedId) ?? displayCards[0] ?? null;

  useEffect(() => {
    if (!selectedCard) {
      setRefundAmount("");
      setRecipientEmailDraft("");
      return;
    }
    const bal = Math.floor(Number(selectedCard.balance_remaining) || 0);
    setRefundAmount(bal > 0 ? String(bal) : "");
    setRecipientEmailDraft(selectedCard.recipient_email ?? "");
  }, [selectedId, displayCards, selectedCard]);

  const recipientEmailDirty =
    !!selectedCard &&
    normalizeRecipientEmail(recipientEmailDraft) !==
      normalizeRecipientEmail(selectedCard.recipient_email ?? "");

  const fetchLedgerForCard = async (cardId: string) => {
    const t = await token();
    if (!t) return;
    const res = await fetch(
      `/api/admin/gift-cards/lookup?q=${encodeURIComponent(cardId)}`,
      { headers: { Authorization: `Bearer ${t}` } }
    );
    if (res.ok) {
      const data = await res.json();
      setTransactions((data.transactions ?? []) as GiftCardTx[]);
    }
  };

  const selectCard = (id: string) => {
    setSelectedId(id);
    void fetchLedgerForCard(id);
  };

  useEffect(() => {
    if (selectedCard?.id && transactions.length === 0) {
      void fetchLedgerForCard(selectedCard.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load ledger when selection changes only
  }, [selectedCard?.id]);

  const mergeCardIntoLists = (updated: GiftCardRow) => {
    setActiveCards((prev) =>
      prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c))
    );
    setSearchCards((prev) =>
      prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c))
    );
  };

  const refreshList = async () => {
    if (listMode === "search" && lookupQ.trim()) {
      await runLookup();
    } else {
      await loadActive(selectedId);
    }
  };

  const runLookup = async () => {
    setError(null);
    setMessage(null);
    const t = await token();
    if (!t || !lookupQ.trim()) return;
    const res = await fetch(
      `/api/admin/gift-cards/lookup?q=${encodeURIComponent(lookupQ)}`,
      { headers: { Authorization: `Bearer ${t}` } }
    );
    if (!res.ok) {
      setSearchCards([]);
      setTransactions([]);
      setSelectedId(null);
      setError("Lookup failed.");
      return;
    }
    const data = await res.json();
    const list = (data.cards ?? []) as GiftCardRow[];
    setSearchCards(list);
    setListMode("search");
    setTransactions((data.transactions ?? []) as GiftCardTx[]);
    setSelectedId(list[0]?.id ?? null);
    setRefundAmount("");
    if (list.length === 0) {
      setError("No gift cards found.");
    }
  };

  const confirmCash = async (id: string) => {
    setLoading(true);
    setError(null);
    const t = await token();
    if (!t) return;
    const res = await fetch(`/api/admin/gift-cards/${id}/confirm-cash`, {
      method: "POST",
      headers: { Authorization: `Bearer ${t}` },
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Could not confirm cash payment.");
    } else {
      setMessage("Cash payment confirmed and gift card issued.");
    }
    await loadPending();
    await loadActive(selectedId);
    setLoading(false);
  };

  const saveRecipientEmail = async () => {
    if (!selectedCard) return;
    const parsed = parseRecipientEmailInput(recipientEmailDraft);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }

    setLoading(true);
    setError(null);
    setMessage(null);
    const t = await token();
    if (!t) return;
    const res = await fetch(
      `/api/admin/gift-cards/${selectedCard.id}/recipient-email`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${t}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ recipientEmail: parsed.email }),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Could not update recipient email.");
    } else {
      const card = data.card as GiftCardRow;
      mergeCardIntoLists(card);
      setRecipientEmailDraft(card.recipient_email ?? "");
      setMessage(
        card.recipient_email_status === "pending"
          ? `Recipient email updated to ${card.recipient_email}. Delivery status reset to pending — resend when ready.`
          : `Recipient email updated to ${card.recipient_email}.`
      );
    }
    setLoading(false);
  };

  const resendRecipient = async () => {
    if (!selectedCard) return;
    const eligible = canResendGiftCardRecipientEmail(selectedCard);
    if (!eligible.ok) {
      setError(eligible.error);
      return;
    }
    const to = selectedCard.recipient_email!.trim();
    if (
      !window.confirm(
        `Resend gift card email with code to ${to}?`
      )
    ) {
      return;
    }

    setLoading(true);
    setError(null);
    setMessage(null);
    const t = await token();
    if (!t) return;
    const res = await fetch(
      `/api/admin/gift-cards/${selectedCard.id}/resend-recipient`,
      { method: "POST", headers: { Authorization: `Bearer ${t}` } }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Resend failed.");
    } else {
      const sentAt = new Date().toISOString();
      mergeCardIntoLists({
        ...selectedCard,
        recipient_email_status: "sent",
        recipient_email_sent_at: sentAt,
      });
      setMessage(`Recipient email resent to ${data.sentTo ?? to}.`);
    }
    setLoading(false);
  };

  const submitRefund = async () => {
    if (!selectedCard) return;
    setError(null);
    setMessage(null);
    const amount = parseInt(refundAmount, 10);
    const balance = Math.floor(Number(selectedCard.balance_remaining) || 0);
    if (!Number.isInteger(amount) || amount <= 0) {
      setError("Enter a whole-dollar refund amount.");
      return;
    }
    if (amount > balance) {
      setError(`Refund cannot exceed remaining balance ($${balance}).`);
      return;
    }
    if (
      !window.confirm(
        `Refund $${amount} to original ${selectedCard.payment_method === "stripe" ? "Stripe" : "cash"} payment?`
      )
    ) {
      return;
    }

    setLoading(true);
    const t = await token();
    if (!t) return;
    const res = await fetch(`/api/admin/gift-cards/${selectedCard.id}/refund`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${t}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount,
        note: refundNote.trim() || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Refund failed.");
    } else {
      setMessage(
        `Refunded $${data.amountRefunded}. Balance now $${Number(data.balanceAfter).toFixed(0)}.`
      );
      await refreshList();
    }
    setLoading(false);
  };

  const canRefund =
    selectedCard &&
    selectedCard.paid &&
    selectedCard.status !== "void" &&
    selectedCard.status !== "pending_payment" &&
    (Number(selectedCard.balance_remaining) || 0) > 0;

  const canResend =
    selectedCard && canResendGiftCardRecipientEmail(selectedCard).ok;

  return (
    <div className="space-y-6 text-white">
      <div className="rounded-lg border border-neutral-700 bg-neutral-800 p-6">
        <h3 className="ccs-subsection-title text-yellow-400">Pending cash purchases</h3>
        {pending.length === 0 ? (
          <p className="mt-2 type-caption text-neutral-400">None pending.</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {pending.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-700 bg-neutral-900/60 p-3 text-sm"
              >
                <span className="text-gray-200">
                  ${Number(c.initial_amount).toFixed(0)} — {c.buyer_email}
                  {c.recipient_email && c.recipient_email !== c.buyer_email
                    ? ` → ${c.recipient_email}`
                    : ""}
                </span>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void confirmCash(c.id)}
                  className="rounded-md bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-500 disabled:opacity-50"
                >
                  Confirm cash paid
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-lg border border-neutral-700 bg-neutral-800 p-6">
        <h3 className="ccs-subsection-title text-yellow-400">Lookup &amp; refund</h3>
        <p className="mt-1 text-sm text-gray-400">
          Refunds return to the original payment method (Stripe or cash) for up
          to the remaining gift card balance. The balance is reduced by the
          refund amount, or set to $0 when fully refunded.
        </p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            className="flex-1 rounded-md border border-neutral-600 bg-neutral-700 px-3 py-2 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-yellow-400"
            placeholder="Code, email, or card id"
            value={lookupQ}
            onChange={(e) => setLookupQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void runLookup();
            }}
          />
          <button
            type="button"
            onClick={() => void runLookup()}
            className="rounded-md border border-yellow-400/50 bg-neutral-900 px-4 py-2 text-sm font-semibold text-yellow-400 hover:bg-yellow-400/10"
          >
            Search
          </button>
        </div>

        {listMode === "search" && (
          <button
            type="button"
            onClick={() => {
              setLookupQ("");
              setError(null);
              void loadActive(selectedId);
            }}
            className="mt-2 text-sm text-yellow-400/90 underline hover:text-yellow-300"
          >
            Back to all active cards
          </button>
        )}

        {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
        {message && <p className="mt-3 text-sm text-green-400">{message}</p>}

        <div className="mt-6 flex flex-col gap-6 lg:flex-row">
          <div className="lg:w-80 lg:shrink-0">
            <p className="type-caption text-gray-400">
              {listMode === "active"
                ? `Active cards (${displayCards.length})`
                : `Search results (${displayCards.length})`}
            </p>
            {displayCards.length === 0 ? (
              <p className="mt-2 text-sm text-neutral-500">
                {listMode === "active"
                  ? "No active gift cards with balance."
                  : "No results."}
              </p>
            ) : (
              <ul className="mt-2 max-h-[min(70vh,32rem)] space-y-1 overflow-y-auto pr-1">
                {displayCards.map((c) => {
                  const selected = c.id === (selectedId ?? displayCards[0]?.id);
                  const recipientDiff =
                    c.recipient_email &&
                    c.recipient_email.toLowerCase() !== c.buyer_email.toLowerCase();
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => selectCard(c.id)}
                        className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                          selected
                            ? "border-yellow-400/60 bg-neutral-900/90"
                            : "border-neutral-700 bg-neutral-900/40 hover:border-neutral-600"
                        }`}
                      >
                        <div className="font-mono text-gray-100">
                          {c.code ?? c.id.slice(0, 8)}
                        </div>
                        <div className="mt-0.5 text-gray-300">
                          ${Number(c.balance_remaining).toFixed(0)} left
                        </div>
                        <div className="mt-1 truncate text-xs text-gray-500">
                          {c.buyer_email}
                          {recipientDiff ? ` → ${c.recipient_email}` : ""}
                        </div>
                        <span
                          className={`mt-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${emailStatusBadgeClass(c.recipient_email_status)}`}
                        >
                          {c.recipient_email_status}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="min-w-0 flex-1">
            {selectedCard ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-neutral-700 bg-neutral-900/50 p-4 text-sm">
                  <dl className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <dt className="text-gray-500">Code</dt>
                      <dd className="font-mono text-gray-100">{selectedCard.code ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-500">Status</dt>
                      <dd className="capitalize text-gray-100">{selectedCard.status}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-500">Gift type</dt>
                      <dd className="text-gray-100">{formatGiftType(selectedCard)}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-500">Initial / balance</dt>
                      <dd className="text-gray-100">
                        ${Number(selectedCard.initial_amount).toFixed(0)} / $
                        {Number(selectedCard.balance_remaining).toFixed(0)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-500">Paid via</dt>
                      <dd className="capitalize text-gray-100">
                        {selectedCard.payment_method ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-500">Purchased</dt>
                      <dd className="text-gray-100">
                        {selectedCard.created_at
                          ? new Date(selectedCard.created_at).toLocaleString()
                          : "—"}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-gray-500">Buyer</dt>
                      <dd className="text-gray-100">
                        {selectedCard.buyer_name ? `${selectedCard.buyer_name} — ` : ""}
                        {selectedCard.buyer_email}
                        {selectedCard.buyer_profile_id ? (
                          <span className="ml-2 type-caption text-green-400/90">
                            (account linked)
                          </span>
                        ) : null}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-gray-500">Recipient name</dt>
                      <dd className="text-gray-100">
                        {selectedCard.recipient_name?.trim() || "—"}
                        {selectedCard.recipient_profile_id ? (
                          <span className="ml-2 type-caption text-green-400/90">
                            (account linked)
                          </span>
                        ) : null}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-gray-500">Recipient email</dt>
                      <dd className="mt-1">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                          <input
                            type="email"
                            value={recipientEmailDraft}
                            onChange={(e) => setRecipientEmailDraft(e.target.value)}
                            className="w-full rounded-md border border-neutral-600 bg-neutral-700 px-3 py-2 text-white placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-yellow-400"
                            placeholder="name@example.com"
                          />
                          <button
                            type="button"
                            disabled={loading || !recipientEmailDirty}
                            onClick={() => void saveRecipientEmail()}
                            className="shrink-0 rounded-md border border-yellow-400/50 px-4 py-2 text-sm font-semibold text-yellow-400 hover:bg-yellow-400/10 disabled:opacity-40"
                          >
                            Save email
                          </button>
                        </div>
                        {recipientEmailDirty ? (
                          <p className="mt-1 type-caption text-amber-200/90">
                            Saving resets email delivery to pending so you can resend
                            to the corrected address.
                          </p>
                        ) : null}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-500">Email delivery status</dt>
                      <dd className="capitalize text-gray-100">
                        {selectedCard.recipient_email_status}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-500">Email sent at</dt>
                      <dd className="text-gray-100">
                        {selectedCard.recipient_email_sent_at
                          ? new Date(selectedCard.recipient_email_sent_at).toLocaleString()
                          : "—"}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-gray-500">Scheduled delivery</dt>
                      <dd className="text-gray-100">
                        {selectedCard.deliver_at
                          ? formatDeliverAtForEmail(
                              selectedCard.deliver_at,
                              selectedCard.deliver_timezone
                            )
                          : "—"}
                      </dd>
                    </div>
                  </dl>

                  {selectedCard.personal_message?.trim() ? (
                    <div className="mt-4 rounded-md border border-neutral-700 bg-neutral-950/50 p-3">
                      <p className="type-caption text-gray-500">Personal message</p>
                      <p className="mt-1 whitespace-pre-wrap text-gray-300 italic">
                        {selectedCard.personal_message.trim()}
                      </p>
                    </div>
                  ) : null}

                  <p className="mt-4 type-caption text-neutral-500">
                    Recipients redeem with the code at checkout. Account linking
                    for gift recipients is not available yet.
                  </p>

                  <div className="mt-4 flex flex-wrap gap-2 border-t border-neutral-700 pt-4">
                    <button
                      type="button"
                      disabled={loading || !canResend}
                      onClick={() => void resendRecipient()}
                      className="rounded-md border border-neutral-500 px-4 py-2 text-sm font-semibold text-gray-200 hover:border-yellow-400/50 hover:text-yellow-300 disabled:opacity-40"
                    >
                      {loading ? "Working…" : "Resend recipient email"}
                    </button>
                  </div>

                  {canRefund ? (
                    <div className="mt-4 border-t border-neutral-700 pt-4">
                      <h4 className="text-sm font-semibold text-white">
                        Refund to original payment
                      </h4>
                      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
                        <label className="flex-1 text-sm text-gray-300">
                          Amount (whole dollars)
                          <input
                            type="number"
                            min={1}
                            max={Math.floor(Number(selectedCard.balance_remaining) || 0)}
                            step={1}
                            value={refundAmount}
                            onChange={(e) => {
                              const v = e.target.value;
                              if (v === "" || /^\d+$/.test(v)) setRefundAmount(v);
                            }}
                            className="mt-1 w-full rounded-md border border-neutral-600 bg-neutral-700 px-3 py-2 text-white"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => void submitRefund()}
                          className="btn-signup whitespace-nowrap px-4 py-2 text-sm disabled:opacity-50"
                        >
                          {loading ? "Processing…" : "Refund balance"}
                        </button>
                      </div>
                      <input
                        type="text"
                        placeholder="Optional note"
                        value={refundNote}
                        onChange={(e) => setRefundNote(e.target.value)}
                        className="mt-2 w-full rounded-md border border-neutral-600 bg-neutral-700 px-3 py-2 text-sm text-white"
                      />
                    </div>
                  ) : (
                    <p className="mt-4 text-sm text-neutral-500">
                      No refundable balance on this card.
                    </p>
                  )}
                </div>

                {transactions.length > 0 && (
                  <div>
                    <h4 className="text-sm font-medium text-gray-300">Ledger</h4>
                    <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs text-gray-400">
                      {transactions
                        .filter((tx) => tx.gift_card_id === selectedCard.id)
                        .slice(0, 30)
                        .map((tx) => (
                          <li
                            key={tx.id}
                            className="rounded border border-neutral-800 bg-neutral-950/50 px-2 py-1"
                          >
                            {new Date(tx.created_at).toLocaleString()} — {tx.type}{" "}
                            {Number(tx.amount) >= 0 ? "+" : ""}
                            ${Number(tx.amount).toFixed(0)} → balance $
                            {Number(tx.balance_after).toFixed(0)}
                            {tx.note ? ` (${tx.note})` : ""}
                          </li>
                        ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-neutral-500">Select a gift card from the list.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}