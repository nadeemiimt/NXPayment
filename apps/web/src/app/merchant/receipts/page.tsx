"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ReceiptSettingsPage() {
  const [paperWidthMm, setPaperWidthMm] = useState<58 | 80>(58);
  const [headerText, setHeaderText] = useState("");
  const [footerText, setFooterText] = useState("");
  const [thankYouText, setThankYouText] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getReceiptSettings()
      .then((r) => {
        setPaperWidthMm(r.receipt.paperWidthMm);
        setHeaderText(r.receipt.headerText ?? "");
        setFooterText(r.receipt.footerText ?? "");
        setThankYouText(r.receipt.thankYouText ?? "");
        setLoaded(true);
      })
      .catch((e) => setError(e.message));
  }, []);

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold">Receipts</h1>
      <p className="mt-2 max-w-2xl text-[var(--nx-muted)]">
        What a printed receipt says. Print from the receipt page that opens after you confirm a payment.
      </p>
      {error && <p className="mt-3 text-sm text-[#9B2C2C]">{error}</p>}
      {msg && <p className="mt-3 text-sm text-[var(--nx-accent)]">{msg}</p>}

      <form
        className="mt-8 grid max-w-xl gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          setMsg(null);
          try {
            await api.updateReceiptSettings({
              paperWidthMm,
              headerText: headerText.trim() || null,
              footerText: footerText.trim() || null,
              thankYouText: thankYouText.trim() || null,
            });
            setMsg("Receipt settings saved.");
          } catch (err) {
            setError(err instanceof Error ? err.message : "Save failed");
          }
        }}
      >
        <label className="block text-sm">
          <span className="text-[var(--nx-muted)]">Paper width</span>
          <select
            className="mt-1 flex h-11 w-full rounded-md border border-[var(--nx-line)] bg-white/80 px-3"
            disabled={!loaded}
            value={paperWidthMm}
            onChange={(e) => setPaperWidthMm(Number(e.target.value) as 58 | 80)}
          >
            <option value={58}>58mm</option>
            <option value={80}>80mm</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-[var(--nx-muted)]">Header</span>
          <Input
            className="mt-1"
            disabled={!loaded}
            value={headerText}
            onChange={(e) => setHeaderText(e.target.value)}
            placeholder="Optional header"
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--nx-muted)]">Footer</span>
          <Input
            className="mt-1"
            disabled={!loaded}
            value={footerText}
            onChange={(e) => setFooterText(e.target.value)}
            placeholder="GSTIN / address"
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--nx-muted)]">Thank-you line</span>
          <Input
            className="mt-1"
            disabled={!loaded}
            value={thankYouText}
            onChange={(e) => setThankYouText(e.target.value)}
            placeholder="Thank you! Visit again."
          />
        </label>
        <Button type="submit" disabled={!loaded}>Save</Button>
      </form>
    </div>
  );
}
