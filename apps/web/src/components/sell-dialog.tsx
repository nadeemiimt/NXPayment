"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, type ApiError, type InventoryItem, type LoyaltyCustomer } from "@/lib/api";
import { formatInr, newKey } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export function SellDialog({ item, onClose }: { item: InventoryItem; onClose: () => void }) {
  const router = useRouter();
  const loose = item.saleMode === "weight";
  const [amount, setAmount] = useState(loose ? "" : "1");
  const [phone, setPhone] = useState("");
  const [customer, setCustomer] = useState<LoyaltyCustomer | null>(null);
  const [points, setPoints] = useState("");
  const [key, setKey] = useState(() => newKey("sale"));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const n = Number(amount);
  const total = n > 0 && item.unitPricePaise != null ? Math.round(n * item.unitPricePaise) : null;

  async function findCustomer() {
    setError(null);
    try {
      setCustomer((await api.lookupLoyaltyByPhone(phone)).customer);
    } catch (e) {
      setCustomer(null);
      setError((e as ApiError).status === 404 ? "No customer with this phone. Add them under Loyalty." : (e as Error).message);
    }
  }

  async function sell(accepted: { margin?: boolean; duplicate?: boolean } = {}): Promise<void> {
    if (!(n > 0)) return setError(loose ? `Enter the weight in ${item.weightUnit}.` : "Enter how many.");
    setBusy(true);
    setError(null);
    try {
      const { payment } = await api.quickSale(item.id, {
        ...(loose ? { weightDisplay: n } : { qty: n }),
        customerId: customer?.id,
        pointsToRedeem: customer ? Number(points) || 0 : undefined,
        acceptMarginWarning: accepted.margin,
        confirmDuplicate: accepted.duplicate,
        idempotencyKey: key,
      });
      router.push(`/merchant/sale/${payment.id}`);
    } catch (err) {
      const e = err as ApiError;
      setBusy(false);
      if (e.status === 409 && e.code === "margin_guard" && !accepted.margin) {
        if (window.confirm(`${e.message}\n\nSell anyway?`)) return sell({ ...accepted, margin: true });
        return;
      }
      if (e.code === "same_amount_in_progress" && !accepted.duplicate) {
        const ok = window.confirm(
          "Another payment of the same amount is still open, so the two will look the same in your bank messages.\n\nStart this one too?"
        );
        if (ok) return sell({ ...accepted, duplicate: true });
        return;
      }
      setError(e.message);
    }
  }

  /** A changed sale is a new sale, so it needs its own key. */
  const change = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    set(e.target.value);
    setKey(newKey("sale"));
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Sell {item.name}</DialogTitle>
          <DialogDescription>
            {item.unitPricePaise != null && formatInr(item.unitPricePaise)}
            {loose ? ` / ${item.weightUnit}` : " each"} ·{" "}
            {loose ? `${item.qtyDisplay ?? 0} ${item.weightUnit}` : item.qty} in stock
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void sell();
          }}
        >
          <label className="block text-sm font-medium">
            {loose ? `Weight (${item.weightUnit})` : "Quantity"}
            <Input
              className="mt-1.5 h-12 text-lg"
              type="number"
              inputMode="decimal"
              min={0}
              step={loose ? "any" : 1}
              autoFocus
              value={amount}
              onChange={change(setAmount)}
              required
            />
          </label>

          {customer ? (
            <div className="rounded-md bg-[var(--nx-mist)] p-3 text-sm">
              <p className="flex justify-between gap-2">
                <span className="font-medium">
                  {customer.name || customer.phone} · {customer.points} points
                </span>
                <button type="button" className="underline" onClick={() => setCustomer(null)}>
                  Remove
                </button>
              </p>
              {customer.points > 0 && (
                <label className="mt-2 block">
                  Points to use
                  <Input
                    className="mt-1"
                    type="number"
                    min={0}
                    max={customer.points}
                    value={points}
                    onChange={change(setPoints)}
                    placeholder="0"
                  />
                </label>
              )}
            </div>
          ) : (
            <div>
              <label className="block text-sm font-medium" htmlFor="sell-phone">
                Customer phone for points (optional)
              </label>
              <div className="mt-1.5 flex gap-2">
                <Input
                  id="sell-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    void findCustomer();
                  }}
                />
                <Button type="button" variant="outline" disabled={!phone.trim()} onClick={findCustomer}>
                  Find
                </Button>
              </div>
            </div>
          )}

          {error && <p className="text-sm text-[#9B2C2C]">{error}</p>}
          <Button size="lg" className="w-full" disabled={busy}>
            {busy ? "Opening…" : total != null ? `Show QR · ${formatInr(total)}` : "Show QR"}
          </Button>
          <p className="text-xs text-[var(--nx-muted)]">
            Stock is held while the QR is open and given back if the sale is not paid. Points and added GST
            change the final amount.
          </p>
        </form>
      </DialogContent>
    </Dialog>
  );
}
