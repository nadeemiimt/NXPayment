"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  api,
  type InventoryImportPreview,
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
import { CameraScan } from "@/components/camera-scan";
import { SellDialog } from "@/components/sell-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function paiseFromRupees(raw: string): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100);
}

async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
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
  const [formOpen, setFormOpen] = useState(false);
  const scanRef = useRef<HTMLInputElement>(null);
  const [scan, setScan] = useState("");
  const [scanNote, setScanNote] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [importFile, setImportFile] = useState<{ name: string; contentBase64: string } | null>(null);
  const [importPreview, setImportPreview] = useState<InventoryImportPreview | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importResult, setImportResult] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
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
    setBarcode("");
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
  }

  function fillEdit(item: InventoryItem) {
    setEditing(item);
    setFormOpen(true);
    setName(item.name);
    setSku(item.sku ?? "");
    setBarcode(item.barcode ?? "");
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
  }

  const handleBarcode = useCallback(
    async (raw: string) => {
      const code = raw.trim();
      if (!code || !shop) return;
      setError(null);
      setScanNote(null);
      try {
        const found = await api.lookupInventory(code, shop.id);
        setScan("");
        if (found.item) {
          if (owner) {
            fillEdit(found.item);
            setScanNote(`Opened ${found.item.name} to update stock.`);
            window.scrollTo({ top: 0, behavior: "smooth" });
          } else {
            setSearch(found.item.barcode || found.item.sku || found.item.name);
            setPage(1);
            setScanNote(`${found.item.name} is already in this shop.`);
          }
          return;
        }
        if (!owner) {
          setScanNote("That barcode is new. Only the owner can add items.");
          return;
        }
        resetForm();
        setBarcode(code);
        setFormOpen(true);
        setScanNote("New barcode. Fill in the item and save.");
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not look up that barcode.");
      } finally {
        scanRef.current?.focus();
      }
    },
    [owner, shop]
  );

  useEffect(() => {
    if (!formOpen && !cameraOpen) scanRef.current?.focus();
  }, [formOpen, cameraOpen, shop]);

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold">Inventory</h1>
      <p className="mt-2 max-w-2xl text-[var(--nx-muted)]">
        Tap Sell to show a UPI QR for an item. Stock goes down when the sale is paid.
      </p>
      {error && <p className="mt-3 text-sm text-[#9B2C2C]">{error}</p>}

      <div className="mt-6 rounded-2xl border border-[var(--nx-line)] bg-white/60 p-4 sm:p-5">
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            void handleBarcode(scan);
          }}
        >
          <label className="block min-w-0 flex-1 text-sm font-medium">
            Scan barcode
            <Input
              ref={scanRef}
              className="mt-1.5"
              value={scan}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              inputMode="text"
              placeholder="USB scanner, or type the code and press Enter"
              onChange={(e) => setScan(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit">Find</Button>
            <Button type="button" variant="outline" onClick={() => setCameraOpen(true)}>
              Camera
            </Button>
          </div>
        </form>
        <p className="mt-2 text-sm text-[var(--nx-muted)]">
          A USB or Bluetooth scanner types the code here and sends Enter. Camera works on a phone or a computer with a camera.
        </p>
        {scanNote && <p className="mt-2 text-sm">{scanNote}</p>}

        {owner && (
          <div className="mt-4 border-t border-[var(--nx-line)] pt-4">
            <label className="block text-sm font-medium">
              Excel or CSV
              <Input
                className="mt-1.5"
                type="file"
                accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file || !shop) return;
                  setImportBusy(true);
                  setImportResult(null);
                  setError(null);
                  try {
                    const contentBase64 = await fileToBase64(file);
                    const preview = await api.previewInventoryImport({
                      filename: file.name,
                      contentBase64,
                      shopId: shop.id,
                    });
                    setImportFile({ name: file.name, contentBase64 });
                    setImportPreview(preview);
                  } catch (err) {
                    setImportFile(null);
                    setImportPreview(null);
                    setError(err instanceof Error ? err.message : "Could not read that file.");
                  } finally {
                    setImportBusy(false);
                  }
                }}
              />
            </label>
            <p className="mt-2 text-sm text-[var(--nx-muted)]">
              Required columns: name and barcode. Optional: price, cost, stock, unit. Rows with errors are not saved.
            </p>
            {importBusy && <p className="mt-2 text-sm">Reading the file…</p>}
            {importPreview && (
              <div className="mt-3">
                <p className="text-sm">
                  Preview: {importPreview.addCount} to add, {importPreview.updateCount} to update
                  {importPreview.errorCount ? `, ${importPreview.errorCount} with errors` : ""}.
                </p>
                <div className="mt-2 max-h-64 overflow-auto rounded-md border border-[var(--nx-line)]">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs uppercase tracking-wider text-[var(--nx-muted)]">
                      <tr>
                        <th className="px-2 py-2">Row</th>
                        <th className="px-2 py-2">Name</th>
                        <th className="px-2 py-2">Barcode</th>
                        <th className="px-2 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importPreview.rows.map((row) => (
                        <tr key={row.row} className="border-t border-[var(--nx-line)]">
                          <td className="px-2 py-2">{row.row}</td>
                          <td className="px-2 py-2">{row.name || "—"}</td>
                          <td className="px-2 py-2">{row.barcode || "—"}</td>
                          <td className="px-2 py-2">
                            {row.action === "error" ? (
                              <span className="text-[#9B2C2C]">{row.error}</span>
                            ) : row.action === "update" ? (
                              "Update"
                            ) : (
                              "Add"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={!importFile || importPreview.addCount + importPreview.updateCount === 0}
                    onClick={async () => {
                      if (!importFile || !shop) return;
                      setImportBusy(true);
                      setError(null);
                      try {
                        const result = await api.applyInventoryImport({
                          filename: importFile.name,
                          contentBase64: importFile.contentBase64,
                          shopId: shop.id,
                        });
                        setImportResult(
                          `Added ${result.added}, updated ${result.updated}` +
                            (result.skipped ? `. ${result.skipped} row${result.skipped === 1 ? "" : "s"} not saved.` : ".")
                        );
                        setImportPreview(null);
                        setImportFile(null);
                        await load();
                      } catch (err) {
                        setError(err instanceof Error ? err.message : "Import failed");
                      } finally {
                        setImportBusy(false);
                      }
                    }}
                  >
                    Save good rows
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setImportPreview(null);
                      setImportFile(null);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
            {importResult && <p className="mt-2 text-sm">{importResult}</p>}
          </div>
        )}
      </div>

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
            barcode: barcode || null,
            saleMode,
            weightUnit: saleMode === "weight" ? weightUnit : null,
            bulkQty: Number(bulkQty),
            bulkCostPaise: paiseFromRupees(bulkCostInr),
            unitPricePaise: paiseFromRupees(unitPriceInr),
            locationId: locationId || null,
            packSize: packSize || null,
            batchNo: batchNo || null,
            expiryDate: expiryDate || null,
          };
          if (saleMode === "weight") body.qtyDisplay = Number(qty) || 0;
          else body.qty = Number(qty) || 0;
          try {
            if (editing) await api.updateInventory(editing.id, body);
            else await api.createInventory(body);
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
        <Field label="Barcode">
          <Input value={barcode} onChange={(e) => setBarcode(e.target.value)} autoComplete="off" />
        </Field>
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

        {isPharmacy && (
          <>
            <Field label="Pack size">
              <Input value={packSize} onChange={(e) => setPackSize(e.target.value)} />
            </Field>
            <Field label="Batch no.">
              <Input value={batchNo} onChange={(e) => setBatchNo(e.target.value)} />
            </Field>
            <Field label="Expiry date">
              <Input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
            </Field>
          </>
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

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Input
          className="max-w-xs"
          placeholder="Search name / SKU / barcode"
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

      <CameraScan
        open={cameraOpen}
        onOpenChange={setCameraOpen}
        onCode={handleBarcode}
      />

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
                  <div className="font-medium">{item.name}</div>
                  <div className="text-xs text-[var(--nx-muted)]">
                    {item.saleMode === "weight" ? `loose, by ${item.weightUnit}` : "piece"}
                    {item.barcode ? ` · ${item.barcode}` : item.sku ? ` · ${item.sku}` : ""}
                    {item.locationName ? ` · ${item.locationName}` : ""}
                    {item.expiryDate ? ` · expires ${item.expiryDate}` : ""}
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
                  {owner && (
                    <>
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
