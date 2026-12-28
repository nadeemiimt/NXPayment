import { getDb } from "../db/schema.js";
import { istDateTime } from "../lib/ist.js";
import {
  centerLine,
  charsPerLine,
  encodeEscPosReceipt,
  moneyLine,
  separator,
  type PaperWidthMm,
} from "../lib/escpos.js";
import { getMerchantConfig } from "./merchant.js";
import { getShop } from "./shops.js";

export type { PaperWidthMm };

export interface ReceiptSettingsDto {
  paperWidthMm: PaperWidthMm;
  headerText: string | null;
  footerText: string | null;
  thankYouText: string | null;
  updatedAt: string;
}

interface ReceiptSettingsRow {
  paper_width_mm: number;
  header_text: string | null;
  footer_text: string | null;
  thank_you_text: string | null;
  updated_at: string;
}

export interface ReceiptLineItem {
  label: string;
  amountPaise: number | null;
  meta?: string;
}

export interface ReceiptDto {
  paymentId: string;
  shopName: string;
  brandName: string;
  printedAt: string;
  paymentAt: string;
  status: string;
  amountPaise: number;
  note: string | null;
  merchantOrderId: string | null;
  receivingVpa: string;
  /** Bank reference of the credit it was matched to, if any. */
  utr: string | null;
  paidBy: string | null;
  cashTenderedPaise: number | null;
  changePaise: number | null;
  discountPaise: number;
  upiRef: string | null;
  gst: {
    ratePercent: number | null;
    taxablePaise: number | null;
    cgstPaise: number | null;
    sgstPaise: number | null;
    igstPaise: number | null;
  } | null;
  lines: ReceiptLineItem[];
  headerText: string | null;
  footerText: string | null;
  thankYouText: string | null;
  paperWidthMm: PaperWidthMm;
  textLines: string[];
}

export function getReceiptSettings(): ReceiptSettingsDto {
  const row = getDb()
    .prepare("SELECT * FROM receipt_settings WHERE id = 1")
    .get() as ReceiptSettingsRow;
  return {
    paperWidthMm: (row.paper_width_mm === 80 ? 80 : 58) as PaperWidthMm,
    headerText: row.header_text,
    footerText: row.footer_text,
    thankYouText: row.thank_you_text,
    updatedAt: row.updated_at,
  };
}

export function updateReceiptSettings(input: {
  paperWidthMm?: PaperWidthMm;
  headerText?: string | null;
  footerText?: string | null;
  thankYouText?: string | null;
}): ReceiptSettingsDto {
  const current = getReceiptSettings();
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `UPDATE receipt_settings SET
        paper_width_mm = ?, header_text = ?, footer_text = ?, thank_you_text = ?, updated_at = ?
       WHERE id = 1`
    )
    .run(
      input.paperWidthMm ?? current.paperWidthMm,
      input.headerText !== undefined ? input.headerText : current.headerText,
      input.footerText !== undefined ? input.footerText : current.footerText,
      input.thankYouText !== undefined ? input.thankYouText : current.thankYouText,
      now
    );
  return getReceiptSettings();
}

interface PaymentReceiptRow {
  id: string;
  merchant_order_id: string | null;
  amount_paise: number;
  status: string;
  note: string | null;
  receiving_vpa: string;
  receiving_name: string;
  created_at: string;
  confirmed_at: string | null;
  shop_id: string | null;
  taxable_paise: number | null;
  cgst_paise: number | null;
  sgst_paise: number | null;
  igst_paise: number | null;
  gst_rate_percent: number | null;
  discount_paise: number;
  method: string;
  cash_tendered_paise: number | null;
  change_paise: number | null;
}

