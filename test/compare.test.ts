import { describe, expect, it } from "vitest";
import { compareLists } from "../src/index.js";

describe("compareLists", () => {
  it("computes intersection, onlyA, onlyB, union, symmetricDiff, and Jaccard", () => {
    const res = compareLists(
      ["sku-1", "sku-2", "sku-3", "sku-2"],
      ["sku-3", "sku-4", "sku-1", "sku-5"]
    );

    expect(res.intersection).toEqual(["sku-1", "sku-3"]);
    expect(res.onlyA).toEqual(["sku-2"]);
    expect(res.onlyB).toEqual(["sku-4", "sku-5"]);
    expect(res.union).toEqual(["sku-1", "sku-2", "sku-3", "sku-4", "sku-5"]);
    expect(res.symmetricDiff).toEqual(["sku-2", "sku-4", "sku-5"]);
    expect(res.stats).toEqual({
      inputACount: 4,
      inputBCount: 4,
      uniqueACount: 3,
      uniqueBCount: 4,
      intersectionCount: 2,
      onlyACount: 1,
      onlyBCount: 2,
      unionCount: 5,
      symmetricDiffCount: 3,
      jaccardSimilarity: 0.4
    });
  });

  it("supports case-insensitive trimmed comparison", () => {
    const res = compareLists(
      [" Alice@Test.com ", "Bob@Test.com", ""],
      ["alice@test.com", "CHARLIE@test.com"],
      { caseSensitive: false, trim: true, ignoreEmpty: true }
    );

    expect(res.intersection).toEqual(["Alice@Test.com"]);
    expect(res.onlyA).toEqual(["Bob@Test.com"]);
    expect(res.onlyB).toEqual(["CHARLIE@test.com"]);
    expect(res.stats.jaccardSimilarity).toBeCloseTo(1 / 3, 6);
  });

  it("handles empty lists and disjoint lists", () => {
    const empty = compareLists([], []);
    expect(empty.union).toEqual([]);
    expect(empty.stats.jaccardSimilarity).toBe(1);

    const disjoint = compareLists(["a", "b"], ["c", "d"]);
    expect(disjoint.intersection).toEqual([]);
    expect(disjoint.symmetricDiff).toEqual(["a", "b", "c", "d"]);
    expect(disjoint.stats.jaccardSimilarity).toBe(0);
  });

  it("handles 50k-row comparison accurately", () => {
    const a = Array.from({ length: 50_000 }, (_, i) => `k_${i}`);
    const b = Array.from({ length: 50_000 }, (_, i) => `k_${i + 25_000}`);
    const res = compareLists(a, b);
    expect(res.stats.intersectionCount).toBe(25_000);
    expect(res.stats.onlyACount).toBe(25_000);
    expect(res.stats.onlyBCount).toBe(25_000);
    expect(res.stats.unionCount).toBe(75_000);
    expect(res.stats.symmetricDiffCount).toBe(50_000);
  });
});
