/**
 * Demand forecasting for one product in one branch, from a daily sales series.
 *
 * Statistical models only, following the M5 findings: for single products in a single
 * store, exponential smoothing and the intermittent-demand family (Croston, SBA, TSB,
 * ADIDA) are about as accurate as machine learning and far cheaper. Each product gets
 * the candidate with the lowest error on its last 28 days (a holdout backtest), refitted
 * on the full history. The same model names as Nixtla statsforecast are used so a Python
 * worker can take over later without changing what the screens show.
 */

export type DemandClass = "smooth" | "erratic" | "intermittent" | "lumpy";
export type ModelName = "SeasonalNaive" | "WindowAverage" | "SES" | "HoltWinters" | "CrostonSBA" | "TSB" | "ADIDA";

export interface Forecast {
  model: ModelName;
  demandClass: DemandClass;
  /** Expected units per day for the next `horizon` days. */
  daily: number[];
  /** Mean absolute error per day on the holdout. */
  mae: number;
  /** Root mean squared error per day on the holdout, used for ranges and safety stock. */
  rmse: number;
  /** MAE of the best model divided by MAE of a 28-day average; below 1 beats the baseline. */
  relativeMae: number;
  historyDays: number;
  /** "low" when there is under 8 weeks of history. */
  confidence: "low" | "ok";
}

export const MIN_HISTORY_DAYS = 28;
const HOLDOUT = 28;
const SEASON = 7;

type Model = (y: number[], h: number) => number[];

