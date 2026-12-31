"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { LAST, momentAt, SCENES, SCREENS, screenOf, type SceneId } from "../../_lib/story";
import { BeltPanel, CartPanel, OfficePanel, ScanPanel, ShelfPanel, type PanelProps } from "./panels";

/**
 * `pictures` are the film for now: one still, or two that follow each other at the scene's first
 * step. `at` is the part to keep in view when the picture is cropped.
 */
const VIEW: Record<SceneId, { pictures: { file: string; alt: string }[]; at: string; title?: string; intro?: string; Panel?: (p: PanelProps) => ReactNode }> = {
  shelf: {
    pictures: [{ file: "shelf", alt: "A shop shelf with three bottles of cooking oil left and a gap beside them." }], at: "28%",
    title: "Know what's on every shelf.", intro: "TECLER is the till and stock system for Kenyan shops and supermarkets.", Panel: ShelfPanel,
  },
  cart: { pictures: [{ file: "cart", alt: "The bottle of oil in a trolley with flour, sugar and soap." }], at: "22%", title: "Every item, every branch, counted as it moves.", Panel: CartPanel },
  belt: { pictures: [{ file: "belt", alt: "The shopping on the checkout belt." }], at: "28%", title: "A till that never stops, online or off.", Panel: BeltPanel },
  scan: { pictures: [{ file: "scan", alt: "The bottle passing the barcode scanner." }], at: "8%", title: "Scan, split the payment, done in seconds.", Panel: ScanPanel },
  slip: {
    pictures: [{ file: "fall", alt: "The bottle falling from the checkout." }, { file: "spill", alt: "The bottle broken on the floor, with the oil spreading." }], at: "22%",
  },
  office: { pictures: [{ file: "office", alt: "A laptop on the desk in the back office." }], at: "18%", title: "Even the accidents add up, so TECLER counts them too.", Panel: OfficePanel },
  close: { pictures: [{ file: "shop", alt: "The whole shop, calm again." }], at: "50%", title: "Open your shop on TECLER." },
};

function Picture({ file, alt, at, first }: { file: string; alt: string; at: string; first: boolean }) {
  return (
    <picture>
      <source media="(max-width: 860px)" srcSet={`/story/${file}-small.webp`} />
      {/* eslint-disable-next-line @next/next/no-img-element -- already sized for both layouts */}
      <img src={`/story/${file}.webp`} alt={alt} width={1600} height={900} style={{ objectPosition: `${at} 50%` }} fetchPriority={first ? "high" : "auto"} decoding="async" />
    </picture>
  );
}

export function Story() {
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState({ scene: 0, step: 0, panel: true });
  // Pictures are fetched one scene ahead, so the first screen only waits for its own.
  const [reached, setReached] = useState(0);
  // "still": the visitor asked for less motion, so every scene is laid out down the page, finished.
  const [mode, setMode] = useState<"start" | "film" | "still">("start");

  useEffect(() => {
    const el = root.current!, view = stage.current!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const scenes = [...view.querySelectorAll<HTMLElement>(".scene")];
    let frame = 0;
    const draw = () => {
      frame = 0;
      if (reduced.matches) return;
      const pos = (scrollY - el.offsetTop) / view.clientHeight;
      const m = momentAt(pos);
      scenes[m.scene]!.style.setProperty("--p", m.p.toFixed(4));
      view.style.setProperty("--done", Math.min(1, Math.max(0, pos / (SCREENS - 1))).toFixed(4));
      setNow((was) => (was.scene === m.scene && was.step === m.step && was.panel === m.panel ? was : { scene: m.scene, step: m.step, panel: m.panel || pos < 0.2 }));
      setReached((r) => Math.max(r, Math.min(LAST, m.scene + 1)));
    };
    const onScroll = () => { frame ||= requestAnimationFrame(draw); };
    const fade = new IntersectionObserver((all) => all.forEach((e) => { if (e.isIntersecting) e.target.classList.add("seen"); }), { rootMargin: "0px 0px -15% 0px" });
    const start = () => {
      setMode(reduced.matches ? "still" : "film");
      if (reduced.matches) { setReached(LAST); scenes.forEach((s) => fade.observe(s)); } else fade.disconnect();
      draw();
    };
    // The second picture waits until the page itself has loaded.
    if (document.readyState === "complete") start();
    else addEventListener("load", start, { once: true });
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    reduced.addEventListener("change", start);
    return () => {
      cancelAnimationFrame(frame);
      fade.disconnect();
      removeEventListener("load", start);
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onScroll);
      reduced.removeEventListener("change", start);
    };
  }, []);

  const skip = () => scrollTo({ top: root.current!.offsetTop + screenOf(LAST) * stage.current!.clientHeight, behavior: "instant" });

  return (
    <section ref={root} className={`story story-${mode}`} style={{ "--screens": SCREENS } as CSSProperties} aria-label="A bottle of oil through a shop that runs on TECLER">
      <div ref={stage} className="story-stage">
        {SCENES.map((s, i) => {
          const v = VIEW[s.id];
          const on = now.scene === i;
          // Before scripts run, the scenes further down are sent finished, for visitors without scripts.
          const step = mode === "still" || (mode === "start" && i > 0) ? s.steps.length : on ? now.step : now.scene > i ? s.steps.length : 0;
          const Heading = i === 0 ? "h1" : "h2";
          return (
            <article key={s.id} className={`scene scene-${s.id}${on ? " on" : ""}${now.scene > i ? " past" : ""}`} inert={mode === "film" && !on}>
              <div className="shot">
                {v.pictures.map((pic, n) => (
                  <div key={pic.file} className={n <= step || mode === "still" ? "frame in" : "frame"}>
                    {i <= reached
                      ? <Picture {...pic} at={v.at} first={i === 0} />
                      : <noscript><Picture {...pic} at={v.at} first={false} /></noscript>}
                  </div>
                ))}
              </div>
              {v.title && (
                <div className={mode !== "film" || now.panel ? "say in" : "say"}>
                  <Heading>{v.title}</Heading>
                  {v.intro && <p className="intro">{v.intro}</p>}
                  {v.Panel && <v.Panel step={step} />}
                  {i === LAST && (
                    <div className="actions">
                      <a className="btn btn-amber" href="/sign-up">Create your shop</a>
                      <a className="btn btn-line" href="/till">Try the till</a>
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}
        {mode === "film" && now.scene < LAST && <button type="button" className="skip" onClick={skip}>Skip<span> to the end</span></button>}
        <div className="story-line" aria-hidden="true" />
      </div>
    </section>
  );
}
