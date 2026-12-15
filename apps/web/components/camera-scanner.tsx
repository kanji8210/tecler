"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, X } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The browser's own barcode reader (Chrome and Edge on Android, ChromeOS and Mac). */
interface Detector { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> }
type DetectorCtor = (new (opts?: { formats?: string[] }) => Detector) & { getSupportedFormats?: () => Promise<string[]> };

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"];

function detectorCtor(): DetectorCtor | null {
  return typeof window !== "undefined" && "BarcodeDetector" in window ? ((window as unknown as { BarcodeDetector: DetectorCtor }).BarcodeDetector) : null;
}

/** True when this browser can read barcodes with the camera. */
export function cameraScanSupported() {
  return Boolean(detectorCtor()) && typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
}

/**
 * Reads a barcode with the device's back camera and hands it over. The same code read twice
 * in a row within 1.5 seconds counts once, so holding a can in front of the camera adds one.
 * `continuous` keeps the camera open for the next item (the till); otherwise it closes after one read.
 */
export function CameraScanner({ onCode, onClose, continuous = false }: { onCode: (code: string) => void; onClose: () => void; continuous?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const [last, setLast] = useState("");
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;

  useEffect(() => {
    const Ctor = detectorCtor();
    if (!Ctor) {
      setError("This browser can't read barcodes with the camera. Use Chrome on Android, or a USB or Bluetooth scanner.");
      return;
    }
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer = 0;
    let prev = { code: "", at: 0 };

    (async () => {
      try {
        const supported = (await Ctor.getSupportedFormats?.()) ?? FORMATS;
        const detector = new Ctor({ formats: FORMATS.filter((f) => supported.includes(f)) });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
        if (stopped || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const tick = async () => {
          if (stopped || !video.current) return;
          try {
            const found = await detector.detect(video.current);
            const code = found[0]?.rawValue?.trim();
            const now = Date.now();
            if (code && !(code === prev.code && now - prev.at < 1500)) {
              prev = { code, at: now };
              setLast(code);
              navigator.vibrate?.(60);
              onCodeRef.current(code);
              if (!continuous) return;
            } else if (code) {
              prev.at = now;
            }
          } catch {
            // A frame that can't be read is normal; keep going.
          }
          timer = window.setTimeout(tick, 150);
        };
        tick();
      } catch (e) {
        const name = e instanceof Error ? e.name : "";
        setError(name === "NotAllowedError" ? "Camera access was refused. Allow the camera for this site in the browser's settings." : name === "NotFoundError" ? "This device has no camera." : "Could not start the camera.");
      }
    })();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [continuous]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Scan with camera" className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4">
      <div className="flex w-full max-w-md flex-col gap-3 rounded-2xl bg-white p-4">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2 font-display text-lg font-bold"><Camera size={18} aria-hidden="true" />Scan with camera</p>
          <Button size="sm" variant="outline" onClick={onClose} aria-label="Close camera"><X size={16} /></Button>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-red-700">{error}</p>
        ) : (
          <div className="relative overflow-hidden rounded-xl bg-black">
            <video ref={video} muted playsInline className="aspect-[4/3] w-full object-cover" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-red-500/80" />
          </div>
        )}
        <p role="status" className="text-sm text-muted">{last ? `Read ${last}` : "Hold the barcode inside the frame, about a hand's length away."}</p>
        {continuous && <Button onClick={onClose}>Done</Button>}
      </div>
    </div>
  );
}
