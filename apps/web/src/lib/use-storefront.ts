"use client";

import { useEffect, useState } from "react";
import { api, type CheckoutConfig } from "@/lib/api";

export function useStorefront() {
  const [storefront, setStorefront] = useState<CheckoutConfig | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api
      .checkoutConfig()
      .then(setStorefront)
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
