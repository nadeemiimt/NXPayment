"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const MAX_BYTES = 2 * 1024 * 1024;

async function blobToJpegFile(blob: Blob, name: string): Promise<File> {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read that photo.");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  let quality = 0.86;
  let out: Blob | null = null;
  while (quality >= 0.45) {
    out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (out && out.size <= MAX_BYTES) break;
    quality -= 0.12;
  }
  if (!out) throw new Error("Could not save that photo.");
  if (out.size > MAX_BYTES) throw new Error("That photo is larger than 2 MB. Try again closer, or upload a smaller file.");
  return new File([out], name, { type: "image/jpeg" });
}

export function InventoryPhotoField({
  label,
  uploadLabel,
  accept,
  allowCamera,
  file,
  onFile,
  existingUrl,
  mime,
  alt,
  onRemove,
}: {
  label: string;
  uploadLabel: string;
  accept: string;
  allowCamera: boolean;
  file: File | null;
  onFile: (file: File | null) => void;
  existingUrl: string | null;
  mime?: string | null;
  alt: string;
  onRemove?: () => void;
}) {
  const uploadRef = useRef<HTMLInputElement>(null);
  const captureRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setReady(false);
  }

  useEffect(() => () => stopCamera(), []);

  useEffect(() => {
    if (!cameraOpen) {
      stopCamera();
      return;
    }
    let cancelled = false;
    setCameraError(null);
    setReady(false);
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("This browser cannot open the camera here.");
        }
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: { ideal: "environment" } },
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
        }
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }
        if (!cancelled) setReady(true);
      } catch {
        if (!cancelled) {
          setCameraError("The camera did not open. Use the phone camera, or upload a photo.");
        }
      }
    })();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [cameraOpen]);

  async function useCaptured(next: File | null) {
    if (!next) return;
    try {
      onFile(next.type.startsWith("image/") ? await blobToJpegFile(next, next.name.replace(/\.\w+$/, "") + ".jpg") : next);
    } catch (err) {
      onFile(next);
      setCameraError(err instanceof Error ? err.message : "Could not use that photo.");
    }
  }

  async function snap() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) return;
    await useCaptured(new File([blob], "camera.jpg", { type: "image/jpeg" }));
    setCameraOpen(false);
  }

  function takePhoto() {
    setCameraError(null);
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    if (!window.isSecureContext || coarse || !navigator.mediaDevices?.getUserMedia) {
      captureRef.current?.click();
      return;
    }
    setCameraOpen(true);
  }

  return (
    <div className="block text-sm font-medium sm:col-span-2">
      {label}
      <div className="mt-1.5 flex flex-wrap gap-2">
        {allowCamera && (
          <Button type="button" variant="outline" onClick={takePhoto}>
            Take photo
          </Button>
        )}
        <Button type="button" variant="outline" onClick={() => uploadRef.current?.click()}>
          {uploadLabel}
        </Button>
        <input
          ref={uploadRef}
          className="sr-only"
          type="file"
          accept={accept}
          aria-label={label}
          onChange={(e) => {
            const next = e.target.files?.[0] ?? null;
            e.target.value = "";
            if (!next) return;
            if (next.type.startsWith("image/")) void useCaptured(next);
            else onFile(next);
          }}
        />
        {allowCamera && (
          <input
            ref={captureRef}
            className="sr-only"
            type="file"
            accept="image/*"
            capture="environment"
            aria-label={`${label} from camera`}
            onChange={(e) => {
              const next = e.target.files?.[0] ?? null;
              e.target.value = "";
              void useCaptured(next);
            }}
          />
        )}
      </div>
      {cameraError && !cameraOpen && <p className="mt-2 text-sm font-normal text-[#9B2C2C]">{cameraError}</p>}
      <FilePreview file={file} existingUrl={existingUrl} mime={mime} alt={alt} onRemove={onRemove} />

      <Dialog open={cameraOpen} onOpenChange={setCameraOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Take photo</DialogTitle>
            <DialogDescription>Point the camera at the {label.toLowerCase()}, then capture.</DialogDescription>
          </DialogHeader>
          <video ref={videoRef} className="aspect-video w-full rounded-md bg-black object-cover" playsInline muted autoPlay />
          {cameraError && (
            <div className="mt-3 space-y-2">
              <p className="text-sm text-[#9B2C2C]">{cameraError}</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCameraOpen(false);
                  captureRef.current?.click();
                }}
              >
                Use phone camera
              </Button>
            </div>
          )}
          <div className="mt-4 flex gap-2">
            <Button type="button" disabled={!ready} onClick={() => void snap()}>
              Capture
            </Button>
            <Button type="button" variant="ghost" onClick={() => setCameraOpen(false)}>
              Cancel
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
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
        <a className="text-sm font-normal text-[var(--nx-accent)] underline" href={url} target="_blank" rel="noreferrer">
          Open purchase bill
        </a>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={alt} className="max-h-40 rounded-md border border-[var(--nx-line)] object-contain" />
      )}
      {onRemove && (
        <button type="button" className="text-sm font-normal text-[var(--nx-muted)] underline" onClick={onRemove}>
          Remove
        </button>
      )}
    </div>
  );
}
