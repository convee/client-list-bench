export type SortOrder = "asc" | "desc" | "none";

export interface CleanAndSortOptions {
  /** Trim leading and trailing whitespace from each item. Defaults to `true`. */
  trim?: boolean;
  /** Collapse internal runs of whitespace into a single space. Defaults to `false`. */
  collapseWhitespace?: boolean;
  /** Strip common leading bullet or numbered list markers (`- `, `* `, `• `, `1. `, `1) `). Defaults to `false`. */
  stripBullets?: boolean;
  /** Skip empty (or whitespace-only) items after cleaning. Defaults to `true`. */
  ignoreEmpty?: boolean;
  /** Remove duplicate items after cleaning. Defaults to `false`. */
  dedupe?: boolean;
  /** Use case-sensitive comparison for sorting and deduplication. Defaults to `false`. */
  caseSensitive?: boolean;
  /** Sort direction (`"asc"`, `"desc"`, or `"none"` to preserve input order). Defaults to `"asc"`. */
  order?: SortOrder;
  /** Use numeric-aware natural sorting (e.g., `Item 2` before `Item 10`). Defaults to `true`. */
  natural?: boolean;
  /** BCP 47 locale tag used by `Intl.Collator`. Defaults to `"en"`. */
  locale?: string;
}

export interface CleanAndSortResult {
  /** Cleaned (and optionally deduplicated & sorted) list items. */
  items: string[];
  /** Total raw items inspected. */
  rawInputCount: number;
  /** Empty items removed when `ignoreEmpty` is `true`. */
  emptySkipped: number;
  /** Duplicate items removed when `dedupe` is `true`. */
  duplicatesRemoved: number;
  /** Final item count (`items.length`). */
  outputCount: number;
}

const LEADING_LIST_MARKER_RE = /^(?:[-*•–—‣▪▫]+\s+|\d+[.)]\s+)/;
const INTERNAL_WHITESPACE_RE = /\s+/g;

/**
 * Clean, optionally deduplicate, and alphabetize a list of strings in a single pass
 * using zero runtime dependencies (`Intl.Collator` for natural locale-aware sorting).
 */
export function cleanAndSortList(
  input: Iterable<string>,
  options: CleanAndSortOptions = {}
): CleanAndSortResult {
  const trim = options.trim ?? true;
  const collapseWhitespace = options.collapseWhitespace ?? false;
  const stripBullets = options.stripBullets ?? false;
  const ignoreEmpty = options.ignoreEmpty ?? true;
  const dedupe = options.dedupe ?? false;
  const caseSensitive = options.caseSensitive ?? false;
  const order: SortOrder = options.order ?? "asc";
  const natural = options.natural ?? true;
  const locale = options.locale ?? "en";

  const cleaned: string[] = [];
  const seen = dedupe ? new Set<string>() : null;

  let rawInputCount = 0;
  let emptySkipped = 0;
  let duplicatesRemoved = 0;

  for (const raw of input) {
    rawInputCount += 1;
    let value = trim ? raw.trim() : raw;
    if (stripBullets) {
      value = value.replace(LEADING_LIST_MARKER_RE, "");
      if (trim) {
        value = value.trim();
      }
    }
    if (collapseWhitespace) {
      value = value.replace(INTERNAL_WHITESPACE_RE, " ");
      if (trim) {
        value = value.trim();
      }
    }
    if (ignoreEmpty && value.length === 0) {
      emptySkipped += 1;
      continue;
    }

    if (seen !== null) {
      const key = caseSensitive ? value : value.toLowerCase();
      if (seen.has(key)) {
        duplicatesRemoved += 1;
        continue;
      }
      seen.add(key);
    }

    cleaned.push(value);
  }

  if (order !== "none" && cleaned.length > 1) {
    const collator = new Intl.Collator(locale, {
      numeric: natural,
      sensitivity: caseSensitive ? "variant" : "base"
    });
    const direction = order === "desc" ? -1 : 1;
    cleaned.sort((a, b) => direction * collator.compare(a, b));
  }

  return {
    items: cleaned,
    rawInputCount,
    emptySkipped,
    duplicatesRemoved,
    outputCount: cleaned.length
  };
}
