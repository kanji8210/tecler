"use client";
import { useEffect, useRef } from "react";

type Pt = [number, number];
interface Box { l: number; r: number; t: number; b: number; cx: number; cy: number }

/** A path of straight runs with rounded corners, like a trace on a board. */
function trace(points: Pt[], r = 18) {
  return points.map(([x, y], i) => {
    const prev = points[i - 1], next = points[i + 1];
    if (!prev) return `M${x} ${y}`;
    if (!next) return `L${x} ${y}`;
    const step = (to: Pt): Pt => {
      const d = Math.hypot(to[0] - x, to[1] - y) || 1;
      const k = Math.min(r, d / 2) / d;
      return [x + (to[0] - x) * k, y + (to[1] - y) * k];
    };
    const a = step(prev), b = step(next);
    return `L${a[0]} ${a[1]}Q${x} ${y} ${b[0]} ${b[1]}`;
  }).join("");
}

/**
 * The amber middle bar of the logo's E, run down the page: scanner beam, then the wire that ties
 * each scene to the next. Scenes mark where it goes with data-line, so it follows any layout.
 */
export function AmberLine() {
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const el = svg.current, page = el?.parentElement;
    if (!el || !page) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const paths = [...el.querySelectorAll("path")];
    let runs: { path: SVGPathElement; len: number; top: number; bottom: number }[] = [];
    let frame = 0;

    const box = (name: string): Box => {
      const b = page.querySelector(`[data-line="${name}"]`)!.getBoundingClientRect(), o = page.getBoundingClientRect();
      return { l: b.left - o.left, r: b.right - o.left, t: b.top - o.top, b: b.bottom - o.top, cx: (b.left + b.right) / 2 - o.left, cy: (b.top + b.bottom) / 2 - o.top };
    };

    const show = () => {
      frame = 0;
      const reach = scrollY + innerHeight * 0.8;
      for (const { path, len, top, bottom } of runs) {
        const part = still.matches ? 1 : Math.min(1, Math.max(0, (reach - top) / Math.max(1, bottom - top)));
        path.style.strokeDashoffset = String(len * (1 - part));
      }
    };

    const layout = () => {
      const w = page.clientWidth, h = page.clientHeight;
      el.setAttribute("viewBox", `0 0 ${w} ${h}`);
      const rule = box("rule"), beam = box("beam"), till = box("till"), pay = box("pay"), shop = box("shop"), owner = box("owner"), end = box("finale");
      const phone = box("phone"), chart = box("chart"), order = box("order"), desk = box("desk");
      const both = (a: Box, b: Box): Box => ({ ...a, l: Math.min(a.l, b.l), r: Math.max(a.r, b.r), b: b.b });
      // From the foot of one thing to the top of the next, never across the words in between.
      const down = (from: Box, x: number, y: number, words: Box): Pt[] => {
        const above = (from.b + words.t) / 2, below = (words.b + y) / 2;
        if (from.cx > words.r && x > words.r) return [[from.cx, from.b], [from.cx, (from.b + y) / 2], [x, (from.b + y) / 2], [x, y]];
        if (from.cx > words.r) return [[from.cx, from.b], [from.cx, below], [x, below], [x, y]];
        const side = words.l - Math.min(words.l * 0.55, 36);
        return [[from.cx, from.b], [from.cx, above], [side, above], [side, below], [x, below], [x, y]];
      };
      // Where the copy sits beside the goods the line steps across the gap; stacked, it goes round the edge.
      const beside = beam.l > rule.r;
      const edge = Math.min(rule.l / 2, 14);
      const start: Pt[] = beside
        ? [[0, rule.cy], [(rule.r + beam.l) / 2, rule.cy], [(rule.r + beam.l) / 2, beam.cy], [till.l, beam.cy]]
        : till.l > beam.r - 4
          ? [[0, rule.cy], [w - edge, rule.cy], [w - edge, till.t - 26], [edge, till.t - 26], [edge, beam.cy], [till.l, beam.cy]]
          : [[0, rule.cy], [w - edge, rule.cy], [w - edge, beam.cy], [edge, beam.cy], [edge, till.cy], [till.l, till.cy]];
      const routes = [
        start,
        down(till, pay.cx, pay.t, box("pay-words")),
        // On a phone the customer's handset sits under the panel, so the line leaves from there.
        down(phone.t >= pay.b ? phone : pay, shop.cx, shop.t, box("offline-words")),
        // Here the line becomes the stock level on the chart, and leaves again from the order.
        down(owner, chart.l, chart.t, both(box("note"), box("order-words"))),
        down(order, desk.cx, desk.t, box("roles-words")),
        down(desk, w / 2, end.t, box("ready")),
      ];
      runs = routes.map((pts, i) => {
        const path = paths[i]!;
        path.setAttribute("d", trace(pts));
        const len = path.getTotalLength();
        path.style.strokeDasharray = String(len);
        const ys = pts.map((p) => p[1]);
        return { path, len, top: Math.min(...ys), bottom: Math.max(...ys) };
      });
      show();
    };

    const onScroll = () => { frame ||= requestAnimationFrame(show); };
    const ro = new ResizeObserver(layout);
    ro.observe(page);
    // The first draw starts from nothing, so the line is seen arriving.
    layout();
    addEventListener("scroll", onScroll, { passive: true });
    still.addEventListener("change", show);
    document.fonts?.ready.then(layout);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
      removeEventListener("scroll", onScroll);
      still.removeEventListener("change", show);
    };
  }, []);

  return (
    <svg ref={svg} className="amber-line" aria-hidden="true">
      <path /><path /><path /><path /><path /><path />
    </svg>
  );
}
