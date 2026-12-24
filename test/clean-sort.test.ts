import { describe, expect, it } from "vitest";
import { cleanAndSortList, parseCsv, splitIntoTeams } from "../src/index.js";

describe("cleanAndSortList", () => {
  it("trims, skips empties, and naturally alphabetizes by default", () => {
    const res = cleanAndSortList([
      "  Item 10 ",
      "item 2",
      "",
      "   ",
      "Item 1",
      "Banana",
      "apple"
    ]);

    expect(res.items).toEqual(["apple", "Banana", "Item 1", "item 2", "Item 10"]);
    expect(res.rawInputCount).toBe(7);
    expect(res.emptySkipped).toBe(2);
    expect(res.duplicatesRemoved).toBe(0);
    expect(res.outputCount).toBe(5);
  });

  it("strips bullets/numbering, collapses whitespace, and deduplicates", () => {
    const res = cleanAndSortList(
      [
        "-  Alice   Smith ",
        "1. Bob   Jones",
        "* alice smith",
        "• Carol",
        "2) Dave"
      ],
      {
        stripBullets: true,
        collapseWhitespace: true,
        dedupe: true,
        caseSensitive: false
      }
    );

    expect(res.items).toEqual(["Alice Smith", "Bob Jones", "Carol", "Dave"]);
    expect(res.duplicatesRemoved).toBe(1);
    expect(res.outputCount).toBe(4);
  });

  it("supports descending order and no-sort cleaning mode", () => {
    const desc = cleanAndSortList(["alpha", "charlie", "bravo"], { order: "desc" });
    expect(desc.items).toEqual(["charlie", "bravo", "alpha"]);

    const unsorted = cleanAndSortList(["  charlie  ", "", "alpha", "bravo"], {
      order: "none"
    });
    expect(unsorted.items).toEqual(["charlie", "alpha", "bravo"]);
  });

  it("supports case-sensitive deduplication and non-natural lexicographical sorting", () => {
    const res = cleanAndSortList(["Item 10", "Item 2", "item 2", "Item 2"], {
      dedupe: true,
      caseSensitive: true,
      natural: false
    });

    expect(res.items).toEqual(["Item 10", "item 2", "Item 2"]);
    expect(res.duplicatesRemoved).toBe(1);
  });

  it("handles empty input cleanly", () => {
    const res = cleanAndSortList([]);
    expect(res.items).toEqual([]);
    expect(res.rawInputCount).toBe(0);
    expect(res.outputCount).toBe(0);
  });

  it("exposes parseCsv and splitIntoTeams backwards-compatible aliases", () => {
    expect(parseCsv('a,b\n"1,2",3')).toEqual([
      ["a", "b"],
      ["1,2", "3"]
    ]);
    const teams = splitIntoTeams(["A", "B", "C", "D"], { teamCount: 2, shuffle: false });
    expect(teams).toEqual([
      ["A", "C"],
      ["B", "D"]
    ]);
  });
});
