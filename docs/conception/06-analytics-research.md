# TECLER advanced analytics: product performance and forecasting

Research, 10 December 2026. Live version: [Claude Doc](https://claude.ai/artifact/CW29sbKZZvYVtC5vc8aUh3). How it was built: [../analytics.md](../analytics.md).

## Summary

The model to copy is a mix of two proven patterns: **Shopify's product analytics** for per-product performance (sell-through, days of inventory left, ABC grades) and **Odoo's replenishment report** for turning forecasts into reorder suggestions. For the projection itself, the research is clear that simple statistical models are good enough for a shop of our customers' size.

- **Per-product performance:** sales velocity, gross margin, GMROI, sell-through, days of cover, ABC×XYZ class and dead stock. No ML needed.
- **Forecasting:** exponential smoothing for steady sellers and Croston/TSB/ADIDA for items that sell irregularly, as in Nixtla's open-source statsforecast library (Apache 2.0).
- **Why not deep learning first:** in the M5 competition (42,840 Walmart series), LightGBM beat the simple benchmark by about 22% overall, but only about 3% at the single product-in-a-store level, which is exactly TECLER's level. A follow-up study found plain ETS matched LightGBM (RMSSE 0.713 vs 0.717) at up to 41% lower cost.
- **Reorder suggestions:** min/max per product, lead time and a horizon in days, with "order to max", as Odoo does.
- **Later, for supermarkets:** one LightGBM model across all products, using price, promotions and holidays.

## Per-product performance

| Metric | Formula | What it tells the owner |
|---|---|---|
| Sales velocity | Units sold per day, over 7 and 28 days | How fast it moves, and whether it is speeding up |
| Gross margin | (Price − cost) ÷ price | Which items actually make money |
| GMROI | Gross profit ÷ average stock value at cost | Shillings of profit per shilling tied up in stock |
| Sell-through | Sold ÷ (sold + in stock), last 30 days | Whether stock is clearing or sitting |
| Days of cover | Stock on hand ÷ average daily sales | When it will run out |
| Dead stock | No sale in 60 or 90 days | Cash frozen on the shelf |

**ABC×XYZ grading.** ABC ranks items by revenue: A is the top ~80%, B the next 15%, C the last 5%. XYZ ranks them by how steady demand is: X steady, Y seasonal, Z erratic. AX items never run out and get tight reorder rules; CZ items are candidates to drop or order only on demand.

**GMROI benchmarks.** Shopify quotes Abercrombie at 6.08, Ulta 2.36, Home Depot 2.23 and Best Buy 1.82. Under 1 means the item earns less than the stock costs to hold.

## Forecasting models compared

| Model | Good for | Cost to run | Verdict for TECLER |
|---|---|---|---|
| Seasonal naive / moving average | A baseline, brand-new shops | Trivial | Fallback, and the bar every model must beat |
| AutoETS (exponential smoothing) | Steady sellers with weekly patterns | Very low | Default model |
| Croston, TSB, ADIDA, IMAPA | Items that sell on some days and not others | Very low | Slow and irregular items |
| AutoARIMA, Theta, MSTL | Longer histories, several seasonal cycles | Low to medium | Optional, picked per item by backtest |
| LightGBM global model | Many products, with price, promo and holiday data | Medium | Supermarket tier, phase 4 |
| Prophet / deep learning | Research | High | Skip |

Backtest each candidate on the last 4 weeks, keep the lowest error, and show the forecast as a range.

## Examples to copy

- **Shopify product analytics:** sell-through (30 days), days of inventory remaining, ABC by inventory value.
- **Odoo replenishment report:** products below minimum, quantity to order to max, lead time, horizon.
- **M5 winners:** one model across many products, combined models, price/promo/event features.
- **Nixtla intermittent-demand tutorial:** Croston, TSB, ADIDA and IMAPA on retail data.

## Plan by phase and plan tier

| Phase | What ships | Plan tier |
|---|---|---|
| 1 | Velocity, margin, sell-through, days of cover, dead stock, ABC | Duka and up |
| 2 | Forecasts, forecast ranges, XYZ grade, reorder rules and suggestions | Biashara and up |
| 3 | GMROI by category and supplier, purchase orders from suggestions, transfer suggestions | Biashara and up |
| 4 | LightGBM global model with price, promo and Kenyan holiday features; AI summaries | Supermarket |

## Sources

- [M5 accuracy competition results](https://statmodeling.stat.columbia.edu/wp-content/uploads/2021/10/M5_accuracy_competition.pdf)
- [Fast and frugal retail forecasting (ETS vs LightGBM)](https://arxiv.org/pdf/2102.13209)
- [statsforecast intermittent-demand tutorial](https://nixtlaverse.nixtla.io/statsforecast/docs/tutorials/IntermittentData)
- [statsforecast on GitHub](https://github.com/Nixtla/statsforecast)
- [Shopify: GMROI](https://www.shopify.com/retail/gmroi)
- [Shopify: ABC analysis](https://www.shopify.com/blog/abc-analysis)
- [Shopify product analytics reports](https://help.shopify.com/manual/products/analytics)
- [Odoo 18 replenishment report](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/warehouses_storage/replenishment/report.html)
