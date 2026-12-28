"use client";

import { useEffect, useRef, useState } from "react";
import { SiteHeader } from "@/components/site-header";
import { NxAtmosphere } from "@/components/nx-atmosphere";
import { api } from "@/lib/api";

/** Opened from the QR on the Devices page. The one-time code sits after `#`, so it never reaches server logs. */
export default function ConnectPage() {
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const code = window.location.hash.slice(1);
    window.history.replaceState(null, "", "/connect");
    if (!code) {
      setError("Open this page by scanning the QR on the Devices page.");
      return;
    }
    api
      .claimPairCode(code)
      .then(() => window.location.replace("/merchant"))
      .catch((e) => setError(e.message));
  }, []);

  return (
    <main className="relative min-h-screen">
      <NxAtmosphere />
      <div className="relative z-10">
        <SiteHeader tone="minimal" />
        <div className="mx-auto max-w-md px-4 pt-6 sm:px-5">
          <h1 className="font-display text-3xl font-semibold">
            {error ? "Not connected" : "Connecting this phone…"}
          </h1>
          {error && <p className="mt-3 text-[#9B2C2C]">{error}</p>}
        </div>
      </div>
    </main>
  );
}
