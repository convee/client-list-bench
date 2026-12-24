import { describe, expect, it } from "vitest";
import {
  drawSecretSanta,
  SecretSantaConstraintError,
  shuffleCsprng,
  splitRandomTeams
} from "../src/index.js";

describe("shuffleCsprng", () => {
  it("returns a non-mutated permutation containing the exact same elements", () => {
    const original = Array.from({ length: 50 }, (_, i) => `item-${i}`);
    const snapshot = original.slice();
    const shuffled = shuffleCsprng(original);

    expect(original).toEqual(snapshot);
    expect(shuffled).toHaveLength(original.length);
    expect(shuffled.slice().sort()).toEqual(original.slice().sort());
    // Probability of 50! returning identical order is ~3e-65
    expect(shuffled).not.toEqual(original);
  });

  it("handles empty and single-element arrays", () => {
    expect(shuffleCsprng([])).toEqual([]);
    expect(shuffleCsprng(["only"])).toEqual(["only"]);
  });

  it("exhibits uniform distribution across small permutations (chi-square sanity check)", () => {
    const counts = new Map<string, number>();
    const trials = 6_000;
    for (let i = 0; i < trials; i += 1) {
      const key = shuffleCsprng(["A", "B", "C"]).join("");
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    // Expected 1000 per permutation; allow generous 5-sigma window [820, 1180]
    for (const c of counts.values()) {
      expect(c).toBeGreaterThan(820);
      expect(c).toBeLessThan(1180);
    }
  });
});

describe("splitRandomTeams", () => {
  it("splits into balanced teams by teamCount (sizes differ by at most 1)", () => {
    const members = Array.from({ length: 10 }, (_, i) => `P${i + 1}`);
    const teams = splitRandomTeams(members, { teamCount: 3 });

    expect(teams).toHaveLength(3);
    const sizes = teams.map((t) => t.length).sort((a, b) => a - b);
    expect(sizes).toEqual([3, 3, 4]);
    expect(teams.flat().sort()).toEqual(members.slice().sort());
  });

  it("splits by maxTeamSize and respects shuffle: false", () => {
    const members = ["A", "B", "C", "D", "E"];
    const teams = splitRandomTeams(members, { maxTeamSize: 2, shuffle: false });

    expect(teams).toHaveLength(3);
    expect(teams).toEqual([["A", "D"], ["B", "E"], ["C"]]);
  });

  it("validates options cleanly", () => {
    expect(() => splitRandomTeams(["a"], { teamCount: 0 })).toThrow(RangeError);
    expect(() => splitRandomTeams(["a"], { maxTeamSize: -1 })).toThrow(RangeError);
  });
});

describe("drawSecretSanta", () => {
  it("produces a valid derangement with no self-draws and exact bijection", () => {
    const people = ["Alice", "Bob", "Carol", "Dave", "Eve", "Frank"];
    for (let run = 0; run < 50; run += 1) {
      const pairs = drawSecretSanta(people);
      expect(pairs).toHaveLength(people.length);

      const givers = new Set(pairs.map((p) => p.giver));
      const receivers = new Set(pairs.map((p) => p.receiver));
      expect(givers.size).toBe(people.length);
      expect(receivers.size).toBe(people.length);

      for (const { giver, receiver } of pairs) {
        expect(giver).not.toBe(receiver);
      }
    }
  });

  it("respects directed and mutual exclusions even under tight constraints", () => {
    // 4 people with 2 couples (mutual exclusions) + 1 directed exclusion -> uniquely constrained cycle!
    const people = ["Alice", "Bob", "Carol", "Dave"];
    for (let run = 0; run < 20; run += 1) {
      const pairs = drawSecretSanta(people, {
        mutualExclusions: [
          ["Alice", "Bob"],
          ["Carol", "Dave"]
        ],
        exclusions: [["Alice", "Dave"]],
        maxFastAttempts: 2 // also exercises backtracking fallback
      });

      const map = new Map(pairs.map((p) => [p.giver, p.receiver]));
      expect(map.get("Alice")).toBe("Carol");
      expect(map.get("Bob")).toBe("Dave");
      expect(["Alice", "Bob"]).toContain(map.get("Carol"));
      expect(["Alice", "Bob"]).toContain(map.get("Dave"));
      expect(map.get("Carol")).not.toBe(map.get("Dave"));
    }
  });

  it("throws SecretSantaConstraintError when no valid assignment exists", () => {
    expect(() => drawSecretSanta(["Solo"])).toThrow(SecretSantaConstraintError);
    expect(() => drawSecretSanta(["Alice", "Alice"])).toThrow(SecretSantaConstraintError);
    // 3 people where Alice cannot draw Bob or Carol -> impossible
    expect(() =>
      drawSecretSanta(["Alice", "Bob", "Carol"], {
        exclusions: [
          ["Alice", "Bob"],
          ["Alice", "Carol"]
        ]
      })
    ).toThrow(SecretSantaConstraintError);

    // 4 people where A, B, C can only give to D (Hall's Marriage violation)
    expect(() =>
      drawSecretSanta(["A", "B", "C", "D"], {
        exclusions: [
          ["A", "B"],
          ["A", "C"],
          ["B", "A"],
          ["B", "C"],
          ["C", "A"],
          ["C", "B"]
        ]
      })
    ).toThrow(SecretSantaConstraintError);
  });
});
