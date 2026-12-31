/**
 * The home page story: one bottle of cooking oil from the shelf to the spill. Each scene has its
 * own stretch of scrolling. The picture arrives, then the panel, then the panel works through its
 * steps while the picture holds still. Everything follows from the scroll position, so scrolling
 * back plays it backwards.
 */
export const SCENES = [
  { id: "shelf", screens: 1.8, panelAt: 0.12, steps: [0.35] },
  { id: "cart", screens: 2.4, panelAt: 0.14, steps: [0.28, 0.4, 0.52, 0.66] },
  { id: "belt", screens: 2, panelAt: 0.14, steps: [0.26, 0.38, 0.5] },
  { id: "scan", screens: 2.6, panelAt: 0.12, steps: [0.24, 0.42, 0.56, 0.7] },
  { id: "slip", screens: 1.8, panelAt: 1, steps: [0.42] },
  { id: "office", screens: 2.6, panelAt: 0.12, steps: [0.26, 0.42, 0.56] },
  { id: "close", screens: 1.4, panelAt: 0.2, steps: [] },
] as const satisfies readonly { id: string; screens: number; panelAt: number; steps: readonly number[] }[];

export type SceneId = (typeof SCENES)[number]["id"];
export const LAST = SCENES.length - 1;
/** Height of the whole story in screens. The last screen is the closing frame, held at the bottom. */
export const SCREENS = SCENES.reduce((n, s) => n + s.screens, 0) + 1;

export interface Moment { scene: number; p: number; step: number; panel: boolean }

/** What shows after scrolling `pos` screens into the story. */
export function momentAt(pos: number): Moment {
  let left = Math.max(0, pos);
  let scene = 0;
  while (scene < LAST && left >= SCENES[scene]!.screens) left -= SCENES[scene++]!.screens;
  const s = SCENES[scene]!;
  const p = Math.min(1, left / s.screens);
  // The closing frame keeps its buttons. Every other panel leaves just before the next picture comes.
  return { scene, p, step: s.steps.filter((x) => p >= x).length, panel: p >= s.panelAt && (scene === LAST || p < 0.94) };
}

/** Where to scroll, in screens, to see a scene with its panel finished. */
export function screenOf(scene: number) {
  const s = SCENES[scene]!;
  const before = SCENES.slice(0, scene).reduce((n, x) => n + x.screens, 0);
  return before + s.screens * Math.min(0.9, Math.max(s.panelAt, s.steps.at(-1) ?? 0) + 0.08);
}

export interface Item { id: string; name: string; price: number; shelf: number }
export const ITEMS: readonly Item[] = [
  { id: "flour", name: "Maize flour 2kg", price: 230, shelf: 18 },
  { id: "sugar", name: "Sugar 2kg", price: 349, shelf: 24 },
  { id: "soap", name: "Bar soap", price: 120, shelf: 40 },
  { id: "oil", name: "Cooking oil 1L", price: 380, shelf: 3 },
];
export const OIL = ITEMS[3]!;
export const REORDER_LEVEL = 10;
export const totalOf = (items: readonly Item[]) => items.reduce((n, i) => n + i.price, 0);
export const CASH = 500;
export const MPESA = totalOf(ITEMS) - CASH;
export const kes = (n: number) => `KES ${n.toLocaleString("en-KE")}`;
