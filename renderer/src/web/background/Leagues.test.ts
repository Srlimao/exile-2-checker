import { describe, expect, it } from "vitest";
import { selectDefaultLeague } from "./Leagues";

describe("selectDefaultLeague", () => {
  it("picks the softcore challenge league when listed first", () => {
    expect(
      selectDefaultLeague([
        { id: "Conquerors of Wraeclast" },
        { id: "HC Conquerors of Wraeclast" },
        { id: "Standard" },
        { id: "Hardcore" },
      ]),
    ).toBe("Conquerors of Wraeclast");
  });

  it("picks the softcore challenge league in legacy Standard-first order", () => {
    expect(
      selectDefaultLeague([
        { id: "Standard" },
        { id: "Hardcore" },
        { id: "Dawn of the Hunt" },
        { id: "HC Dawn of the Hunt" },
      ]),
    ).toBe("Dawn of the Hunt");
  });

  it("falls back to Standard when only permanent leagues exist", () => {
    expect(
      selectDefaultLeague([{ id: "Standard" }, { id: "Hardcore" }]),
    ).toBe("Standard");
  });

  it("returns undefined for an empty list", () => {
    expect(selectDefaultLeague([])).toBeUndefined();
  });
});
