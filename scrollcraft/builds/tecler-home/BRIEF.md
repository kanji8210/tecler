# TECLER home page

Built with the method in [Scroll Craft](https://github.com/nateherkai/scroll-craft) (MIT). The page lives in
`apps/web/app/(site)`. The owner supplied the scene-by-scene brief. Points marked "decided" were not in it.

## The eight topics

1. **Vibe:** cinematic, warm Kenyan supermarket, shallow depth of field (brief).
2. **Journey:** shelf, trolley, checkout belt, scan and payment, the bottle breaks, back office, the whole shop (brief).
3. **Energy:** calm and exact until the bottle slips, one shock, then calm again (decided).
4. **One moment to remember:** the bottle breaking, and the till already knowing (brief, sentence decided).
5. **What no other site does:** one bottle's stock record is written along the foot of the page as you scroll (decided).
6. **Range:** premium, in TECLER's own colours and type (brand).
7. **World:** one shop, one bottle, with a clean cut to the back office (brief).
8. **Assets:** none yet. The pictures and the clip are 3D stand-ins made for this page.

## Feeling curve

| Scene | Feeling | Cause |
|---|---|---|
| Shelf | Recognition | Three bottles and a gap, with depth between shelf, bottles and trolley |
| Trolley | Order | Each item drops in and its count goes down |
| Belt | Reassurance | The till is offline and still adding up |
| Scan | Competence | Cash and M-Pesa meet the total to the shilling |
| Slip | Shock | Silence, then the bottle falls under the visitor's own hand |
| Office | Control | Three choices, one press, the stock and the audit log are right |
| Close | Resolve | The whole shop, and a sum that adds up |

**The peak:** "I scrolled and the bottle fell off the counter and smashed, and the shop had already counted it."
It has the most scroll room (3.4 screens), the only clip and no words.

**Tell someone:** it's the site where you break a bottle of oil and the till has already counted it.

**Authored silence:** the first 14% and the last 20% of the slip scene hold still on purpose.

## Structure

- **Grammar:** filmic one-shot. The brief is one bottle's journey, so the others would have broken it up.
- **Signature move:** the stock record: 3 on the shelf, 1 in a trolley, 1 sold, 1 broken, 1 left.
- **Differs from the kit:** Scroll Craft's engine drives plain HTML. This page is React with live panels, so the
  scroll logic is its own (`_lib/story.ts`) and only the clip handling is adapted (`_lib/scrub.ts`).

## Adding real footage

Every scene takes a clip: put `<name>.mp4`, `<name>.webm` and a `-small` version of each in `apps/web/public/story`,
then set `clip: "<name>"` for that scene in `_components/story/story.tsx`. Pictures are replaced by file name.
