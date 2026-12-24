export interface DedupeOptions {
  /** Match items with case sensitivity. Defaults to `true`. */
  caseSensitive?: boolean;
  /** Trim leading and trailing whitespace before matching. Defaults to `true`. */
  trim?: boolean;
  /** Skip empty (or whitespace-only when `trim: true`) items. Defaults to `true`. */
  ignoreEmpty?: boolean;
}

export interface DuplicateEntry {
  /** First-seen representative value in the input. */
  value: string;
  /** Normalized comparison key. */
  key: string;
  /** Total number of times this key appeared in the input (>= 2). */
  count: number;
}

export interface DedupeResult {
  /** Unique items in their original first-seen order. */
  unique: string[];
  /** Items that appeared more than once, ordered by count descending then first-seen order. */
  duplicates: DuplicateEntry[];
  /** Frequency table keyed by normalized key. */
  frequencies: Map<string, number>;
  /** Number of non-skipped items processed. */
  totalInput: number;
  /** Number of raw items inspected before skipping empties. */
  rawInputCount: number;
  /** Number of empty items skipped when `ignoreEmpty` is true. */
  emptySkipped: number;
  /** Count of unique items (`unique.length`). */
  uniqueCount: number;
  /** Number of redundant occurrences removed (`totalInput - uniqueCount`). */
  duplicateCount: number;
}

/**
 * Split multi-line text into individual lines, supporting CRLF (`\r\n`), LF (`\n`), and CR (`\r`).
 */
export function splitLines(text: string): string[] {
  if (text.length === 0) {
    return [];
  }
  const normalized = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  return normalized.split(/\r\n|\n|\r/);
}

/**
 * Deduplicate a list in O(n) time while preserving original first-seen order
 * and computing exact duplicate frequencies.
 */
export function dedupeList(
  items: Iterable<string>,
  options: DedupeOptions = {}
): DedupeResult {
  const caseSensitive = options.caseSensitive ?? true;
  const trim = options.trim ?? true;
  const ignoreEmpty = options.ignoreEmpty ?? true;

  const unique: string[] = [];
  const frequencies = new Map<string, number>();

  let rawInputCount = 0;
  let totalInput = 0;
  let emptySkipped = 0;

  for (const raw of items) {
    rawInputCount += 1;
    const value = trim ? raw.trim() : raw;
    if (ignoreEmpty && value.length === 0) {
      emptySkipped += 1;
      continue;
    }

    totalInput += 1;
    const key = caseSensitive ? value : value.toLowerCase();
    const existingCount = frequencies.get(key);
    if (existingCount === undefined) {
      unique.push(value);
      frequencies.set(key, 1);
    } else {
      frequencies.set(key, existingCount + 1);
    }
  }

  // ES2019+ Map iteration preserves first-seen order and Array.prototype.sort is stable,
  // so ties automatically keep original first-seen order without allocating wrapper objects.
  const duplicates: DuplicateEntry[] = [];
  let idx = 0;
  for (const [key, count] of frequencies.entries()) {
    if (count > 1) {
      duplicates.push({
        value: unique[idx]!,
        key,
        count
      });
    }
    idx += 1;
  }

  duplicates.sort((a, b) => b.count - a.count);

  return {
    unique,
    duplicates,
    frequencies,
    totalInput,
    rawInputCount,
    emptySkipped,
    uniqueCount: unique.length,
    duplicateCount: totalInput - unique.length
  };
}
