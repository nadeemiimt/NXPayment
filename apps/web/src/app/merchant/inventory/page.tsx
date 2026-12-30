"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  api,
  inventoryFileUrl,
  type InventoryFileKind,
  type InventoryItem,
  type Location,
  type PricingBreakdown,
  type ProjectedProfit,
  type SaleMode,
  type Shop,
  type WeightUnit,
} from "@/lib/api";
import { formatInr } from "@/lib/utils";
import { useRole } from "@/components/auth-gate";
import { InventoryPhotoField } from "@/components/inventory-photo-field";
import { PriceComparePanel, PriceCompareSetup } from "@/components/price-compare";
import { SellDialog } from "@/components/sell-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function paiseFromRupees(raw: string): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100);
}

function billCheckText(
  check: InventoryItem["billCheck"] | "match" | "mismatch" | "need_amount" | null,
  billPaise: number | null,
  lotPaise: number | null
) {
  if (check === "match" && lotPaise != null) {
    return `The bill amount matches the initial purchase of ${formatInr(lotPaise)}.`;
  }
  if (check === "mismatch" && billPaise != null && lotPaise != null) {
    return `The bill amount ${formatInr(billPaise)} does not match the initial purchase of ${formatInr(lotPaise)}.`;
  }
  if (check === "need_amount") return "Enter the amount on the bill to cross-check the initial purchase.";
  return null;
}

