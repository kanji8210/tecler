# Analytics

Per-product performance in the style of Shopify's product reports, and reorder suggestions in the style of Odoo's replenishment report. The research behind it is in the project's "TECLER advanced analytics" doc.

## Screens

| Page | Who | What |
| --- | --- | --- |
| `/app/analytics` | `analytics.view` | Every product: grade, 8-week sparkline, units per day (28 days) with trend, sales, sell-through, stock, how long it lasts, next-7-days forecast. Margin and GMROI only with `analytics.view_cost`. Dead-stock tab, grade filter, search, sort. |
| `/app/analytics/[productId]` | `analytics.view` | One product: the numbers above, units sold per day with the forecast and its 80% band, and the min/max reorder rule (`analytics.reorder`). |
| `/app/analytics/reorder` | `analytics.view` | What to order, how much and by when, grouped by supplier. |

Product performance comes with every plan. Forecasts, XYZ grades and reorder suggestions need Biashara or Supermarket.

## Numbers

| Metric | How |
| --- | --- |
| Units per day | Units sold in the last 7 and 28 days ÷ 7 or 28. Trend = 7-day rate vs 28-day rate. |
| Gross margin | (Revenue − units × cost price) ÷ revenue, last 90 days. Uses today's cost price. |
| GMROI | Gross profit per year ÷ average stock value at cost (now and 90 days ago). Shown next to the shop's own average. |
| Sell-through | Sold ÷ (sold + in stock), last 30 days. |
| Lasts | Stock on hand ÷ forecast (or 28-day) units per day. |
| Dead stock | In stock with no sale for 60 or 90+ days. |
| ABC | By 90-day revenue: A = top 80%, B = next 15%, C = the rest. |
| XYZ | Coefficient of variation of weekly units over 12 weeks: X < 0.5, Y < 1, Z otherwise. Needs 8 weeks of sales. |

## Forecasts

`modules/analytics/src/forecast.ts`. Needs 8 weeks of sales. Candidates are backtested on the last 4 weeks and the lowest mean absolute error wins:

- `seasonal_mean`: same weekday, last 4 weeks (baseline)
- `ets`: exponential smoothing with a weekly pattern (ETS A,N,A), for steady sellers
- `croston` (SBA) and `tsb`: for items with sales on fewer than 70% of days

Results go to `analytics.forecast` (14 days ahead, with low/mid/high). A later Python worker using Nixtla's statsforecast can write the same table with its own model names; the app does not overwrite those rows.

## Reorder suggestions

Reorder point = forecast demand over the delivery time + safety stock (95% service level), never below the rule's min (or the product's "alert me below" level). When stock is within 3 days of that point, suggest ordering up to the max, or a week past the reorder point when no max is set. Delivery time defaults to 7 days.

## Data

`analytics.product_day` holds units, revenue and cost per product, branch and Nairobi day, net of credit notes. It is rebuilt from `pos.sale_lines`: the last 14 days on every analytics page load (offline tills sync late), the last 182 days the first time. A nightly pg-boss job can call `refreshProductDays` instead once the worker exists. All three analytics tables have the same row-level security as the rest (migration `0007_analytics_rls.sql`).