const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const grid = (from: number, to: number, step: number) => {
  const out: number[] = [];
  for (let v = from; v <= to + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
  return out;
};
const repeat = (v: number, h: number) => Array.from({ length: h }, () => Math.max(0, v));

/** Same weekday last week. */
export const seasonalNaive: Model = (y, h) => {
  if (y.length < SEASON) return repeat(mean(y), h);
  const last = y.slice(-SEASON);
  return Array.from({ length: h }, (_, i) => last[i % SEASON]!);
};

/** Average of the last 28 days. The baseline every other model has to beat. */
export const windowAverage: Model = (y, h) => repeat(mean(y.slice(-28)), h);

function sesLevel(y: number[], alpha: number): { level: number; sse: number } {
  let level = y[0] ?? 0;
  let sse = 0;
  for (let t = 1; t < y.length; t++) {
    const e = y[t]! - level;
    sse += e * e;
    level += alpha * e;
  }
  return { level, sse };
}

/** Simple exponential smoothing with the smoothing weight chosen by in-sample error. */
export const ses: Model = (y, h) => {
  let best = { level: mean(y), sse: Infinity };
  for (const a of grid(0.05, 0.6, 0.05)) {
    const r = sesLevel(y, a);
    if (r.sse < best.sse) best = r;
  }
  return repeat(best.level, h);
};

/** Additive Holt-Winters with a weekly cycle and no trend: ETS(A,N,A). */
export const holtWinters: Model = (y, h) => {
  if (y.length < SEASON * 3) return ses(y, h);
  const init = (s: number[]) => {
    const firstWeeks = y.slice(0, SEASON * 2);
    const lvl = mean(firstWeeks);
    for (let i = 0; i < SEASON; i++) s[i] = mean([firstWeeks[i]!, firstWeeks[i + SEASON]!]) - lvl;
    return lvl;
  };
  let best: { sse: number; level: number; season: number[]; n: number } = { sse: Infinity, level: 0, season: [], n: 0 };
  for (const alpha of grid(0.05, 0.5, 0.15)) {
    for (const gamma of grid(0.05, 0.35, 0.15)) {
      const season = new Array<number>(SEASON).fill(0);
      let level = init(season);
      let sse = 0;
      for (let t = 0; t < y.length; t++) {
        const s = season[t % SEASON]!;
        const e = y[t]! - (level + s);
        sse += e * e;
        const newLevel = level + alpha * e;
        season[t % SEASON] = s + gamma * (y[t]! - newLevel - s);
        level = newLevel;
      }
      if (sse < best.sse) best = { sse, level, season: [...season], n: y.length };
    }
  }
  return Array.from({ length: h }, (_, i) => Math.max(0, best.level + best.season[(best.n + i) % SEASON]!));
};

/** Croston with the Syntetos-Boylan bias correction: size ÷ interval, scaled by 1 − α/2. */
export const crostonSBA: Model = (y, h) => {
  const alpha = 0.1;
  let z: number | undefined;
  let p: number | undefined;
  let gap = 1;
  for (const v of y) {
    if (v > 0) {
      z = z === undefined ? v : z + alpha * (v - z);
      p = p === undefined ? gap : p + alpha * (gap - p);
      gap = 1;
    } else gap++;
  }
  if (z === undefined || p === undefined) return repeat(0, h);
  return repeat((1 - alpha / 2) * (z / p), h);
};

/** Teunter-Syntetos-Babai: smooths the chance of a sale each day, so dying items fade out. */
export const tsb: Model = (y, h) => {
  const alpha = 0.1;
  const beta = 0.1;
  const first = y.findIndex((v) => v > 0);
  if (first < 0) return repeat(0, h);
  let prob = 1;
  let z = y[first]!;
  for (let t = first + 1; t < y.length; t++) {
    const v = y[t]!;
    prob += beta * ((v > 0 ? 1 : 0) - prob);
    if (v > 0) z += alpha * (v - z);
  }
  return repeat(prob * z, h);
};

/** ADIDA: add the series up into buckets the size of the average gap, smooth, then spread back. */
export const adida: Model = (y, h) => {
  const sales = y.filter((v) => v > 0).length;
  if (!sales) return repeat(0, h);
  const bucket = Math.max(1, Math.round(y.length / sales));
  const start = y.length % bucket;
  const agg: number[] = [];
  for (let i = start; i < y.length; i += bucket) agg.push(y.slice(i, i + bucket).reduce((s, v) => s + v, 0));
  return repeat(ses(agg, 1)[0]! / bucket, h);
};

export const MODELS: Record<ModelName, Model> = {
  SeasonalNaive: seasonalNaive,
  WindowAverage: windowAverage,
  SES: ses,
  HoltWinters: holtWinters,
  CrostonSBA: crostonSBA,
  TSB: tsb,
  ADIDA: adida,
};

/**
 * Syntetos-Boylan demand classes, from the average gap between sales (ADI) and the
 * squared coefficient of variation of the sale sizes (CV²).
 */
export function classifyDemand(y: number[]): DemandClass {
  const sizes = y.filter((v) => v > 0);
  if (sizes.length < 2) return "lumpy";
  const adi = y.length / sizes.length;
  const m = mean(sizes);
  const cv2 = mean(sizes.map((v) => (v - m) ** 2)) / (m * m);
  if (adi < 1.32) return cv2 < 0.49 ? "smooth" : "erratic";
  return cv2 < 0.49 ? "intermittent" : "lumpy";
}

export function candidatesFor(c: DemandClass): ModelName[] {
  return c === "smooth" || c === "erratic"
    ? ["WindowAverage", "SeasonalNaive", "SES", "HoltWinters"]
    : ["WindowAverage", "CrostonSBA", "TSB", "ADIDA"];
}

function errors(actual: number[], predicted: number[]) {
  let abs = 0;
  let sq = 0;
  actual.forEach((a, i) => {
    const e = a - (predicted[i] ?? 0);
    abs += Math.abs(e);
    sq += e * e;
  });
  return { mae: abs / actual.length, rmse: Math.sqrt(sq / actual.length) };
}

/** Drop the leading days before the first sale, when the product wasn't stocked yet. */
export function trimLeadingZeros(y: number[]): number[] {
  const first = y.findIndex((v) => v > 0);
  return first < 0 ? [] : y.slice(first);
}

/**
 * Pick and fit the best model for one series of daily units (oldest first, every day
 * present, zeros included). Returns null with under 28 days since the first sale.
 */
export function forecastDemand(series: number[], horizon = 14): Forecast | null {
  const y = trimLeadingZeros(series.map((v) => Math.max(0, v)));
  if (y.length < MIN_HISTORY_DAYS) return null;
  const demandClass = classifyDemand(y);
  const holdout = Math.min(HOLDOUT, Math.floor(y.length / 3));
  const train = y.slice(0, -holdout);
  const test = y.slice(-holdout);

  const scored = candidatesFor(demandClass).map((name) => ({ name, ...errors(test, MODELS[name](train, holdout)) }));
  const baseline = scored.find((s) => s.name === "WindowAverage")!;
  // Ties go to the earlier, simpler candidate.
  const best = scored.reduce((a, b) => (b.mae < a.mae - 1e-9 ? b : a));

  return {
    model: best.name,
    demandClass,
    daily: MODELS[best.name](y, horizon).map((v) => Math.round(v * 1000) / 1000),
    mae: best.mae,
    rmse: best.rmse,
    relativeMae: baseline.mae > 0 ? best.mae / baseline.mae : best.mae > 0 ? Infinity : 1,
    historyDays: y.length,
    confidence: y.length >= 56 ? "ok" : "low",
  };
}

/** An 80% range for total demand over `days`, assuming independent daily errors. */
export function demandRange(f: Pick<Forecast, "daily" | "rmse">, days: number): { low: number; mid: number; high: number } {
  const mid = f.daily.slice(0, days).reduce((s, v) => s + v, 0);
  const spread = 1.2816 * f.rmse * Math.sqrt(days);
  return { low: Math.max(0, mid - spread), mid, high: mid + spread };
}
