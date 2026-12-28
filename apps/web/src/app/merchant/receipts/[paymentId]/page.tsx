"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api, type Receipt } from "@/lib/api";
import { formatDateTime, formatInr } from "@/lib/utils";
import { useRole } from "@/components/auth-gate";
import { Button } from "@/components/ui/button";

export default function ReceiptPrintPage() {
  const params = useParams<{ paymentId: string }>();
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const owner = useRole() === "owner";

  useEffect(() => {
    api
      .getReceipt(params.paymentId)
      .then((r) => setReceipt(r.receipt))
      .catch((e) => setError(e.message));
  }, [params.paymentId]);

  if (error) {
    return (
      <div>
        <p className="text-[#9B2C2C]">{error}</p>
        <Link href="/merchant/payments" className="mt-4 inline-block text-sm underline">
          Back to payments
        </Link>
      </div>
    );
  }

  if (!receipt) {
    return <p className="text-[var(--nx-muted)]">Loading receipt…</p>;
  }

  const widthClass = receipt.paperWidthMm === 80 ? "receipt-80" : "receipt-58";

  return (
    <div>
      <div className="no-print mb-6 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-semibold">Receipt</h1>
        <Button type="button" onClick={() => window.print()}>
          Print
        </Button>
        <Button asChild type="button" variant="outline">
          <a href={api.escposDownloadUrl(params.paymentId)}>Download for thermal printer</a>
        </Button>
        <Button asChild variant="outline">
          <Link href="/merchant">New payment</Link>
        </Button>
        {owner && (
          <Link href="/merchant/receipts" className="text-sm text-[var(--nx-muted)] underline">
            Receipt settings
          </Link>
        )}
      </div>
      <article className={`receipt-sheet ${widthClass}`}>
        {receipt.headerText && <p className="receipt-center">{receipt.headerText}</p>}
        <h2 className="receipt-center receipt-shop">{receipt.shopName}</h2>
        <p className="receipt-center receipt-muted">{receipt.brandName}</p>
        <hr className="receipt-rule" />
        <p className="receipt-center">
          {formatDateTime(receipt.paymentAt)}
        </p>
        <p>{receipt.status === "SUCCESS" ? "PAID" : "NOT PAID"}</p>
        <p>Txn: {receipt.paymentId}</p>
        {receipt.merchantOrderId && <p>Order: {receipt.merchantOrderId}</p>}
        <hr className="receipt-rule" />
        {receipt.lines.map((line, i) => (
          <div key={i} className="receipt-row">
            <span>{line.label}</span>
            <span>{line.amountPaise != null ? formatInr(line.amountPaise) : ""}</span>
          </div>
        ))}
        {receipt.discountPaise > 0 && (
          <div className="receipt-row">
            <span>Points discount</span>
            <span>-{formatInr(receipt.discountPaise)}</span>
          </div>
        )}
        {receipt.gst && (
          <>
            <hr className="receipt-rule" />
            {receipt.gst.taxablePaise != null && (
              <div className="receipt-row">
                <span>Taxable</span>
                <span>{formatInr(receipt.gst.taxablePaise)}</span>
              </div>
            )}
            {!!receipt.gst.cgstPaise && (
              <div className="receipt-row">
                <span>CGST</span>
                <span>{formatInr(receipt.gst.cgstPaise)}</span>
              </div>
            )}
            {!!receipt.gst.sgstPaise && (
              <div className="receipt-row">
                <span>SGST</span>
                <span>{formatInr(receipt.gst.sgstPaise)}</span>
              </div>
            )}
            {!!receipt.gst.igstPaise && (
              <div className="receipt-row">
                <span>IGST</span>
                <span>{formatInr(receipt.gst.igstPaise)}</span>
              </div>
            )}
            {receipt.gst.ratePercent != null && <p>GST {receipt.gst.ratePercent}%</p>}
          </>
        )}
        <hr className="receipt-rule" />
        <div className="receipt-row receipt-total">
          <span>TOTAL</span>
          <span>{formatInr(receipt.amountPaise)}</span>
        </div>
        {receipt.cashTenderedPaise != null && (
          <>
            <div className="receipt-row">
              <span>Bill</span>
              <span>{formatInr(receipt.amountPaise)}</span>
            </div>
            <div className="receipt-row">
              <span>Cash given</span>
              <span>{formatInr(receipt.cashTenderedPaise)}</span>
            </div>
            <div className="receipt-row">
              <span>Change returned</span>
              <span>{formatInr(receipt.changePaise ?? 0)}</span>
            </div>
          </>
        )}
        <p>{receipt.paidBy}</p>
        {receipt.utr && <p>UTR: {receipt.utr}</p>}
        <hr className="receipt-rule" />
        <p className="receipt-center">{receipt.thankYouText || "Thank you! Visit again."}</p>
        {receipt.footerText && <p className="receipt-center receipt-muted">{receipt.footerText}</p>}
      </article>

      <p className="no-print mt-6 text-xs text-[var(--nx-muted)]">
        In the print dialog, choose your thermal printer and turn off headers and footers. Paper width:{" "}
        {receipt.paperWidthMm} mm.
      </p>
    </div>
  );
}
