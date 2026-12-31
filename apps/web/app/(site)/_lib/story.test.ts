import { describe, expect, it } from "vitest";
import { CASH, ITEMS, LAST, momentAt, MPESA, SCENES, SCREENS, screenOf, totalOf } from "./story";

describe("the home page story", () => {
  it("runs through every scene in order and ends on the closing frame", () => {
    const seen: number[] = [];
    for (let pos = 0; pos <= SCREENS; pos += 0.01) {
      const { scene } = momentAt(pos);
      if (seen.at(-1) !== scene) seen.push(scene);
    }
    expect(seen).toEqual(SCENES.map((_, i) => i));
    expect(momentAt(SCREENS - 1)).toMatchObject({ scene: LAST, p: 1, panel: true });
    expect(momentAt(-3)).toMatchObject({ scene: 0, p: 0, step: 0 });
  });
  it("shows a scene's finished panel where the shortcuts lead", () => {
    SCENES.forEach((s, i) => {
      const m = momentAt(screenOf(i));
      expect(m).toMatchObject({ scene: i, step: s.steps.length, panel: s.id !== "slip" });
    });
  });
  it("adds up at the till", () => {
    expect(totalOf(ITEMS)).toBe(1079);
    expect(CASH + MPESA).toBe(1079);
  });
});
