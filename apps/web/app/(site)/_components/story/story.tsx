"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { clipAt, LAST, momentAt, RECORD, recordAt, SCENES, SCREENS, screenOf, type SceneId } from "../../_lib/story";
import { scrub } from "../../_lib/scrub";
import { BeltPanel, CartPanel, OfficePanel, ScanPanel, ShelfPanel, type PanelProps } from "./panels";

interface View {
  /** One picture, or several that follow each other at the scene's steps. */
  pictures: { file: string; alt: string }[];
  /** Cut-out planes over the picture. They move at their own depth as the visitor scrolls. */
  planes?: { file: string; name: string }[];
  /** A clip that follows the scroll once it has loaded: public/story/<clip>.mp4 and .webm, and -small of both. Any scene can have one. */
  clip?: string;
  /** The part to keep in view when the picture is cropped, as CSS object-position. */
  at: string;
  /** The words go on the right unless this is set, which also mirrors the picture. */
  left?: boolean;
  title?: string;
  intro?: string;
  Panel?: (p: PanelProps) => ReactNode;
}

const VIEW: Record<SceneId, View> = {
  shelf: {
    pictures: [{ file: "shelf", alt: "A shop shelf with three bottles of cooking oil left and a gap beside them." }],
    planes: [{ file: "shelf-bottles", name: "bottles" }, { file: "shelf-trolley", name: "trolley" }],
    at: "28%", title: "Know what's on every shelf.", intro: "TECLER is the till and stock system for Kenyan shops and supermarkets.", Panel: ShelfPanel,
  },
  cart: { pictures: [{ file: "cart", alt: "The bottle of oil in a trolley with flour, sugar and soap." }], at: "22%", left: true, title: "Every item, every branch, counted as it moves.", Panel: CartPanel },
  belt: { pictures: [{ file: "belt", alt: "The shopping on the checkout belt." }], at: "28%", title: "A till that never stops, online or off.", Panel: BeltPanel },
  scan: { pictures: [{ file: "scan", alt: "The bottle passing the barcode scanner." }], at: "8%", left: true, title: "Scan, split the payment, done in seconds.", Panel: ScanPanel },
  slip: {
    pictures: [
      { file: "stand", alt: "The bottle standing at the edge of the checkout." },
      { file: "fall", alt: "The bottle falling." },
      { file: "spill", alt: "The bottle broken on the floor, with the oil spreading." },
    ],
    clip: "break", at: "22%",
  },
  office: { pictures: [{ file: "office", alt: "A laptop on the desk in the back office." }], at: "18%", title: "Even the accidents add up, so TECLER counts them too.", Panel: OfficePanel },
  close: { pictures: [{ file: "shop", alt: "The whole shop, calm again." }], at: "50%", title: "Open your shop on TECLER." },
};

const PHONE = "(max-width: 860px)";

function Picture({ file, alt, at, first }: { file: string; alt: string; at: string; first: boolean }) {
  return (
    <picture>
      <source media={PHONE} srcSet={`/story/${file}-small.webp`} />
      {/* eslint-disable-next-line @next/next/no-img-element -- already sized for both layouts */}
      <img src={`/story/${file}.webp`} alt={alt} width={1600} height={900} style={{ objectPosition: `${at} 50%` }} fetchPriority={first ? "high" : "auto"} decoding="async" />
    </picture>
  );
}

function Clip({ name, at, onMove }: { name: string; at: string; onMove: (move: ((p: number) => void) | null) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const el = video.current!;
    const type = el.canPlayType('video/mp4; codecs="avc1.640028"') ? "mp4" : "webm";
    const clip = scrub(el, `/story/${name}${matchMedia(PHONE).matches ? "-small" : ""}.${type}`, () => setReady(true));
    onMove(clip.to);
    return () => { onMove(null); clip.stop(); };
  }, [name, onMove]);
  return <video ref={video} className={ready ? "clip in" : "clip"} style={{ objectPosition: `${at} 50%` }} muted playsInline preload="none" tabIndex={-1} aria-hidden="true" />;
}

