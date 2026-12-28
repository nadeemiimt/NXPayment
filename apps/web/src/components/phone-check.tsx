"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Sends a WhatsApp code and hands back the pass the server needs to create a payment. */
export function PhoneCheck({ onVerified }: { onVerified: (phonePass: string) => void }) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (challengeId) onVerified((await api.verifyPhoneCode(challengeId, code)).phonePass);
      else setChallengeId((await api.sendPhoneCode(phone)).challengeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not work");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-xl border border-[var(--nx-line)] bg-white/60 p-4"
    >
      <p className="text-sm text-[var(--nx-muted)]">
        {challengeId
          ? `Enter the code we sent to ${phone} on WhatsApp.`
          : "This shop checks your WhatsApp number before you pay."}
      </p>
      {challengeId ? (
        <label className="block text-sm font-medium">
          Code
          <Input
            key="code"
            className="mt-1.5 h-12 text-base"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
      ) : (
        <label className="block text-sm font-medium">
          WhatsApp number
          <Input
            key="phone"
            className="mt-1.5 h-12 text-base"
            type="tel"
            autoComplete="tel"
            required
            placeholder="98765 43210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </label>
      )}
      {error && <p className="text-sm text-[#9B2C2C]">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={busy}>
          {busy ? "One moment…" : challengeId ? "Check code" : "Send code"}
        </Button>
        {challengeId && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setChallengeId(null);
              setCode("");
              setError(null);
            }}
          >
            Change number
          </Button>
        )}
      </div>
    </form>
  );
}
