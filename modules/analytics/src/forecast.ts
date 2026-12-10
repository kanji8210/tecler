/**
 * Demand forecasting for one product's daily unit sales.
 *
 * Simple statistical models, as the research recommends for shop-level series
 * (M5 competition: little gain from machine learning at the single product-in-a-store level):
 * - seasonal_mean: average of the same weekday over the last 4 weeks. The baseline every model must beat.
 * - ets: exponential smoothing with a weekly pattern (ETS A,N,A), for steady sellers.
 * - croston (SBA) and tsb: for items that sell on some days and not others.
 *
 * Each candidate is backtested on the last 4 weeks; the one with the lowest mean absolute
 * error wins and is refitted on the whole history. A Python worker using Nixtla's
 * statsforecast can later write the same analytics.forecast rows with the same model names.
 */

export type ModelName = "seasonal_mean" | "ets" | "croston" | "tsb";

export interface Forecast {
  model: ModelName;
  /** Forecast units per day for the next `horizon` days. */
  daily: number[];
  /** Backtest mean absolute error, units per day. */
  mae: number;
  /** Standard deviation of backtest errors, units per day. Used for ranges and safety stock. */
  sigma: number;
  /** Next 7 days in total, with an 80% range. */
  nextWeek: { low: number; mid: number; high: number };
}

/** Forecasts need about 8 weeks of history to be worth showing. */
export const MIN_HISTORY_DAYS = 56;
const BACKTEST_DAYS = 28;
const SEASON = 7;
/** z for an 80% two-sided range. */
const Z80 = 1.2816;

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const clamp0 = (x: number) => (x > 0 ? x : 0);

export function std(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

type Model = (y: number[], h: number) => number[];

/** Same weekday, averaged over the last 4 weeks (or fewer if history is short). */
export const seasonalMean: Model = (y, h) => {
  const n = y.length;
  return Array.from({ length: h }, (_, i) => {
    const vals: number[] = [];
    for (let k = 1; k <= 4; k++) {
      const idx = n - SEASON * k + (i % SEASON);
      if (idx >= 0 && idx < n) vals.push(y[idx]!);
    }
    return mean(vals);
  });
};

/** Additive Holt-Winters without trend (ETS A,N,A), parameters picked by in-sample one-step error. */
export const ets: Model = (y, h) => {
  const n = y.length;
  if (n < SEASON * 2) return seasonalMean(y, h);
  let best: { sse: number; level: number; season: number[] } | null = null;
  for (const alpha of [0.05, 0.1, 0.2, 0.3, 0.5]) {
    for (const gamma of [0.05, 0.1, 0.2]) {
      // Initialise from the first two weeks.
      let level = mean(y.slice(0, SEASON * 2));
      const season = Array.from({ length: SEASON }, (_, s) => mean([y[s]!, y[s + SEASON]!]) - level);
      let sse = 0;
      for (let t = 0; t < n; t++) {
        const s = season[t % SEASON]!;
        const err = y[t]! - (level + s);
        if (t >= SEASON * 2) sse += err * err;
        const newLevel = alpha * (y[t]! - s) + (1 - alpha) * level;
        season[t % SEASON] = gamma * (y[t]! - newLevel) + (1 - gamma) * s;
        level = newLevel;
      }
      if (!best || sse < best.sse) best = { sse, level, season: [...season] };
    }
  }
  return Array.from({ length: h }, (_, i) => clamp0(best!.level + best!.season[(n + i) % SEASON]!));
};

/** Croston's method with the Syntetos-Boylan bias correction (SBA). */
export const croston: Model = (y, h) => {
  const alpha = 0.1;
  let z: number | null = null; // demand size
  let p: number | null = null; // interval between demands
  let gap = 1;
  for (const v of y) {
    if (v > 0) {
      z = z == null ? v : alpha * v + (1 - alpha) * z;
      p = p == null ? gap : alpha * gap + (1 - alpha) * p;
      gap = 1;
    } else gap++;
  }
  const f = z == null || p == null ? 0 : (1 - alpha / 2) * (z / p);
  return Array(h).fill(f);
};

/** Teunter-Syntetos-Babai: smooths the chance of a sale and its size separately, so dying items fade out. */
export const tsb: Model = (y, h) => {
  const alpha = 0.1; // size
  const beta = 0.1; // probability
  const first = y.findIndex((v) => v > 0);
  if (first < 0) return Array(h).fill(0);
  let z = y[first]!;
  let p = y.filter((v) => v > 0).length / y.length;
  for (const v of y) {
    if (v > 0) {
      z = alpha * v + (1 - alpha) * z;
      p = beta + (1 - beta) * p;
    } else p = (1 - beta) * p;
  }
  return Array(h).fill(p * z);
};

const MODELS: Record<ModelName, Model> = { seasonal_mean: seasonalMean, ets, croston, tsb };

/** Share of days with no sales. Above about 30% a series counts as intermittent. */
export const zeroShare = (y: number[]) => (y.length ? y.filter((v) => v <= 0).length / y.length : 1);

/**
 * Backtest the candidates on the last 4 weeks, keep the most accurate, refit on all history.
 * Returns null when there is not enough history (fewer than 8 weeks).
 */
export function forecastDemand(y: number[], horizon = 14): Forecast | null {
  if (y.length < MIN_HISTORY_DAYS) return null;
  const candidates: ModelName[] = zeroShare(y) > 0.3 ? ["seasonal_mean", "croston", "tsb"] : ["seasonal_mean", "ets"];
  const train = y.slice(0, -BACKTEST_DAYS);
  const test = y.slice(-BACKTEST_DAYS);

  let best: { model: ModelName; mae: number; errors: number[] } | null = null;
  for (const name of candidates) {
    const pred = MODELS[name](train, BACKTEST_DAYS);
    const errors = test.map((v, i) => v - pred[i]!);
    const mae = mean(errors.map(Math.abs));
    if (!best || mae < best.mae - 1e-9) best = { model: name, mae, errors };
  }

  const daily = MODELS[best!.model](y, horizon).map(clamp0);
  const sigma = std(best!.errors);
  const mid = daily.slice(0, 7).reduce((a, b) => a + b, 0);
  const spread = Z80 * sigma * Math.sqrt(7);
  return {
    model: best!.model,
    daily,
    mae: best!.mae,
    sigma,
    nextWeek: { low: clamp0(mid - spread), mid, high: mid + spread },
  };
}
