"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Detector = {
  detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
};

function barcodeDetector(): Detector | null {
  const Ctor = (window as unknown as { BarcodeDetector?: new (opts?: { formats?: string[] }) => Detector })
    .BarcodeDetector;
  if (!Ctor) return null;
  try {
    return new Ctor({
      formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code", "itf"],
    });
  } catch {
    return new Ctor();
  }
}

export function CameraScan({
  open,
  onOpenChange,
  onCode,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCode: (code: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState("Point the camera at the barcode.");

  useEffect(() => {
    if (!open) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer = 0;
    let zxingStop: (() => void) | undefined;

    const finish = (code: string) => {
      const value = code.trim();
      if (!value || stopped) return;
      stopped = true;
      onCode(value);
      onOpenChange(false);
    };

    (async () => {
      setError(null);
      setHint("Point the camera at the barcode.");
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("This browser cannot open the camera. Type the barcode or use a USB scanner.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
      } catch {
        setError("The camera did not open. Allow camera access, or type the barcode.");
        return;
      }
      if (stopped) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play().catch(() => undefined);

      const detector = barcodeDetector();
      if (detector) {
        const tick = async () => {
          if (stopped || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const value = codes.find((c) => c.rawValue)?.rawValue;
            if (value) {
              finish(value);
              return;
            }
          } catch {
            /* keep looking */
          }
          timer = window.setTimeout(() => void tick(), 180);
        };
        void tick();
        return;
      }

      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromVideoElement(video, (result) => {
          if (result) finish(result.getText());
        });
        zxingStop = () => controls.stop();
        setHint("Hold the barcode steady in the frame.");
      } catch {
        setError("This browser cannot read barcodes from the camera. Type the code or use a USB scanner.");
      }
    })();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      zxingStop?.();
      stream?.getTracks().forEach((t) => t.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [open, onCode, onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Scan a barcode</DialogTitle>
        </DialogHeader>
        {error ? (
          <p className="text-sm text-[#9B2C2C]">{error}</p>
        ) : (
          <>
            <video
              ref={videoRef}
              className="aspect-[4/3] w-full rounded-lg bg-black object-cover"
              playsInline
              muted
            />
            <p className="mt-3 text-sm text-[var(--nx-muted)]">{hint}</p>
          </>
        )}
        <Button className="mt-4" type="button" variant="outline" onClick={() => onOpenChange(false)}>
          Close
        </Button>
      </DialogContent>
    </Dialog>
  );
}
