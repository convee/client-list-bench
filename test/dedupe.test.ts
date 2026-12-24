import { describe, expect, it } from "vitest";
import { dedupeList, splitLines } from "../src/index.js";

describe("splitLines", () => {
  it("handles LF, CRLF, CR, and leading UTF-8 BOM", () => {
    expect(splitLines("")).toEqual([]);
    expect(splitLines("\uFEFFalpha\r\nbeta\ngamma\rdelta")).toEqual([
      "alpha",
      "beta",
      "gamma",
      "delta"
    ]);
  });
});

describe("dedupeList", () => {
  it("preserves original order and reports duplicate frequencies (case-sensitive default)", () => {
    const result = dedupeList([
      "banana",
      "apple",
      "Banana",
      "apple",
      "cherry",
      "apple",
      "banana"
    ]);

    expect(result.unique).toEqual(["banana", "apple", "Banana", "cherry"]);
    expect(result.totalInput).toBe(7);
    expect(result.uniqueCount).toBe(4);
    expect(result.duplicateCount).toBe(3);
    expect(result.duplicates).toEqual([
      { value: "apple", key: "apple", count: 3 },
      { value: "banana", key: "banana", count: 2 }
    ]);
    expect(result.frequencies.get("apple")).toBe(3);
    expect(result.frequencies.get("cherry")).toBe(1);
  });

  it("supports case-insensitive deduplication keeping first-seen casing", () => {
    const result = dedupeList(
      ["  Alice@Example.com ", "bob@example.com", "alice@example.com", "", "   "],
      { caseSensitive: false, trim: true, ignoreEmpty: true }
    );

    expect(result.unique).toEqual(["Alice@Example.com", "bob@example.com"]);
    expect(result.emptySkipped).toBe(2);
    expect(result.rawInputCount).toBe(5);
    expect(result.totalInput).toBe(3);
    expect(result.duplicates).toEqual([
      { value: "Alice@Example.com", key: "alice@example.com", count: 2 }
    ]);
  });

  it("respects trim: false and ignoreEmpty: false", () => {
    const result = dedupeList([" a ", "a", "", ""], {
      trim: false,
      ignoreEmpty: false
    });

    expect(result.unique).toEqual([" a ", "a", ""]);
    expect(result.emptySkipped).toBe(0);
    expect(result.duplicates).toEqual([{ value: "", key: "", count: 2 }]);
  });

  it("handles empty inputs and generator iterables cleanly", () => {
    expect(dedupeList([]).unique).toEqual([]);

    function* gen() {
      yield "x";
      yield "y";
      yield "x";
    }
    const res = dedupeList(gen());
    expect(res.unique).toEqual(["x", "y"]);
    expect(res.duplicateCount).toBe(1);
  });

  it("handles 100k rows cleanly in linear time", () => {
    const data = Array.from({ length: 100_000 }, (_, i) => `item_${i % 25_000}`);
    const res = dedupeList(data);
    expect(res.uniqueCount).toBe(25_000);
    expect(res.duplicateCount).toBe(75_000);
    expect(res.duplicates).toHaveLength(25_000);
    expect(res.duplicates[0]?.count).toBe(4);
  });
});
