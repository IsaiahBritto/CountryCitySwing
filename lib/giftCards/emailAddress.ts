const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeRecipientEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function parseRecipientEmailInput(
  raw: string
): { ok: true; email: string } | { ok: false; message: string } {
  const email = normalizeRecipientEmail(raw);
  if (!email) {
    return { ok: false, message: "Recipient email is required." };
  }
  if (!EMAIL_RE.test(email)) {
    return { ok: false, message: "Please enter a valid email address." };
  }
  return { ok: true, email };
}