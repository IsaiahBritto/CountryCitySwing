import { describe, expect, it } from "vitest";
import { parseRecipientEmailInput } from "@/lib/giftCards/emailAddress";

describe("parseRecipientEmailInput", () => {
  it("accepts a normal email", () => {
    expect(parseRecipientEmailInput("Sky@Example.COM")).toEqual({
      ok: true,
      email: "sky@example.com",
    });
  });

  it("rejects missing or invalid addresses", () => {
    expect(parseRecipientEmailInput("")).toEqual({
      ok: false,
      message: "Recipient email is required.",
    });
    expect(parseRecipientEmailInput("mitchell")).toEqual({
      ok: false,
      message: "Please enter a valid email address.",
    });
    expect(parseRecipientEmailInput("a@b")).toEqual({
      ok: false,
      message: "Please enter a valid email address.",
    });
  });
});