export function Story() {
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const moveClip = useRef<Partial<Record<SceneId, ((p: number) => void) | null>>>({});
  const [now, setNow] = useState({ scene: 0, step: 0, panel: true, record: 0 });
  // Pictures and clips are fetched one scene ahead, so the first screen only waits for its own.
  const [reached, setReached] = useState(0);
  // "still": the visitor asked for less motion, so every scene is laid out down the page, finished.
  const [mode, setMode] = useState<"start" | "film" | "still">("start");
  const [clips, setClips] = useState(false);
  // One stable function for each scene, so a clip isn't loaded again on every render.
  const [setMover] = useState(() => Object.fromEntries(SCENES.map((s) => [s.id, (move: ((p: number) => void) | null) => {
    moveClip.current[s.id] = move;
    const at = SCENES.findIndex((x) => x.id === s.id);
    const m = root.current && stage.current ? momentAt((scrollY - root.current.offsetTop) / stage.current.clientHeight) : null;
    if (m) move?.(m.scene < at ? 0 : m.scene > at ? 1 : clipAt(m.p));
  }])) as Record<SceneId, (move: ((p: number) => void) | null) => void>);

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
      SCENES.forEach((s, i) => moveClip.current[s.id]?.(i > m.scene ? 0 : i < m.scene ? 1 : clipAt(m.p)));
      const panel = m.panel || pos < 0.25;
      setNow((was) => (was.scene === m.scene && was.step === m.step && was.panel === panel && was.record === m.record ? was : { scene: m.scene, step: m.step, panel, record: m.record }));
      setReached((r) => Math.max(r, Math.min(LAST, m.scene + 1)));
    };
    const onScroll = () => { frame ||= requestAnimationFrame(draw); };
    const fade = new IntersectionObserver((all) => all.forEach((e) => { if (e.isIntersecting) e.target.classList.add("seen"); }), { rootMargin: "0px 0px -15% 0px" });
    const start = () => {
      setMode(reduced.matches ? "still" : "film");
      const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
      setClips(!reduced.matches && !saving);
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
            <article key={s.id} className={`scene scene-${s.id}${on ? " on" : ""}${v.left ? " scene-left" : ""}`} inert={mode === "film" && !on}>
              <div className="shot">
                {v.pictures.map((pic, n) => (
                  <div key={pic.file} className={n <= step ? "frame in" : "frame"}>
                    {i <= reached
                      ? <Picture {...pic} at={v.at} first={i === 0} />
                      : <noscript><Picture {...pic} at={v.at} first={false} /></noscript>}
                  </div>
                ))}
                {v.planes?.map((plane) => <div key={plane.file} className={`plane plane-${plane.name}`}><Picture file={plane.file} alt="" at={v.at} first={i === 0} /></div>)}
                {/* The clip comes two scenes ahead: it is the one big file, and it must be there before its scene. */}
                {v.clip && clips && i <= reached + 1 && <Clip name={v.clip} at={v.at} onMove={setMover[s.id]} />}
              </div>
              {v.title && (
                <div className={mode !== "film" || now.panel ? "say in" : "say"}>
                  <Heading>{v.title}</Heading>
                  {v.intro && <p className="intro">{v.intro}</p>}
                  {v.Panel && <v.Panel step={step} />}
                  {i === LAST && (
                    <>
                      <p className="intro">Three on the shelf. One sold, one broken, one left. All of it counted.</p>
                      <div className="actions">
                        <a className="btn btn-amber" href="/sign-up">Create your shop</a>
                        <a className="btn btn-line" href="/till">Try the till</a>
                      </div>
                    </>
                  )}
                </div>
              )}
            </article>
          );
        })}
        {mode === "film" && now.scene < LAST && <button type="button" className={now.record ? "skip" : "skip skip-early"} onClick={skip}>Skip<span> to the end</span></button>}
        {/* The panels say the same things, so this is for the eye only. */}
        <div className="record" aria-hidden="true">
          <i />
          {RECORD.map((r, n) => (
            <span key={r.text} className={n < now.record ? `in${n === now.record - 1 ? " last" : ""}` : undefined} style={{ left: `${recordAt(r) * 100}%` }}>{r.text}</span>
          ))}
        </div>
      </div>
    </section>
  );
}
