export interface CompareOptions {
  /** Match items with case sensitivity. Defaults to `true`. */
  caseSensitive?: boolean;
  /** Trim leading and trailing whitespace before matching. Defaults to `true`. */
  trim?: boolean;
  /** Skip empty (or whitespace-only when `trim: true`) items. Defaults to `true`. */
  ignoreEmpty?: boolean;
}

export interface CompareStats {
  inputACount: number;
  inputBCount: number;
  uniqueACount: number;
  uniqueBCount: number;
  intersectionCount: number;
  onlyACount: number;
  onlyBCount: number;
  unionCount: number;
  symmetricDiffCount: number;
  /** Jaccard similarity index: `|A ∩ B| / |A ∪ B|` (1 when both sets are empty). */
  jaccardSimilarity: number;
}

export interface CompareResult {
  /** Items present in both A and B (ordered by first appearance in A). */
  intersection: string[];
  /** Items present in A but not in B (ordered by first appearance in A). */
  onlyA: string[];
  /** Items present in B but not in A (ordered by first appearance in B). */
  onlyB: string[];
  /** All unique items across A and B (unique A in order, followed by onlyB in order). */
  union: string[];
  /** Items present in exactly one of A or B (`[...onlyA, ...onlyB]`). */
  symmetricDiff: string[];
  /** Summary counts and similarity score. */
  stats: CompareStats;
}

interface NormalizedList {
  inputCount: number;
  map: Map<string, string>;
}

function indexList(
  items: Iterable<string>,
  caseSensitive: boolean,
  trim: boolean,
  ignoreEmpty: boolean
): NormalizedList {
  const map = new Map<string, string>();
  let inputCount = 0;

  for (const raw of items) {
    const value = trim ? raw.trim() : raw;
    if (ignoreEmpty && value.length === 0) {
      continue;
    }
    inputCount += 1;
    const key = caseSensitive ? value : value.toLowerCase();
    if (!map.has(key)) {
      map.set(key, value);
    }
  }

  return { inputCount, map };
}

/**
 * Compare two lists in O(|A| + |B|) time, computing intersection, A-only, B-only,
 * union, symmetric difference, and Jaccard similarity while preserving input order.
 */
export function compareLists(
  listA: Iterable<string>,
  listB: Iterable<string>,
  options: CompareOptions = {}
): CompareResult {
  const caseSensitive = options.caseSensitive ?? true;
  const trim = options.trim ?? true;
  const ignoreEmpty = options.ignoreEmpty ?? true;

  const indexedA = indexList(listA, caseSensitive, trim, ignoreEmpty);
  const indexedB = indexList(listB, caseSensitive, trim, ignoreEmpty);

  const intersection: string[] = [];
  const onlyA: string[] = [];
  const onlyB: string[] = [];
  const union: string[] = [];

  for (const [key, value] of indexedA.map.entries()) {
    union.push(value);
    if (indexedB.map.has(key)) {
      intersection.push(value);
    } else {
      onlyA.push(value);
    }
  }

  for (const [key, value] of indexedB.map.entries()) {
    if (!indexedA.map.has(key)) {
      onlyB.push(value);
      union.push(value);
    }
  }

  const symmetricDiff = [...onlyA, ...onlyB];
  const unionCount = union.length;
  const jaccardSimilarity =
    unionCount === 0 ? 1 : intersection.length / unionCount;

  return {
    intersection,
    onlyA,
    onlyB,
    union,
    symmetricDiff,
    stats: {
      inputACount: indexedA.inputCount,
      inputBCount: indexedB.inputCount,
      uniqueACount: indexedA.map.size,
      uniqueBCount: indexedB.map.size,
      intersectionCount: intersection.length,
      onlyACount: onlyA.length,
      onlyBCount: onlyB.length,
      unionCount,
      symmetricDiffCount: symmetricDiff.length,
      jaccardSimilarity
    }
  };
}
