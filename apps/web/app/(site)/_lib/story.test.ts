import { describe, expect, it } from "vitest";
import { CASH, clipAt, ITEMS, LAST, momentAt, MPESA, OIL, RECORD, recordAt, SCENES, SCREENS, screenOf, totalOf } from "./story";

describe("the home page story", () => {
  it("runs through every scene in order and ends on the closing frame", () => {
    const seen: number[] = [];
    for (let pos = 0; pos <= SCREENS; pos += 0.01) {
      const { scene } = momentAt(pos);
      if (seen.at(-1) !== scene) seen.push(scene);
    }
    expect(seen).toEqual(SCENES.map((_, i) => i));
    expect(momentAt(SCREENS - 1)).toMatchObject({ scene: LAST, p: expect.closeTo(1), panel: true });
    expect(momentAt(-3)).toMatchObject({ scene: 0, p: 0, step: 0 });
  });
  it("shows a scene's finished panel where the shortcuts lead", () => {
    SCENES.forEach((s, i) => {
      const m = momentAt(screenOf(i));
      expect(m).toMatchObject({ scene: i, step: s.steps.length, panel: s.id !== "slip" });
    });
  });
  it("holds the clip still at both ends of its scene", () => {
    expect([0, 0.1, 0.47, 0.85, 1].map((p) => +clipAt(p).toFixed(2))).toEqual([0, 0, 0.5, 1, 1]);
  });
  it("writes the stock record in order, and it adds up", () => {
    const at = RECORD.map(recordAt);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    RECORD.forEach((_, i) => expect(momentAt(at[i]! * (SCREENS - 1) + 0.001).record).toBe(i + 1));
    const [shelf, , sold, broken, left] = RECORD.map((r) => parseInt(r.text));
    expect(shelf).toBe(OIL.shelf);
    expect(shelf! - sold! - broken!).toBe(left);
  });
  it("adds up at the till", () => {
    expect(totalOf(ITEMS)).toBe(1079);
    expect(CASH + MPESA).toBe(1079);
  });
});