export default function InventoryPage() {
  const owner = useRole() === "owner";
  const [shop, setShop] = useState<Shop | null>(null);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [locations, setLocations] = useState<Location[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [selling, setSelling] = useState<InventoryItem | null>(null);
  const [checking, setChecking] = useState<InventoryItem | null>(null);
  const [comparing, setComparing] = useState<InventoryItem | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [qty, setQty] = useState("");
  const [saleMode, setSaleMode] = useState<SaleMode>("unit");
  const [weightUnit, setWeightUnit] = useState<WeightUnit>("kg");
  const [bulkQty, setBulkQty] = useState("");
  const [bulkCostInr, setBulkCostInr] = useState("");
  const [unitPriceInr, setUnitPriceInr] = useState("");
  const [sellN, setSellN] = useState("100");
  const [locationId, setLocationId] = useState("");
  const [packSize, setPackSize] = useState("");
  const [batchNo, setBatchNo] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [billAmountInr, setBillAmountInr] = useState("");
  const [itemImage, setItemImage] = useState<File | null>(null);
  const [batchImage, setBatchImage] = useState<File | null>(null);
  const [purchaseBill, setPurchaseBill] = useState<File | null>(null);
  const [preview, setPreview] = useState<{
    pricing: PricingBreakdown;
    projectedProfit: ProjectedProfit;
  } | null>(null);

  const unit = saleMode === "weight" ? weightUnit : "piece";
  const isPharmacy = shop?.businessType === "pharmacy";

  const load = useCallback(async () => {
    const shops = await api.listShops();
    const active = shops.shops.find((s) => s.id === shops.activeShopId) ?? shops.shops[0] ?? null;
    setShop(active);
    if (!active) return;
    const [inv, loc] = await Promise.all([
      api.listInventory({ shopId: active.id, page, pageSize: 25, q: search || undefined }),
      api.listLocations(active.id),
    ]);
    setItems(inv.items);
    setTotalPages(inv.totalPages);
    setTotal(inv.total);
    setLocations(loc.locations);
    setChecking((current) => (current ? inv.items.find((i) => i.id === current.id) ?? current : null));
  }, [page, search]);

  useEffect(() => {
    load().catch((e) => setError(e.message));
    const onChange = () => load().catch(() => undefined);
    window.addEventListener("nx-shop-changed", onChange);
    return () => window.removeEventListener("nx-shop-changed", onChange);
  }, [load]);

  const pricingBody = useMemo(
    () => ({
      bulkQty: Number(bulkQty) || 0,
      bulkCostPaise: paiseFromRupees(bulkCostInr),
      unitPricePaise: paiseFromRupees(unitPriceInr),
      sellQty: Number(sellN) || 0,
      saleMode,
    }),
    [bulkQty, bulkCostInr, unitPriceInr, sellN, saleMode]
  );

  useEffect(() => {
    if (!owner || !formOpen || pricingBody.bulkQty <= 0 || pricingBody.unitPricePaise <= 0) {
      setPreview(null);
      return;
    }
    const t = setTimeout(() => {
      api
        .previewPricing(pricingBody)
        .then(setPreview)
        .catch(() => setPreview(null));
    }, 200);
    return () => clearTimeout(t);
  }, [pricingBody, owner, formOpen]);

  function resetForm() {
    setEditing(null);
    setName("");
    setSku("");
    setQty("");
    setSaleMode("unit");
    setWeightUnit("kg");
    setBulkQty("");
    setBulkCostInr("");
    setUnitPriceInr("");
    setSellN("100");
    setLocationId("");
    setPackSize("");
    setBatchNo("");
    setExpiryDate("");
    setBillAmountInr("");
    setItemImage(null);
    setBatchImage(null);
    setPurchaseBill(null);
  }

  function fillEdit(item: InventoryItem) {
    setEditing(item);
    setFormOpen(true);
    setChecking(null);
    setName(item.name);
    setSku(item.sku ?? "");
    setSaleMode(item.saleMode);
    setWeightUnit(item.weightUnit ?? "kg");
    setQty(
      item.saleMode === "weight"
        ? String(item.qtyDisplay ?? 0)
        : String(item.qty)
    );
    setBulkQty(String(item.bulkQty ?? 1));
    setBulkCostInr(String((item.bulkCostPaise ?? 0) / 100));
    setUnitPriceInr(String((item.unitPricePaise ?? 0) / 100));
    setSellN(String(item.projectedProfit?.sellQty ?? (item.saleMode === "weight" ? 1 : 100)));
    setLocationId(item.locationId ?? "");
    setPackSize(item.packSize ?? "");
    setBatchNo(item.batchNo ?? "");
    setExpiryDate(item.expiryDate ?? "");
    setBillAmountInr(item.purchaseBillAmountPaise != null ? String(item.purchaseBillAmountPaise / 100) : "");
    setItemImage(null);
    setBatchImage(null);
    setPurchaseBill(null);
  }

  const formBillPaise = billAmountInr === "" ? null : paiseFromRupees(billAmountInr);
  const formLotPaise = bulkCostInr === "" ? null : paiseFromRupees(bulkCostInr);
  const formHasBill = !!purchaseBill || !!editing?.hasPurchaseBill;
  const formBillCheck = !formHasBill
    ? null
    : formBillPaise == null || formLotPaise == null
      ? "need_amount"
      : formBillPaise === formLotPaise
        ? "match"
        : "mismatch";

  async function saveFiles(itemId: string) {
    if (itemImage) await api.putInventoryFile(itemId, "item-image", itemImage);
    if (batchImage) await api.putInventoryFile(itemId, "batch-image", batchImage);
    if (purchaseBill) await api.putInventoryFile(itemId, "purchase-bill", purchaseBill);
  }

  async function removeFile(kind: InventoryFileKind) {
    if (!editing) return;
    setError(null);
    try {
      const { item } = await api.deleteInventoryFile(editing.id, kind);
      setEditing(item);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the file");
    }
  }

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold">Inventory</h1>
      <p className="mt-2 max-w-2xl text-[var(--nx-muted)]">
        Tap Sell to show a UPI QR for an item. Stock goes down when the sale is paid.
      </p>
      {error && <p className="mt-3 text-sm text-[#9B2C2C]">{error}</p>}

      <PriceCompareSetup owner={owner} />

      {owner && !formOpen && (
        <Button className="mt-6" type="button" onClick={() => setFormOpen(true)}>
          Add item
        </Button>
      )}

      {owner && formOpen && <form
        className="mt-6 grid max-w-3xl gap-3 rounded-2xl border border-[var(--nx-line)] bg-white/60 p-5 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (!shop) return;
          const body: Record<string, unknown> = {
            shopId: shop.id,
            name,
            sku: sku || null,
            saleMode,
            weightUnit: saleMode === "weight" ? weightUnit : null,
            bulkQty: Number(bulkQty),
            bulkCostPaise: paiseFromRupees(bulkCostInr),
            unitPricePaise: paiseFromRupees(unitPriceInr),
            locationId: locationId || null,
            packSize: packSize || null,
            batchNo: batchNo || null,
            expiryDate: expiryDate || null,
            purchaseBillAmountPaise: billAmountInr === "" ? null : paiseFromRupees(billAmountInr),
          };
          if (saleMode === "weight") body.qtyDisplay = Number(qty) || 0;
          else body.qty = Number(qty) || 0;
          try {
            const saved = editing
              ? await api.updateInventory(editing.id, body)
              : await api.createInventory(body);
            await saveFiles(saved.item.id);
            resetForm();
            setFormOpen(false);
            await load();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Save failed");
          }
        }}
      >
        <h2 className="font-display text-xl sm:col-span-2">{editing ? `Edit ${editing.name}` : "New item"}</h2>
        <Field label="Item name" wide>
          <Input required value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Sold by">
          <select
            className="flex h-11 w-full rounded-md border border-[var(--nx-line)] bg-white/80 px-3 font-normal"
            value={saleMode}
            onChange={(e) => {
              const m = e.target.value as SaleMode;
              setSaleMode(m);
              setSellN(m === "weight" ? "1" : "100");
            }}
          >
            <option value="unit">Piece</option>
            <option value="weight">Weight or volume (loose)</option>
          </select>
        </Field>
        {saleMode === "weight" ? (
          <Field label="Measured in">
            <select
              className="flex h-11 w-full rounded-md border border-[var(--nx-line)] bg-white/80 px-3 font-normal"
              value={weightUnit}
              onChange={(e) => setWeightUnit(e.target.value as WeightUnit)}
            >
              <option value="kg">kg</option>
              <option value="g">g</option>
              <option value="L">L</option>
              <option value="ml">ml</option>
            </select>
          </Field>
        ) : (
          <Field label="SKU (optional)">
            <Input value={sku} onChange={(e) => setSku(e.target.value)} />
          </Field>
        )}
        <Field label={`Selling price (₹ per ${unit})`}>
          <Input
            required
            type="number"
            min={0}
            step="0.01"
            value={unitPriceInr}
            onChange={(e) => setUnitPriceInr(e.target.value)}
          />
        </Field>
        <Field label={`In stock now (${saleMode === "weight" ? weightUnit : "pieces"})`}>
          <Input
            required
            type="number"
            min={0}
            step={saleMode === "weight" ? "any" : 1}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
          />
        </Field>
        <Field label={`Bought in a lot of (${saleMode === "weight" ? weightUnit : "pieces"})`}>
          <Input
            required
            type="number"
            min={0}
            step="any"
            value={bulkQty}
            onChange={(e) => setBulkQty(e.target.value)}
          />
        </Field>
        <Field label="Paid for that lot (₹)">
          <Input
            required
            type="number"
            min={0}
            step="0.01"
            value={bulkCostInr}
            onChange={(e) => setBulkCostInr(e.target.value)}
          />
        </Field>
        {locations.length > 0 && (
          <Field label="Location">
            <select
              className="flex h-11 w-full rounded-md border border-[var(--nx-line)] bg-white/80 px-3 font-normal"
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
            >
              <option value="">No location</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field label="Batch no. (optional)">
          <Input value={batchNo} onChange={(e) => setBatchNo(e.target.value)} />
        </Field>
        {isPharmacy && (
          <>
            <Field label="Pack size">
              <Input value={packSize} onChange={(e) => setPackSize(e.target.value)} />
            </Field>
            <Field label="Expiry date">
              <Input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
            </Field>
          </>
        )}

        <InventoryPhotoField
          label="Item image"
          uploadLabel="Upload photo"
          accept="image/jpeg,image/png,image/webp,image/gif"
          allowCamera
          file={itemImage}
          onFile={setItemImage}
          existingUrl={editing?.hasItemImage ? inventoryFileUrl(editing.id, "item-image", editing.updatedAt) : null}
          alt="Item image"
          onRemove={editing?.hasItemImage ? () => void removeFile("item-image") : undefined}
        />
        <InventoryPhotoField
          label="Batch image for reference"
          uploadLabel="Upload photo"
          accept="image/jpeg,image/png,image/webp,image/gif"
          allowCamera
          file={batchImage}
          onFile={setBatchImage}
          existingUrl={editing?.hasBatchImage ? inventoryFileUrl(editing.id, "batch-image", editing.updatedAt) : null}
          alt="Batch image"
          onRemove={editing?.hasBatchImage ? () => void removeFile("batch-image") : undefined}
        />
        <InventoryPhotoField
          label="Original purchase bill"
          uploadLabel="Upload bill"
          accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
          allowCamera
          file={purchaseBill}
          onFile={setPurchaseBill}
          existingUrl={
            editing?.hasPurchaseBill ? inventoryFileUrl(editing.id, "purchase-bill", editing.updatedAt) : null
          }
          mime={purchaseBill?.type || editing?.purchaseBillMime}
          alt="Purchase bill"
          onRemove={editing?.hasPurchaseBill ? () => void removeFile("purchase-bill") : undefined}
        />
        <p className="sm:col-span-2 text-sm font-normal text-[var(--nx-muted)]">
          A PDF of the bill can be uploaded. A paper bill can be photographed.
        </p>
        <Field label="Amount on the bill (₹)">
          <Input
            type="number"
            min={0}
            step="0.01"
            value={billAmountInr}
            onChange={(e) => setBillAmountInr(e.target.value)}
          />
        </Field>
        {formHasBill && (
          <p className="sm:col-span-2 text-sm" data-testid="bill-check">
            {billCheckText(formBillCheck, formBillPaise, formLotPaise)}
          </p>
        )}

        {preview && (
          <div className="sm:col-span-2 rounded-md border border-[var(--nx-line)] bg-white/50 px-4 py-3 text-sm">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                Cost <strong>{formatInr(preview.pricing.costPerUnitPaise)}</strong>, profit{" "}
                <strong className="text-[var(--nx-accent)]">
                  {formatInr(preview.pricing.profitPerUnitPaise)}
                </strong>{" "}
                per {unit}.
              </span>
              <label className="inline-flex items-center gap-2">
                Sell
                <Input
                  aria-label="Quantity for profit preview"
                  className="h-8 w-20"
                  type="number"
                  min={0}
                  step="any"
                  value={sellN}
                  onChange={(e) => setSellN(e.target.value)}
                />
                and earn <strong>{formatInr(preview.projectedProfit.profitPaise)}</strong>
              </label>
            </p>
          </div>
        )}

        <div className="sm:col-span-2 flex gap-2">
          <Button type="submit">{editing ? "Save changes" : "Save item"}</Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              resetForm();
              setFormOpen(false);
            }}
          >
            Cancel
          </Button>
        </div>
      </form>}

      {comparing && (
        <PriceComparePanel
          item={comparing}
          onClose={() => setComparing(null)}
        />
      )}

      {owner && checking && (
        <section className="mt-6 max-w-3xl rounded-2xl border border-[var(--nx-line)] bg-white/60 p-5">
          <h2 className="font-display text-xl">Check purchase bill for {checking.name}</h2>
          <p className="mt-2 text-sm text-[var(--nx-muted)]">
            Initial purchase {checking.bulkCostPaise != null ? formatInr(checking.bulkCostPaise) : "—"}.
            {checking.purchaseBillAmountPaise != null
              ? ` Amount on the bill ${formatInr(checking.purchaseBillAmountPaise)}.`
              : ""}
          </p>
          <p className="mt-2 text-sm" data-testid="saved-bill-check">
            {billCheckText(checking.billCheck, checking.purchaseBillAmountPaise, checking.bulkCostPaise)}
          </p>
          {checking.hasPurchaseBill && (
            <div className="mt-3">
              <FilePreview
                file={null}
                existingUrl={inventoryFileUrl(checking.id, "purchase-bill", checking.updatedAt)}
                mime={checking.purchaseBillMime}
                alt={`Purchase bill for ${checking.name}`}
              />
            </div>
          )}
          {checking.hasBatchImage && (
            <div className="mt-3">
              <p className="text-sm font-medium">Batch image</p>
              <FilePreview
                file={null}
                existingUrl={inventoryFileUrl(checking.id, "batch-image", checking.updatedAt)}
                alt={`Batch image for ${checking.name}`}
              />
            </div>
          )}
          <Button className="mt-4" type="button" variant="ghost" onClick={() => setChecking(null)}>
            Close
          </Button>
        </section>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Input
          className="max-w-xs"
          placeholder="Search name / SKU"
          value={search}
          onChange={(e) => {
            setPage(1);
            setSearch(e.target.value);
          }}
        />
        <span className="text-sm text-[var(--nx-muted)]">
          {total} items · page {page}/{totalPages}
        </span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={page <= 1}
          onClick={() => setPage((p) => Math.max(1, p - 1))}
        >
          Prev
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={page >= totalPages}
          onClick={() => setPage((p) => p + 1)}
        >
          Next
        </Button>
      </div>

      {selling && <SellDialog item={selling} onClose={() => setSelling(null)} />}

      <div className="mt-6 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wider text-[var(--nx-muted)]">
            <tr>
              <th className="py-2 pr-3">Item</th>
              <th className="py-2 pr-3">Stock</th>
              <th className="py-2 pr-3">Price</th>
              {owner && <th className="hidden py-2 pr-3 sm:table-cell">Profit each</th>}
              <th className="py-2"> </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-t border-[var(--nx-line)]">
                <td className="py-3 pr-3">
                  <div className="flex items-start gap-3">
                    {item.hasItemImage && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={inventoryFileUrl(item.id, "item-image", item.updatedAt)}
                        alt=""
                        className="h-12 w-12 rounded-md object-cover"
                      />
                    )}
                    <div>
                      <div className="font-medium">{item.name}</div>
                      <div className="text-xs text-[var(--nx-muted)]">
                        {item.saleMode === "weight" ? `loose, by ${item.weightUnit}` : "piece"}
                        {item.sku ? ` · ${item.sku}` : ""}
                        {item.locationName ? ` · ${item.locationName}` : ""}
                        {item.batchNo ? ` · batch ${item.batchNo}` : ""}
                        {item.expiryDate ? ` · expires ${item.expiryDate}` : ""}
                      </div>
                      {owner && item.billCheck === "match" && (
                        <div className="text-xs text-[var(--nx-accent)]">Bill matches the initial purchase</div>
                      )}
                      {owner && item.billCheck === "mismatch" && (
                        <div className="text-xs text-[#9B2C2C]">Bill does not match the initial purchase</div>
                      )}
                    </div>
                  </div>
                </td>
                <td className="py-3 pr-3">
                  {item.saleMode === "weight"
                    ? `${item.qtyDisplay ?? 0} ${item.weightUnit}`
                    : item.qty}
                </td>
                <td className="py-3 pr-3">
                  {item.unitPricePaise != null
                    ? `${formatInr(item.unitPricePaise)}${item.saleMode === "weight" ? `/${item.weightUnit}` : ""}`
                    : "—"}
                </td>
                {owner && (
                  <td className="hidden py-3 pr-3 text-[var(--nx-accent)] sm:table-cell">
                    {item.pricing ? formatInr(item.pricing.profitPerUnitPaise) : "—"}
                  </td>
                )}
                <td className="py-3 text-right sm:whitespace-nowrap">
                  <Button
                    size="sm"
                    type="button"
                    disabled={item.qty <= 0}
                    onClick={() => setSelling(item)}
                  >
                    {item.qty <= 0 ? "Out" : "Sell"}
                  </Button>
                  <button
                    type="button"
                    className="ml-3 text-[var(--nx-accent)] underline"
                    onClick={() => {
                      setComparing(item);
                      setChecking(null);
                      setFormOpen(false);
                      resetForm();
                    }}
                  >
                    Compare
                  </button>
                  {owner && (
                    <>
                      {item.hasPurchaseBill && (
                        <button
                          type="button"
                          className="ml-3 text-[var(--nx-accent)] underline"
                          onClick={() => {
                            setChecking(item);
                            setFormOpen(false);
                            resetForm();
                          }}
                        >
                          Check bill
                        </button>
                      )}
                      <button
                        type="button"
                        className="ml-3 text-[var(--nx-accent)] underline"
                        onClick={() => {
                          fillEdit(item);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="ml-3 text-[var(--nx-muted)] underline"
                        onClick={async () => {
                          if (!window.confirm(`Delete ${item.name}? Past sales keep their records.`)) return;
                          try {
                            await api.deleteInventory(item.id);
                            await load();
                          } catch (e) {
                            setError((e as Error).message);
                          }
                        }}
                      >
                        Delete
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 && !error && (
          <p className="mt-4 text-sm text-[var(--nx-muted)]">{search ? "No item matches your search." : "No items yet for this shop."}</p>
        )}
      </div>
    </div>
  );
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={`block text-sm font-medium ${wide ? "sm:col-span-2" : ""}`}>
      {label}
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

function FilePreview({
  file,
  existingUrl,
  mime,
  alt,
  onRemove,
}: {
  file: File | null;
  existingUrl: string | null;
  mime?: string | null;
  alt: string;
  onRemove?: () => void;
}) {
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      setLocalUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setLocalUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const url = localUrl ?? existingUrl;
  if (!url) return null;
  const type = file?.type || mime || "";
  const isPdf = type === "application/pdf" || url.endsWith(".pdf");

  return (
    <div className="mt-2 flex flex-wrap items-start gap-3">
      {isPdf ? (
        <a className="text-sm text-[var(--nx-accent)] underline" href={url} target="_blank" rel="noreferrer">
          Open purchase bill
        </a>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={alt} className="max-h-40 rounded-md border border-[var(--nx-line)] object-contain" />
      )}
      {onRemove && (
        <button type="button" className="text-sm text-[var(--nx-muted)] underline" onClick={onRemove}>
          Remove
        </button>
      )}
    </div>
  );
}
