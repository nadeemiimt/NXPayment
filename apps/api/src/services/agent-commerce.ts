import type { PaymentDto } from "@nxpayment/shared";
import { buildUpiDeepLinks } from "../rails/deep-links.js";
import { getProvider } from "../rails/registry.js";
import { listInventory } from "./inventory.js";
import { SameAmountInProgressError, createPayment, getAgentPayment } from "./payments.js";
import { createSale, planLine, totalForLines } from "./sales.js";
import { getActiveShop } from "./shops.js";

type CartLines = Array<{ itemId: string; qty: number }>;

function requireShopId(shopId?: string): string {
  const id = shopId ?? getActiveShop()?.id;
  if (!id) throw new Error("No active shop");
  return id;
}

export function agentListCatalog(opts?: {
  shopId?: string;
  page?: number;
  pageSize?: number;
  q?: string;
}) {
  const shopId = requireShopId(opts?.shopId);
  const page = listInventory(shopId, {
    page: opts?.page,
    pageSize: opts?.pageSize ?? 50,
    q: opts?.q,
  });
  return {
    shopId,
    page: page.page,
    pageSize: page.pageSize,
    total: page.total,
    items: page.items.map((i) => ({
      id: i.id,
      name: i.name,
      sku: i.sku,
      unitPricePaise: i.unitPricePaise,
      qty: i.qtyDisplay ?? i.qty,
      saleMode: i.saleMode,
      weightUnit: i.weightUnit,
    })),
  };
}

export function agentQuoteCart(input: { shopId?: string; lines: CartLines }) {
  const shopId = requireShopId(input.shopId);
  if (input.lines.length === 0) throw new Error("Cart is empty");
  const planned = input.lines.map((l) => planLine(l.itemId, l.qty));
  if (planned.some((l) => l.item.shopId !== shopId)) throw new Error("Unknown item for this shop");
  const subtotalPaise = planned.reduce((s, l) => s + l.amountPaise, 0);
  const totalPaise = totalForLines(planned);
  return {
    shopId,
    lines: planned.map((l) => ({
      itemId: l.item.id,
      name: l.item.name,
      qty: l.qty,
      unitPricePaise: l.ratePaise,
      linePaise: l.amountPaise,
    })),
    subtotalPaise,
    gstAddedPaise: totalPaise - subtotalPaise,
    totalPaise,
    currency: "INR" as const,
  };
}

function present(payment: PaymentDto) {
  return {
    payment,
    amountPaise: payment.amountPaise,
    upiUri: payment.upiUri,
    qrPayload: payment.upiUri,
    deepLinks: buildUpiDeepLinks(payment.upiUri),
    provider: payment.providerId ?? "upi_direct",
  };
}

/** A cart sells real stock under the same rules as the counter. An amount alone is a plain payment. */
export async function agentCreatePayment(input: {
  agentKeyId: string;
  amountPaise?: number;
  lines?: CartLines;
  shopId?: string;
  note?: string;
  merchantOrderId?: string;
  idempotencyKey?: string;
  confirmDuplicate?: boolean;
}) {
  const { amountPaise, lines, shopId, ...rest } = input;
  if (lines?.length) {
    agentQuoteCart({ shopId, lines });
    const sale = await createSale({ ...rest, lines });
    return present(sale.payment);
  }
  if (amountPaise == null) throw new Error("amountPaise or lines required");
  return present(await createPayment({ ...rest, amountPaise, shopId }));
}

/** Only payments made with the same key. */
export async function agentGetPayment(id: string, agentKeyId: string) {
  const payment = getAgentPayment(id, agentKeyId);
  if (!payment) return null;
  const provider = getProvider(payment.providerId ?? "upi_direct");
  return {
    ...present(payment),
    providerStatus: provider ? await provider.getStatus(id) : null,
  };
}

export { SameAmountInProgressError };
