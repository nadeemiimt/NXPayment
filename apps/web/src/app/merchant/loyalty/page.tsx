"use client";

import { useCallback, useEffect, useState } from "react";
import {
  api,
  type ApiError,
  type LoyaltyCustomer,
  type LoyaltyNudge,
  type NextBestOffer,
} from "@/lib/api";
import { copyText, formatInr, parseRupees } from "@/lib/utils";
import { useRole } from "@/components/auth-gate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function LoyaltyPage() {
  const owner = useRole() === "owner";
  const [customers, setCustomers] = useState<LoyaltyCustomer[]>([]);
  const [nudges, setNudges] = useState<LoyaltyNudge[]>([]);
  const [lookupPhone, setLookupPhone] = useState("");
  const [found, setFound] = useState<{ customer: LoyaltyCustomer; offer: NextBestOffer | null } | null>(null);
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [c, n] = await Promise.all([api.listLoyaltyCustomers(), owner ? api.loyaltyNudges() : null]);
    setCustomers(c.customers);
    setNudges(n?.nudges ?? []);
  }, [owner]);

  const run = useCallback(async (task: () => Promise<void>) => {
    setError(null);
    setMsg(null);
    try {
      await task();
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => void run(load), [run, load]);

  const openCustomer = (id: string) =>
    run(async () => {
      const r = await api.getLoyaltyCustomer(id);
      setFound({ customer: r.customer, offer: r.nextBestOffer });
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold">Loyalty</h1>
      <p className="mt-2 max-w-2xl text-[var(--nx-muted)]">
        Regular customers earn points on paid sales. To use points, tap Sell in Inventory and enter the
        customer&apos;s phone.
      </p>
      {error && <p className="mt-3 text-sm text-[#9B2C2C]">{error}</p>}
      {msg && <p className="mt-3 text-sm text-[var(--nx-accent)]">{msg}</p>}

      <h2 className="font-display mt-8 text-2xl">Find a customer</h2>
      <form
        className="mt-4 flex max-w-xl gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            setFound(null);
            try {
              const r = await api.lookupLoyaltyByPhone(lookupPhone);
              setFound({ customer: r.customer, offer: r.nextBestOffer });
            } catch (err) {
              if ((err as ApiError).status === 404) throw new Error("No customer with this phone yet.");
              throw err;
            }
          });
        }}
      >
        <Input
          required
          type="tel"
          aria-label="Phone to look up"
          placeholder="Phone"
          value={lookupPhone}
          onChange={(e) => setLookupPhone(e.target.value)}
        />
        <Button type="submit">Find</Button>
      </form>
      {found && (
        <div className="mt-3 max-w-xl rounded-lg border border-[var(--nx-line)] bg-white/50 p-4 text-sm">
          <p className="font-medium">
            {found.customer.name || found.customer.phone} · {found.customer.points} points ·{" "}
            {found.customer.tier}
          </p>
          {found.offer ? (
            <div className="mt-2">
              <p className="text-[var(--nx-accent)]">Suggested: {found.offer.title}</p>
              <p className="text-[var(--nx-muted)]">{found.offer.reason}</p>
              <Button
                className="mt-2"
                size="sm"
                type="button"
                onClick={() =>
                  run(async () => {
                    const { result } = await api.acceptLoyaltyOffer(found.customer.id, found.offer!.id);
                    setFound({ customer: result.customer, offer: null });
                    await load();
                    setMsg(`Added ${result.pointsAdded} points.`);
                  })
                }
              >
                Give this offer
              </Button>
            </div>
          ) : (
            <p className="mt-1 text-[var(--nx-muted)]">No offer right now.</p>
          )}
        </div>
      )}

      <h2 className="font-display mt-10 text-2xl">Add a customer</h2>
      <form
        className="mt-4 flex max-w-xl flex-wrap gap-2 sm:flex-nowrap"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await api.enrollLoyaltyCustomer({ phone, name: name || null });
            setPhone("");
            setName("");
            await load();
            setMsg("Customer added.");
          });
        }}
      >
        <Input
          required
          type="tel"
          aria-label="New customer phone"
          placeholder="Phone"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <Input
          aria-label="New customer name"
          placeholder="Name (optional)"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit">Add</Button>
      </form>

      <h2 className="font-display mt-10 text-2xl">Customers</h2>
      <ul className="mt-4 space-y-3">
        {customers.map((c) => (
          <li key={c.id} className="border-b border-[var(--nx-line)] pb-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <button type="button" className="text-left font-medium underline" onClick={() => openCustomer(c.id)}>
                {c.name || c.phone}
              </button>
              <p>
                {c.points} points · {c.visitCount} visits · {formatInr(c.lifetimeSpendPaise)}
              </p>
            </div>
            <p className="text-[var(--nx-muted)]">
              {c.phone} · {c.tier}
              {c.daysSinceLastPurchase != null
                ? ` · last bought ${c.daysSinceLastPurchase} days ago`
                : " · no purchases yet"}
              {c.stamp.required > 0 ? ` · stamp ${c.stamp.visits}/${c.stamp.required}` : ""}
            </p>
          </li>
        ))}
        {customers.length === 0 && !error && <p className="text-[var(--nx-muted)]">No loyalty customers yet.</p>}
      </ul>

      {owner && nudges.length > 0 && (
        <>
          <h2 className="font-display mt-10 text-2xl">Worth a message</h2>
          <div className="mt-4 space-y-4">
            {nudges.map((n) => (
              <article key={n.id} className="rounded-lg border border-[var(--nx-line)] bg-white/50 p-4">
                <h3 className="font-medium">{n.title}</h3>
                <p className="mt-1 text-sm text-[var(--nx-muted)]">{n.reason}</p>
                <p className="mt-2 text-sm">“{n.message}”</p>
                <Button
                  className="mt-3"
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    run(async () => {
                      if (!(await copyText(n.message))) throw new Error("Could not copy the message.");
                      setMsg(`Message copied. Send it to ${n.phone} yourself.`);
                    })
                  }
                >
                  Copy message
                </Button>
              </article>
            ))}
          </div>
        </>
      )}

      {owner && <Rules run={run} onSaved={() => setMsg("Loyalty rules saved.")} />}
    </div>
  );
}