export function buildReceipt(paymentId: string): ReceiptDto | null {
  const row = getDb()
    .prepare(`SELECT * FROM payments WHERE id = ?`)
    .get(paymentId) as PaymentReceiptRow | undefined;
  if (!row) return null;

  const settings = getReceiptSettings();
  const merchant = getMerchantConfig();
  const shop = row.shop_id ? getShop(row.shop_id) : null;
  const shopName = shop?.name || row.receiving_name || merchant.displayName;
  const width = charsPerLine(settings.paperWidthMm);
  const printedAt = new Date().toISOString();
  const paymentAt = row.confirmed_at ?? row.created_at;

  const saleRows = getDb()
    .prepare(
      `SELECT label, amount_paise, sale_mode, qty, weight_unit, rate_paise
       FROM sale_lines WHERE payment_id = ? ORDER BY created_at ASC`
    )
    .all(paymentId) as Array<{
    label: string;
    amount_paise: number;
    sale_mode: string;
    qty: number;
    weight_unit: string | null;
    rate_paise: number;
  }>;

  const utr =
    (
      getDb()
        .prepare("SELECT utr FROM observed_credits WHERE matched_payment_id = ? AND utr IS NOT NULL")
        .get(paymentId) as { utr: string } | undefined
    )?.utr ?? null;

  const lines: ReceiptLineItem[] = [];
  if (saleRows.length > 0) {
    for (const s of saleRows) {
      const meta =
        s.sale_mode === "weight" && s.weight_unit
          ? `${s.qty} ${s.weight_unit} × Rs ${(s.rate_paise / 100).toFixed(2)}/${s.weight_unit}`
          : undefined;
      lines.push({ label: s.label, amountPaise: s.amount_paise, meta });
    }
  } else if (row.note) {
    lines.push({ label: row.note, amountPaise: row.amount_paise });
  } else {
    lines.push({ label: "Sale / UPI payment", amountPaise: row.amount_paise });
  }

  const hasGst =
    row.taxable_paise != null ||
    row.cgst_paise != null ||
    row.sgst_paise != null ||
    row.igst_paise != null;

  const gst = hasGst
    ? {
        ratePercent: row.gst_rate_percent,
        taxablePaise: row.taxable_paise,
        cgstPaise: row.cgst_paise,
        sgstPaise: row.sgst_paise,
        igstPaise: row.igst_paise,
      }
    : null;

  const textLines: string[] = [];
  if (settings.headerText) textLines.push(centerLine(settings.headerText, width));
  textLines.push(centerLine(shopName, width));
  textLines.push(centerLine(merchant.brandName, width));
  textLines.push(separator(width));
  textLines.push(centerLine(istDateTime(paymentAt), width));
  textLines.push(`Status: ${row.status}`.slice(0, width));
  textLines.push(`Txn: ${row.id}`.slice(0, width));
  if (row.merchant_order_id) {
    textLines.push(`Order: ${row.merchant_order_id}`.slice(0, width));
  }
  textLines.push(separator(width));

  for (const item of lines) {
    if (item.meta) textLines.push(item.meta.slice(0, width));
    if (item.amountPaise != null) {
      textLines.push(moneyLine(item.label.slice(0, 16), item.amountPaise, width));
    } else {
      textLines.push(item.label.slice(0, width));
    }
  }

  if (gst) {
    textLines.push(separator(width));
    if (gst.taxablePaise != null) {
      textLines.push(moneyLine("Taxable", gst.taxablePaise, width));
    }
    if (gst.cgstPaise) textLines.push(moneyLine("CGST", gst.cgstPaise, width));
    if (gst.sgstPaise) textLines.push(moneyLine("SGST", gst.sgstPaise, width));
    if (gst.igstPaise) textLines.push(moneyLine("IGST", gst.igstPaise, width));
    if (gst.ratePercent != null) {
      textLines.push(`GST ${gst.ratePercent}%`.slice(0, width));
    }
  }

  textLines.push(separator(width));
  if (row.discount_paise > 0) {
    textLines.push(moneyLine("Points discount", -row.discount_paise, width));
  }
  textLines.push(moneyLine("TOTAL", row.amount_paise, width));
  const paidBy =
    row.method === "cash" ? "Paid by cash" : row.method === "card_counter" ? "Paid by card" : null;
  if (row.method === "cash") {
    textLines.push(moneyLine("Bill", row.amount_paise, width));
    if (row.cash_tendered_paise != null) {
      textLines.push(moneyLine("Cash given", row.cash_tendered_paise, width));
    }
    if (row.change_paise != null) {
      textLines.push(moneyLine("Change", row.change_paise, width));
    }
  } else {
    textLines.push(`UPI: ${row.receiving_vpa}`.slice(0, width));
  }
  if (paidBy) textLines.push(paidBy);
  if (utr && row.method !== "cash") textLines.push(`UTR: ${utr}`.slice(0, width));
  textLines.push(separator(width));
  const thanks = settings.thankYouText || "Thank you! Visit again.";
  textLines.push(centerLine(thanks, width));
  if (settings.footerText) textLines.push(centerLine(settings.footerText, width));

  return {
    paymentId: row.id,
    shopName,
    brandName: merchant.brandName,
    printedAt,
    paymentAt,
    status: row.status,
    amountPaise: row.amount_paise,
    note: row.note,
    merchantOrderId: row.merchant_order_id,
    receivingVpa: row.receiving_vpa,
    utr,
    paidBy,
    cashTenderedPaise: row.method === "cash" ? row.cash_tendered_paise : null,
    changePaise: row.method === "cash" ? row.change_paise : null,
    discountPaise: row.discount_paise,
    upiRef: row.id,
    gst,
    lines,
    headerText: settings.headerText,
    footerText: settings.footerText,
    thankYouText: settings.thankYouText,
    paperWidthMm: settings.paperWidthMm,
    textLines,
  };
}

export function buildEscPosBinary(paymentId: string): Buffer | null {
  const receipt = buildReceipt(paymentId);
  if (!receipt) return null;
  return encodeEscPosReceipt({
    lines: receipt.textLines,
    widthMm: receipt.paperWidthMm,
    cut: true,
  });
}
