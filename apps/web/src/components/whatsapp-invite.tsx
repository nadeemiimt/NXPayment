"use client";

import { useState } from "react";
import { api, type Payment } from "@/lib/api";
import { formatInr } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function WhatsAppInvite({ payment }: { payment: Payment }) {
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ sent: boolean; shareUrl: string } | null>(null);

  return (
    <Dialog
      onOpenChange={() => {
        setError(null);
        setResult(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="lg">
          Send on WhatsApp
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send {formatInr(payment.amountPaise)} on WhatsApp</DialogTitle>
          <DialogDescription>The customer gets the amount and your UPI details.</DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="space-y-3 text-sm">
            {result.sent ? (
              <p>
                Sent with the QR code. WhatsApp delivers it only if this customer messaged your shop in
                the last 24 hours. If it does not arrive, send it yourself.
              </p>
            ) : (
              <p>The message is ready. Send it from your own WhatsApp.</p>
            )}
            <Button asChild variant={result.sent ? "outline" : "default"} className="w-full">
              <a href={result.shareUrl} target="_blank" rel="noreferrer">
                Open WhatsApp
              </a>
            </Button>
          </div>
        ) : (
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                setResult(await api.invitePayment(payment.id, phone));
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not send");
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="block text-sm font-medium">
              Customer&apos;s mobile number
              <Input
                className="mt-1.5"
                type="tel"
                required
                placeholder="98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>
            {error && <p className="text-sm text-[#9B2C2C]">{error}</p>}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Preparing…" : "Continue"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
