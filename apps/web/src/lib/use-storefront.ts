"use client";

import { useEffect, useState } from "react";
import { api, type Storefront } from "@/lib/api";

export function useStorefront() {
  const [storefront, setStorefront] = useState<Storefront | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api
      .getStorefront()
      .then((r) => setStorefront(r.storefront))
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);

  return {
    storefront,
    /** Wait for this before showing a brand, so a hidden NXPayment logo never flashes up. */
    loaded,
    /** Set when the merchant wants only their own name at checkout. */
    ownBrand: storefront?.hideNxChrome ? storefront : null,
  };
}
