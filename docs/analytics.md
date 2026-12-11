# Analytics and forecasting

The Insights section of the back office (`/app/analytics`) shows how each product is doing in a branch, what it will probably sell, and what to reorder. The research behind it is in [conception/06-analytics-research.md](conception/06-analytics-research.md).

Code: `modules/analytics` (`@tecler/module-analytics`). Pure maths is in `src/forecast.ts` and `src/metrics.ts`; database work is in `src/server.ts`; screens are in `apps/web/app/app/analytics`.

## Screens

| Screen | Path | What it shows |
| --- | --- | --- |
| Product performance | `/app/analytics` | Totals (sales, gross profit, stock value, dead stock, products to reorder), the ABC×XYZ grade grid, and a table per product. 30 or 90 days, per branch. |
| Product insight | `/app/analytics/{productId}` | 60 days of daily sales with a 14-day forecast and its likely range, the model used and its accuracy, and the product's reorder rule. |
| Reorder | `/app/analytics/reorder` | Products at their minimum now or within 7 days, with order quantity, order-by date and cost. CSV export at `/app/analytics/reorder/csv`. |

## Metrics

All come from the sales ledger (`pos.sales`, `pos.sale_lines`) and the stock ledger (`inventory.stock_movements`). Days are Nairobi days. Credit notes count as negative sales.

| Metric | Formula |
| --- | --- |
| Sold a day | Units in the last 28 days ÷ 28, with an arrow for the 7-day rate against it |
| Margin | (Sales − cost × units) ÷ sales, both without VAT. Cost prices are taken as VAT-inclusive, like selling prices |
| GMROI | Gross profit ÷ average stock value at cost, annualised. Average stock is rebuilt day by day from the stock ledger |
| Sell-through | Units sold in 30 days ÷ (sold + in stock) |
| Days left | Stock ÷ expected daily sales (the forecast if there is one) |
| ABC | By share of sales in the period: A up to 80%, B up to 95%, C the rest |
| XYZ | Coefficient of variation of weekly units: X < 0.5, Y < 1, Z otherwise |
| Dead stock | In stock and no sale for 60 days |

## Forecasting

`forecastDemand(series)` takes daily units, oldest first, complete days only (today is left out).

1. Leading days before the first sale are dropped. Under 28 days of history means no forecast.
2. Demand is classed (Syntetos-Boylan): smooth, erratic, intermittent or lumpy.
3. Candidates are fitted on all but the last 28 days and scored on those 28 days (MAE):
   - smooth or erratic: 28-day average, same day last week, simple exponential smoothing, Holt-Winters with a weekly cycle (ETS A,N,A)
   - intermittent or lumpy: 28-day average, Croston (SBA), TSB, ADIDA
4. The best is refitted on the full history and forecasts 14 days. Its holdout RMSE gives an 80% range and safety stock.

The models are written in TypeScript so they run on Vercel with the rest of the app, and they use the same names as Nixtla's statsforecast. A Python worker using statsforecast (or a LightGBM model for supermarkets) can later write to the same table without changing the screens.

## Reorder suggestions

Each product can have a rule per branch in `inventory.reorder_rules`: min, max, lead time, days one order should cover, and supplier. Blank min and max mean "work it out":

- min = daily demand × lead time + 1.645 × daily RMSE × √lead time (95% service level)
- max = min + daily demand × cover days
- If stock ≤ min, order max − stock. Otherwise, order in (stock − min) ÷ daily demand days.

The product's "Alert me below" level is used as the min when there is no rule.

## Jobs

- **Nightly:** Vercel Cron calls `GET /api/cron/analytics` at 00:00 UTC (03:00 Nairobi) with `Authorization: Bearer $CRON_SECRET`. It rebuilds forecasts for every branch of every shop whose plan includes them. Set `CRON_SECRET` in Vercel; without it the route refuses every call. The schedule is in `apps/web/vercel.json`.
- **On demand:** opening an analytics screen rebuilds a branch's forecasts if they are over 20 hours old, and the Refresh button rebuilds them at once.

## Plans and access

| Feature | Plan |
| --- | --- |
| Product performance, grades, dead stock | Duka and up |
| Forecasts, reorder suggestions, CSV | Duka and up for now. The plan is to make these Biashara features later: change `ANALYTICS_FEATURES` in `modules/analytics/src/index.ts`. |

Plan tiers are switched off altogether for now (`PLAN_TIERS_ENABLED = false` in `packages/platform/src/index.ts`), so every shop gets every feature with no staff or branch limits.

Access levels in the Analytics app: read (see performance and forecasts, no costs), user (refresh, download CSV), manager (reorder rules, margins, GMROI and stock value). Anyone with `inventory.view_cost` also sees costs.

For local testing, `TECLER_PLAN_OVERRIDE=biashara` in `apps/web/.env.local` unlocks the Biashara features without changing the shop's plan. Leave it empty in production.