function Rules({ run, onSaved }: { run: (t: () => Promise<void>) => Promise<void>; onSaved: () => void }) {
  const [form, setForm] = useState({
    pointsPerRupee: "",
    pointValue: "",
    stampVisits: "",
    stampReward: "",
    silver: "",
    gold: "",
  });

  useEffect(() => {
    void run(async () => {
      const { rules } = await api.getLoyaltyRules();
      setForm({
        pointsPerRupee: String(rules.pointsPerRupee),
        pointValue: String(rules.paisePerPointRedeem / 100),
        stampVisits: String(rules.stampVisitsRequired),
        stampReward: String(rules.stampRewardPaise / 100),
        silver: String(rules.silverThresholdPaise / 100),
        gold: String(rules.goldThresholdPaise / 100),
      });
    });
  }, [run]);

  const field = (key: keyof typeof form, label: string, step = "0.01") => (
    <label className="block text-sm font-medium">
      {label}
      <Input
        className="mt-1.5"
        type="number"
        min={0}
        step={step}
        required
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </label>
  );
  const paise = (v: string) => parseRupees(v) ?? 0;
  const back = Number(form.pointsPerRupee) * Number(form.pointValue) * 100;

  return (
    <>
      <h2 className="font-display mt-12 text-2xl">Rules</h2>
      <form
        className="mt-4 grid max-w-xl gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await api.updateLoyaltyRules({
              pointsPerRupee: Number(form.pointsPerRupee),
              paisePerPointRedeem: paise(form.pointValue),
              stampVisitsRequired: Number(form.stampVisits),
              stampRewardPaise: paise(form.stampReward),
              silverThresholdPaise: paise(form.silver),
              goldThresholdPaise: paise(form.gold),
            });
            onSaved();
          });
        }}
      >
        {field("pointsPerRupee", "Points for each ₹1 spent", "any")}
        {field("pointValue", "One point is worth (₹)")}
        {field("stampVisits", "Visits for a reward (0 = off)", "1")}
        {field("stampReward", "Reward, given as points worth (₹)")}
        {field("silver", "Silver after spending (₹)")}
        {field("gold", "Gold after spending (₹)")}
        <p
          className={`text-sm sm:col-span-2 ${back > 20 ? "font-medium text-[#9B2C2C]" : "text-[var(--nx-muted)]"}`}
        >
          Customers get {Number.isFinite(back) ? Math.round(back * 100) / 100 : 0}% of what they spend back as
          points.{back > 20 ? " That is very high. Check the first two numbers." : ""}
        </p>
        <Button type="submit" className="sm:col-span-2 sm:justify-self-start">
          Save rules
        </Button>
      </form>
    </>
  );
}
