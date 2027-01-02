"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/input";

/** The server takes up to 700,000 characters a picture. Leave room for the signature and the rest of the form. */
const MAX_CHARS = 550_000;

/** Shrinks a phone photo until it is quick to send on mobile data but still readable. */
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    for (const [side, quality] of [[1400, 0.75], [1200, 0.65], [1000, 0.55], [800, 0.45]] as const) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/jpeg", quality);
      if (url.length <= MAX_CHARS) return url;
    }
  } finally {
    bitmap.close();
  }
  throw new Error("still too big");
}

export function PhotoField() {
  const [photo, setPhoto] = useState("");
  const [state, setState] = useState<"" | "busy" | "failed">("");
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="photoFile">Photo of the signed paper</Label>
      <input
        id="photoFile" type="file" accept="image/*" capture="environment" className="min-h-11 text-sm"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          setPhoto("");
          if (!file) return setState("");
          setState("busy");
          try { setPhoto(await shrink(file)); setState(""); } catch { setState("failed"); }
        }}
      />
      <input type="hidden" name="photo" value={photo} />
      {state === "busy" && <p role="status" className="text-sm text-muted">Preparing the photo…</p>}
      {state === "failed" && <p role="alert" className="text-sm text-red-700">That photo can&apos;t be used. Take it again with the camera, or choose a JPEG.</p>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {photo && <img src={photo} alt="Photo to be saved" className="max-h-40 self-start rounded border border-line" />}
    </div>
  );
}

/** A box to sign in with a finger, pen or mouse. */
export function SignatureField() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<[number, number] | null>(null);
  const [value, setValue] = useState("");

  const blank = () => {
    const c = canvas.current!;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 3;
    ctx.lineCap = ctx.lineJoin = "round";
  };
  useEffect(blank, []);

  const at = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const c = e.currentTarget;
    const r = c.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height];
  };
  const draw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!last.current) return;
    const ctx = e.currentTarget.getContext("2d")!;
    const p = at(e);
    ctx.beginPath();
    ctx.moveTo(...last.current);
    ctx.lineTo(...p);
    ctx.stroke();
    last.current = p;
  };
  const stop = () => {
    if (!last.current) return;
    last.current = null;
    setValue(canvas.current!.toDataURL("image/png"));
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span id="sign-label" className="text-sm font-medium">Customer signs here</span>
      <canvas
        ref={canvas} width={600} height={200} role="img" aria-labelledby="sign-label"
        className="aspect-[3/1] w-full max-w-md touch-none rounded-lg border border-line bg-white"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); last.current = at(e); draw(e); }}
        onPointerMove={draw} onPointerUp={stop} onPointerCancel={stop}
      />
      <input type="hidden" name="signature" value={value} />
      {value && <Button type="button" size="sm" variant="ghost" className="self-start" onClick={() => { blank(); setValue(""); }}>Clear signature</Button>}
    </div>
  );
}
