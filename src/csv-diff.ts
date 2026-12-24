import { compareLists, type CompareOptions, type CompareResult } from "./compare.js";

export interface ParseCsvOptions {
  /** Single-character field delimiter. Defaults to `","`. */
  delimiter?: string;
  /** Strip a leading UTF-8 BOM (`\uFEFF`) if present. Defaults to `true`. */
  stripBom?: boolean;
  /**
   * Enforce strict RFC 4180 quoting rules (reject unescaped quotes in unquoted fields,
   * characters after a closing quote, and unterminated quoted fields). Defaults to `true`.
   */
  strict?: boolean;
}

export class CsvParseError extends Error {
  public readonly line: number;
  public readonly column: number;

  public constructor(message: string, line: number, column: number) {
    super(`${message} (line ${line}, column ${column})`);
    this.name = "CsvParseError";
    this.line = line;
    this.column = column;
  }
}

/**
 * Stream-parse a CSV document row-by-row according to RFC 4180 without retaining
 * all parsed records in memory at once.
 */
export function* iterateCsvRfc4180(
  input: string,
  options: ParseCsvOptions = {}
): Generator<string[]> {
  const delimiter = options.delimiter ?? ",";
  if (delimiter.length !== 1 || delimiter === '"' || delimiter === "\r" || delimiter === "\n") {
    throw new Error("CSV delimiter must be a single character other than quote or newline.");
  }

  const stripBom = options.stripBom ?? true;
  const strict = options.strict ?? true;

  const text =
    stripBom && input.length > 0 && input.charCodeAt(0) === 0xfeff
      ? input.slice(1)
      : input;

  const len = text.length;
  if (len === 0) {
    return;
  }

  const delimCode = delimiter.charCodeAt(0);
  const QUOTE = 34; // '"'
  const CR = 13; // '\r'
  const LF = 10; // '\n'

  let row: string[] = [];
  let i = 0;
  let line = 1;
  let col = 1;

  while (i < len) {
    const startCode = text.charCodeAt(i);

    if (startCode === QUOTE) {
      const fieldStartLine = line;
      const fieldStartCol = col;
      i += 1;
      col += 1;

      let chunkStart = i;
      let parts: string[] | null = null;
      let closed = false;

      while (i < len) {
        const ch = text.charCodeAt(i);
        if (ch === QUOTE) {
          if (i + 1 < len && text.charCodeAt(i + 1) === QUOTE) {
            if (parts === null) {
              parts = [];
            }
            parts.push(text.slice(chunkStart, i + 1));
            i += 2;
            col += 2;
            chunkStart = i;
          } else {
            const tail = text.slice(chunkStart, i);
            const value = parts === null ? tail : parts.join("") + tail;
            row.push(value);
            i += 1;
            col += 1;
            closed = true;
            break;
          }
        } else if (ch === CR) {
          i += i + 1 < len && text.charCodeAt(i + 1) === LF ? 2 : 1;
          line += 1;
          col = 1;
        } else if (ch === LF) {
          i += 1;
          line += 1;
          col = 1;
        } else {
          i += 1;
          col += 1;
        }
      }

      if (!closed) {
        if (strict) {
          throw new CsvParseError(
            "Unterminated quoted field",
            fieldStartLine,
            fieldStartCol
          );
        }
        const tail = text.slice(chunkStart, i);
        row.push(parts === null ? tail : parts.join("") + tail);
        yield row;
        return;
      }

      if (i < len) {
        const next = text.charCodeAt(i);
        if (next === delimCode) {
          i += 1;
          col += 1;
          if (i === len) {
            row.push("");
            yield row;
            return;
          }
        } else if (next === CR) {
          i += i + 1 < len && text.charCodeAt(i + 1) === LF ? 2 : 1;
          line += 1;
          col = 1;
          yield row;
          row = [];
        } else if (next === LF) {
          i += 1;
          line += 1;
          col = 1;
          yield row;
          row = [];
        } else {
          if (strict) {
            throw new CsvParseError(
              `Unexpected character '${text[i]}' after closing quote`,
              line,
              col
            );
          }
          const extraStart = i;
          while (i < len) {
            const c = text.charCodeAt(i);
            if (c === delimCode || c === CR || c === LF) {
              break;
            }
            i += 1;
            col += 1;
          }
          row[row.length - 1] = (row[row.length - 1] ?? "") + text.slice(extraStart, i);
          if (i < len) {
            const sep = text.charCodeAt(i);
            if (sep === delimCode) {
              i += 1;
              col += 1;
              if (i === len) {
                row.push("");
                yield row;
                return;
              }
            } else {
              i += sep === CR && i + 1 < len && text.charCodeAt(i + 1) === LF ? 2 : 1;
              line += 1;
              col = 1;
              yield row;
              row = [];
            }
          }
        }
      } else {
        yield row;
        return;
      }
    } else {
      const fieldStart = i;
      while (i < len) {
        const ch = text.charCodeAt(i);
        if (ch === delimCode || ch === CR || ch === LF) {
          break;
        }
        if (ch === QUOTE && strict) {
          throw new CsvParseError(
            "Unescaped quote inside unquoted field",
            line,
            col
          );
        }
        i += 1;
        col += 1;
      }

      row.push(text.slice(fieldStart, i));

      if (i < len) {
        const sep = text.charCodeAt(i);
        if (sep === delimCode) {
          i += 1;
          col += 1;
          if (i === len) {
            row.push("");
            yield row;
            return;
          }
        } else if (sep === CR) {
          i += i + 1 < len && text.charCodeAt(i + 1) === LF ? 2 : 1;
          line += 1;
          col = 1;
          yield row;
          row = [];
        } else if (sep === LF) {
          i += 1;
          line += 1;
          col = 1;
          yield row;
          row = [];
        }
      } else {
        yield row;
        return;
      }
    }
  }

  if (row.length > 0) {
    yield row;
  }
}

