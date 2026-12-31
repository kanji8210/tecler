/**
 * Moves a clip with the scroll instead of playing it.
 *
 * Adapted from the clip handling in Scroll Craft (https://github.com/nateherkai/scroll-craft).
 * MIT License, Copyright (c) 2026 Nate Herk.
 *
 * - The clip glides towards its target, because wheel and touch events come at an uneven pace.
 * - A new seek waits for the last one, or a fast flick would freeze the picture.
 * - iPhones paint nothing until a muted clip has played once, so it is played and paused, and
 *   tried again on touch for phones in Low Power Mode.
 */
export function scrub(video: HTMLVideoElement, src: string, onReady: () => void) {
  let target = 0, at = 0, frame = 0, seekingSince = 0, primed = false, ready = false, url = "", stopped = false;
  const GESTURES = ["touchstart", "touchend", "pointerdown", "scroll"] as const;

  const tick = (t: number) => {
    frame = 0;
    if (!video.duration) return;
    const goal = target * (video.duration - 0.04);
    at += (goal - at) * 0.18;
    if (Math.abs(goal - at) < 0.004) at = goal;
    if (!video.seeking || t - seekingSince > 700) {
      if (Math.abs(video.currentTime - at) > 0.01) { video.currentTime = at; seekingSince = t; }
    }
    if (at !== goal || Math.abs(video.currentTime - goal) > 0.02) frame = requestAnimationFrame(tick);
  };
  const wake = () => { frame ||= requestAnimationFrame(tick); };
  const show = () => { if (!ready && !stopped) { ready = true; onReady(); } };
  const unlisten = () => GESTURES.forEach((g) => removeEventListener(g, prime));
  function prime() {
    if (primed || !video.src) return;
    video.play().then(() => { video.pause(); primed = true; unlisten(); at = -1; wake(); }, () => {});
  }

  video.addEventListener("loadeddata", () => { prime(); at = target * video.duration; wake(); }, { once: true });
  video.addEventListener("seeked", show);
  GESTURES.forEach((g) => addEventListener(g, prime, { passive: true }));
  // The whole file first, so every seek is instant and needs nothing more from the network.
  fetch(src).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then((blob) => {
    if (stopped) return;
    video.src = url = URL.createObjectURL(blob);
    video.load();
  }).catch(() => { /* The still pictures stay up. */ });

  return {
    /** Where the clip should be, from 0 to 1. */
    to(p: number) { target = p; wake(); },
    stop() {
      stopped = true;
      cancelAnimationFrame(frame);
      unlisten();
      if (url) URL.revokeObjectURL(url);
    },
  };
}
