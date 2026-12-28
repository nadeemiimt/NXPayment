"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

const APPS = [
  { label: "PhonePe", android: "com.phonepe.app", ios: "phonepe://pay" },
  { label: "Google Pay", android: "com.google.android.apps.nbu.paisa.user", ios: "gpay://upi/pay" },
  { label: "Paytm", android: "net.one97.paytm", ios: "paytmmp://pay" },
];

/** Shown only on phones, because a computer cannot open these apps. */
export function UpiAppButtons({ upiUri }: { upiUri: string }) {
  const [platform, setPlatform] = useState<"android" | "ios" | null>(null);

  useEffect(() => {
    if (/Android/i.test(navigator.userAgent)) setPlatform("android");
    else if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) setPlatform("ios");
  }, []);

  if (!platform) return null;
  const query = upiUri.slice(upiUri.indexOf("?"));

  return (
    <div className="mt-4 grid grid-cols-3 gap-2">
      {APPS.map((app) => (
        <Button key={app.label} asChild variant="outline" className="min-h-12 bg-white/70 px-2">
          <a
            href={
              platform === "android"
                ? `intent://pay${query}#Intent;scheme=upi;package=${app.android};end`
                : `${app.ios}${query}`
            }
          >
            {app.label}
          </a>
        </Button>
      ))}
    </div>
  );
}