/**
 * Parse a CSV document according to RFC 4180:
 * - Handles quoted fields with embedded delimiters, CRLF/LF newlines, and `""` escaped quotes.
 * - Supports CRLF (`\r\n`), LF (`\n`), and CR (`\r`) record terminators.
 * - Avoids emitting a spurious empty trailing record after a final newline.
 */
export function parseCsvRfc4180(
  input: string,
  options: ParseCsvOptions = {}
): string[][] {
  return Array.from(iterateCsvRfc4180(input, options));
}

export interface CompareCsvColumnsOptions extends CompareOptions, ParseCsvOptions {
  /** Column header name (when `hasHeader: true`) or 0-based column index in CSV A. */
  columnA: string | number;
  /** Column header name or 0-based index in CSV B. Defaults to `columnA`. */
  columnB?: string | number;
  /** Whether the first row of each CSV is a header row. Defaults to `true`. */
  hasHeader?: boolean;
}

export interface CompareCsvColumnsResult extends CompareResult {
  columnAIndex: number;
  columnBIndex: number;
  columnAName: string | null;
  columnBName: string | null;
  rowsA: number;
  rowsB: number;
}

function resolveHeaderColumn(
  firstRow: string[] | undefined,
  selector: string | number,
  hasHeader: boolean,
  label: string
): { index: number; name: string | null } {
  if (firstRow === undefined) {
    if (typeof selector === "number") {
      if (!Number.isInteger(selector) || selector < 0) {
        throw new Error(`Invalid column index ${selector} for ${label}.`);
      }
      return { index: selector, name: null };
    }
    throw new Error(`CSV ${label} is empty; cannot resolve header column "${selector}".`);
  }

  if (typeof selector === "number") {
    if (!Number.isInteger(selector) || selector < 0) {
      throw new Error(`Invalid column index ${selector} for ${label}.`);
    }
    const name = hasHeader ? (firstRow[selector]?.trim() ?? null) : null;
    return { index: selector, name };
  }

  if (!hasHeader) {
    throw new Error(
      `Column selector "${selector}" for ${label} requires hasHeader: true (or pass a 0-based index).`
    );
  }

  const trimmedHeaders = firstRow.map((h) => h.trim());
  const exactIdx = trimmedHeaders.indexOf(selector.trim());
  if (exactIdx !== -1) {
    return { index: exactIdx, name: trimmedHeaders[exactIdx] ?? selector };
  }

  const targetLower = selector.trim().toLowerCase();
  const ciIdx = trimmedHeaders.findIndex((h) => h.toLowerCase() === targetLower);
  if (ciIdx !== -1) {
    return { index: ciIdx, name: trimmedHeaders[ciIdx] ?? selector };
  }

  throw new Error(
    `Column "${selector}" not found in ${label} headers: [${trimmedHeaders.join(", ")}]`
  );
}

function prepareCsvColumnStream(
  csv: string,
  selector: string | number,
  hasHeader: boolean,
  parseOpts: ParseCsvOptions,
  label: string
): {
  columnIndex: number;
  columnName: string | null;
  getRowCount: () => number;
  values: Iterable<string>;
} {
  const iter = iterateCsvRfc4180(csv, parseOpts);
  const first = iter.next();
  const firstRow = first.done ? undefined : first.value;
  const { index, name } = resolveHeaderColumn(firstRow, selector, hasHeader, label);

  let dataRows = 0;

  const values: Iterable<string> = {
    *[Symbol.iterator]() {
      if (!hasHeader && firstRow !== undefined) {
        dataRows += 1;
        if (index < firstRow.length) {
          yield firstRow[index] ?? "";
        }
      }
      for (const row of iter) {
        dataRows += 1;
        if (index < row.length) {
          yield row[index] ?? "";
        }
      }
    }
  };

  return {
    columnIndex: index,
    columnName: name,
    getRowCount: () => dataRows,
    values
  };
}

/**
 * Stream-parse two RFC 4180 CSV inputs and diff a specific column (e.g., email or SKU)
 * across both datasets without materializing all non-target columns in memory.
 */
export function compareCsvColumns(
  csvA: string,
  csvB: string,
  options: CompareCsvColumnsOptions
): CompareCsvColumnsResult {
  const hasHeader = options.hasHeader ?? true;
  const parseOpts: ParseCsvOptions = {
    delimiter: options.delimiter,
    stripBom: options.stripBom,
    strict: options.strict
  };

  const streamA = prepareCsvColumnStream(csvA, options.columnA, hasHeader, parseOpts, "CSV A");
  const streamB = prepareCsvColumnStream(
    csvB,
    options.columnB ?? options.columnA,
    hasHeader,
    parseOpts,
    "CSV B"
  );

  const comparison = compareLists(streamA.values, streamB.values, {
    caseSensitive: options.caseSensitive,
    trim: options.trim,
    ignoreEmpty: options.ignoreEmpty
  });

  return {
    ...comparison,
    columnAIndex: streamA.columnIndex,
    columnBIndex: streamB.columnIndex,
    columnAName: streamA.columnName,
    columnBName: streamB.columnName,
    rowsA: streamA.getRowCount(),
    rowsB: streamB.getRowCount()
  };
}
