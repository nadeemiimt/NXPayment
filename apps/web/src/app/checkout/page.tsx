"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { NxAtmosphere } from "@/components/nx-atmosphere";
import { NxLogo } from "@/components/nx-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api, type ApiError, type CheckoutConfig, type Payment } from "@/lib/api";
import { PhoneCheck } from "@/components/phone-check";
import { formatInr, newKey, parseRupees } from "@/lib/utils";

export default function CheckoutStartPage() {
  const router = useRouter();
  const [config, setConfig] = useState<CheckoutConfig | null>(null);
  const [rupees, setRupees] = useState("");
  const [orderId, setOrderId] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dupOpen, setDupOpen] = useState(false);
  const [dupKind, setDupKind] = useState<"same" | "one">("same");
  const [existing, setExisting] = useState<Payment[]>([]);
  const [phonePass, setPhonePass] = useState<string | null>(null);

  useEffect(() => {
    api.checkoutConfig().then(setConfig).catch((e) => setError(e.message));
  }, []);

  async function create(confirmDuplicate = false) {
    setLoading(true);
    setError(null);
    const amountPaise = parseRupees(rupees);
    if (amountPaise === null) {
      setError("Enter a valid amount in rupees");
      setLoading(false);
      return;
    }
    try {
      const { payment } = await api.createPayment({
        amountPaise,
        merchantOrderId: orderId || undefined,
        note: note || undefined,
        confirmDuplicate,
        idempotencyKey: newKey("web"),
        phonePass: phonePass ?? undefined,
      });
      setDupOpen(false);
      router.push(`/checkout/${payment.id}`);
    } catch (err) {
      const e = err as Error & {
        status?: number;
        body?: { existing?: Payment[]; message?: string; requireConfirmDuplicate?: boolean };
      };
      if (e.status === 409 && e.body?.requireConfirmDuplicate) {
        setDupKind((e as ApiError).code === "payment_in_progress" ? "one" : "same");
        setExisting(e.body?.existing ?? []);
        setDupOpen(true);
      } else {
        setError(e.message);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative min-h-screen overflow-x-hidden">
      <NxAtmosphere />
      <div className="relative z-10">
        <SiteHeader
          shop={
            config?.hideNxChrome
              ? { brandName: config.brandName, logoUrl: config.logoUrl ?? null }
              : null
          }
        />
        <div className="mx-auto max-w-lg px-4 pb-16 pt-2 sm:px-5 sm:pt-4">
          <div className="nx-rise mb-5 flex items-center gap-3">
            {!config?.hideNxChrome && <NxLogo size={40} />}
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-[var(--nx-accent)] sm:text-sm">
                {config?.hideNxChrome ? config.brandName : "NXPayment · SimpleCheckout"}
              </p>
              <h1 className="font-display mt-1 text-3xl font-semibold leading-tight text-[var(--nx-ink)] sm:text-4xl">
                Pay {config?.shopName ?? "merchant"}
              </h1>
            </div>
          </div>
          <p className="nx-rise text-[var(--nx-muted)]" style={{ animationDelay: "60ms" }}>
            Funds go directly to{" "}
            <span className="break-all font-medium text-[var(--nx-ink)]">
              {config?.receivingVpa ?? "the shop's UPI ID"}
            </span>
            .{config?.hideNxChrome ? "" : " NXPayment never holds the money."}
          </p>

          <div
            className="nx-rise mt-8 space-y-4"
            style={{ animationDelay: "120ms" }}
          >
            <label className="block text-sm font-medium">
              Amount (₹)
              <Input
                className="mt-1.5 h-12 text-base"
                inputMode="decimal"
                value={rupees}
                onChange={(e) => setRupees(e.target.value)}
              />
            </label>
            <label className="block text-sm font-medium">
              Order reference (optional)
              <Input
                className="mt-1.5 h-12 text-base"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                placeholder="ORD-1042"
              />
            </label>
            <label className="block text-sm font-medium">
              Note (optional)
              <Input
                className="mt-1.5 h-12 text-base"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Table 4"
              />
            </label>
            {config && !config.ready && (
              <p className="text-sm text-[#9B2C2C]">This shop is not ready to take payments yet.</p>
            )}
            {config?.phoneCheckRequired && !phonePass && <PhoneCheck onVerified={setPhonePass} />}
            {phonePass && <p className="text-sm text-[var(--nx-accent)]">Your number is verified.</p>}
            {error && <p className="text-sm text-[#9B2C2C]">{error}</p>}
            <Button
              className="w-full"
              size="lg"
              disabled={loading || config?.ready === false || (config?.phoneCheckRequired && !phonePass)}
              onClick={() => create(false)}
            >
              {loading ? "Creating…" : "Continue to UPI"}
            </Button>
          </div>
        </div>
      </div>

      <Dialog open={dupOpen} onOpenChange={setDupOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dupKind === "one" ? "Another payment is in progress" : "Same amount already in progress"}
            </DialogTitle>
            <DialogDescription>
              {dupKind === "one"
                ? "This shop takes one payment at a time. Start this one only if that is intentional."
                : `Another payment for ${formatInr(parseRupees(rupees) ?? 0)} is waiting for merchant confirmation. Start another only if this is intentional.`}
            </DialogDescription>
          </DialogHeader>
          {existing[0] && (
            <p className="mb-4 rounded-md bg-[var(--nx-mist)] px-3 py-2 text-sm">
              Existing: {existing[0].id.slice(0, 8)}… · {existing[0].status}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button variant="outline" className="flex-1" onClick={() => setDupOpen(false)}>
              Cancel
            </Button>
            <Button className="flex-1" disabled={loading} onClick={() => create(true)}>
              Start anyway
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}
