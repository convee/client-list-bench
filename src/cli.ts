#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dedupeList, splitLines } from "./dedupe.js";
import { compareLists } from "./compare.js";
import { compareCsvColumns } from "./csv-diff.js";
import { drawSecretSanta, splitRandomTeams } from "./randomizer.js";
import { cleanAndSortList, type SortOrder } from "./clean-sort.js";

const VERSION = "1.1.0";

const HELP_TEXT = `client-list-bench v${VERSION} — Zero-dependency offline list utilities (powered by https://listvaro.com)

USAGE:
  client-list-bench <command> [arguments] [options]

COMMANDS:
  dedupe [file]                   Remove duplicate lines while preserving order
    --ignore-case                 Case-insensitive deduplication
    --no-trim                     Keep leading/trailing whitespace
    --keep-empty                  Keep empty lines
    --counts                      Print "<count>\\t<item>" for each unique item
    --json                        Output structured JSON

  compare <fileA> <fileB>         Compare two line-delimited lists (set operations)
    --intersection                Print items in both A and B (default summary if none set)
    --only-a                      Print items only in A
    --only-b                      Print items only in B
    --union                       Print union of A and B
    --symmetric-diff              Print items in A or B, not both
    --ignore-case                 Case-insensitive matching
    --json                        Output full JSON result

  csv-diff <fileA> <fileB>        Diff a column across two RFC 4180 CSV files
    --col <nameOrIndex>           Column header name or 0-based index (required)
    --col-b <nameOrIndex>         Optional column selector for CSV B (defaults to --col)
    --delimiter <char>            CSV delimiter (default ",")
    --no-header                   Treat row 0 as data (use numeric --col)
    --ignore-case                 Case-insensitive comparison (recommended for emails)
    --json                        Output full JSON result

  teams [file]                    Split list into CSPRNG-shuffled balanced teams
    --count <n>                   Number of teams
    --max-size <n>                Maximum members per team
    --no-shuffle                  Keep original input order
    --json                        Output teams as JSON

  secret-santa [file]             Draw a CSPRNG Secret Santa derangement
    --exclude "A:B"               Forbid A from drawing B (repeatable)
    --mutual-exclude "A:B"        Forbid A <-> B pair (repeatable)
    --ignore-case                 Case-insensitive exclusion matching
    --json                        Output assignments as JSON

  clean [file]                    Clean, optionally dedupe, and alphabetize a text list (alias: alphabetize)
    --desc                        Sort in reverse alphabetical order (Z -> A)
    --no-sort                     Clean without changing item order
    --case-sensitive              Case-sensitive sorting and deduplication
    --no-natural                  Disable natural numeric sorting (Item 10 before Item 2)
    --dedupe                      Remove duplicate items after cleaning
    --strip-bullets               Strip leading bullets or numbering ("- ", "* ", "1. ")
    --collapse-whitespace         Collapse repeated internal spaces/tabs into one space
    --no-trim                     Keep leading/trailing whitespace
    --keep-empty                  Keep empty lines
    --json                        Output structured JSON with cleaning stats

GLOBAL OPTIONS:
  -h, --help                      Show this help message
  -v, --version                   Show CLI version
`;

function readTextInput(filePath?: string): string {
  if (filePath === undefined || filePath === "-") {
    return readFileSync(0, "utf8");
  }
  return readFileSync(filePath, "utf8");
}

function parsePair(raw: string, flag: string): [string, string] {
  const sep = raw.indexOf(":");
  if (sep <= 0 || sep === raw.length - 1) {
    throw new Error(`Invalid ${flag} pair "${raw}". Expected "Giver:Receiver".`);
  }
  return [raw.slice(0, sep).trim(), raw.slice(sep + 1).trim()];
}

function parseColumnSelector(raw: string, noHeader: boolean): string | number {
  if (noHeader || /^\d+$/.test(raw)) {
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return raw;
}

export function runCli(argv: string[]): { exitCode: number; stdout: string; stderr: string } {
  if (argv.length === 0 || argv.includes("-h") || argv.includes("--help")) {
    return { exitCode: 0, stdout: HELP_TEXT, stderr: "" };
  }

  if (argv.includes("-v") || argv.includes("--version")) {
    return { exitCode: 0, stdout: `${VERSION}\n`, stderr: "" };
  }

  const command = argv[0];
  const args = argv.slice(1);

  try {
    switch (command) {
      case "dedupe": {
        let file: string | undefined;
        let caseSensitive = true;
        let trim = true;
        let ignoreEmpty = true;
        let showCounts = false;
        let asJson = false;

        for (const arg of args) {
          if (arg === "--ignore-case") caseSensitive = false;
          else if (arg === "--no-trim") trim = false;
          else if (arg === "--keep-empty") ignoreEmpty = false;
          else if (arg === "--counts") showCounts = true;
          else if (arg === "--json") asJson = true;
          else if (arg.startsWith("-") && arg !== "-") {
            throw new Error(`Unknown option: ${arg}`);
          } else if (file === undefined) {
            file = arg;
          } else {
            throw new Error(`Unexpected extra argument: ${arg}`);
          }
        }

        const lines = splitLines(readTextInput(file));
        const result = dedupeList(lines, { caseSensitive, trim, ignoreEmpty });

        if (asJson) {
          return {
            exitCode: 0,
            stdout:
              JSON.stringify(
                {
                  unique: result.unique,
                  duplicates: result.duplicates,
                  totalInput: result.totalInput,
                  uniqueCount: result.uniqueCount,
                  duplicateCount: result.duplicateCount
                },
                null,
                2
              ) + "\n",
            stderr: ""
          };
        }

        if (showCounts) {
          const out = result.unique
            .map((item) => {
              const key = caseSensitive ? item : item.toLowerCase();
              return `${result.frequencies.get(key) ?? 1}\t${item}`;
            })
            .join("\n");
          return { exitCode: 0, stdout: out.length > 0 ? out + "\n" : "", stderr: "" };
        }

        const out = result.unique.join("\n");
        return { exitCode: 0, stdout: out.length > 0 ? out + "\n" : "", stderr: "" };
      }

      case "compare": {
        const files: string[] = [];
        let caseSensitive = true;
        let asJson = false;
        let mode: "summary" | "intersection" | "onlyA" | "onlyB" | "union" | "symmetricDiff" =
          "summary";

        for (const arg of args) {
          if (arg === "--ignore-case") caseSensitive = false;
          else if (arg === "--json") asJson = true;
          else if (arg === "--intersection") mode = "intersection";
          else if (arg === "--only-a") mode = "onlyA";
          else if (arg === "--only-b") mode = "onlyB";
          else if (arg === "--union") mode = "union";
          else if (arg === "--symmetric-diff") mode = "symmetricDiff";
          else if (arg.startsWith("-")) throw new Error(`Unknown option: ${arg}`);
          else files.push(arg);
        }

        if (files.length !== 2) {
          throw new Error("`compare` requires exactly two file paths: compare <fileA> <fileB>");
        }

        const listA = splitLines(readTextInput(files[0]));
        const listB = splitLines(readTextInput(files[1]));
        const result = compareLists(listA, listB, { caseSensitive });

        if (asJson) {
          return { exitCode: 0, stdout: JSON.stringify(result, null, 2) + "\n", stderr: "" };
        }

        if (mode !== "summary") {
          const list = result[mode];
          return {
            exitCode: 0,
            stdout: list.length > 0 ? list.join("\n") + "\n" : "",
            stderr: ""
          };
        }

        const s = result.stats;
        const summary = [
          `A unique:       ${s.uniqueACount} (input: ${s.inputACount})`,
          `B unique:       ${s.uniqueBCount} (input: ${s.inputBCount})`,
          `Intersection:   ${s.intersectionCount}`,
          `Only in A:      ${s.onlyACount}`,
          `Only in B:      ${s.onlyBCount}`,
          `Union:          ${s.unionCount}`,
          `Symmetric diff: ${s.symmetricDiffCount}`,
          `Jaccard:        ${(s.jaccardSimilarity * 100).toFixed(2)}%`
        ].join("\n");
        return { exitCode: 0, stdout: summary + "\n", stderr: "" };
      }

      case "csv-diff": {
        const files: string[] = [];
        let colA: string | undefined;
        let colB: string | undefined;
        let delimiter = ",";
        let hasHeader = true;
        let caseSensitive = true;
        let asJson = false;

        for (let i = 0; i < args.length; i += 1) {
          const arg = args[i]!;
          if (arg === "--col") {
            colA = args[++i];
          } else if (arg === "--col-b") {
            colB = args[++i];
          } else if (arg === "--delimiter") {
            delimiter = args[++i] ?? ",";
          } else if (arg === "--no-header") {
            hasHeader = false;
          } else if (arg === "--ignore-case") {
            caseSensitive = false;
          } else if (arg === "--json") {
            asJson = true;
          } else if (arg.startsWith("-")) {
            throw new Error(`Unknown option: ${arg}`);
          } else {
            files.push(arg);
          }
        }

        if (files.length !== 2) {
          throw new Error("`csv-diff` requires two CSV files: csv-diff <fileA> <fileB> --col <col>");
        }
        if (colA === undefined) {
          throw new Error("`csv-diff` requires --col <nameOrIndex>.");
        }

        const result = compareCsvColumns(
          readTextInput(files[0]),
          readTextInput(files[1]),
          {
            columnA: parseColumnSelector(colA, !hasHeader),
            columnB:
              colB !== undefined ? parseColumnSelector(colB, !hasHeader) : undefined,
            delimiter,
            hasHeader,
            caseSensitive
          }
        );

        if (asJson) {
          return { exitCode: 0, stdout: JSON.stringify(result, null, 2) + "\n", stderr: "" };
        }

        const s = result.stats;
        const summary = [
          `Column A:       ${result.columnAName ?? `#${result.columnAIndex}`} (${result.rowsA} rows)`,
          `Column B:       ${result.columnBName ?? `#${result.columnBIndex}`} (${result.rowsB} rows)`,
          `Intersection:   ${s.intersectionCount}`,
          `Only in A:      ${s.onlyACount}`,
          `Only in B:      ${s.onlyBCount}`,
          `Union:          ${s.unionCount}`,
          `Jaccard:        ${(s.jaccardSimilarity * 100).toFixed(2)}%`
        ].join("\n");
        return { exitCode: 0, stdout: summary + "\n", stderr: "" };
      }

      case "teams": {
        let file: string | undefined;
        let teamCount: number | undefined;
        let maxTeamSize: number | undefined;
        let shuffle = true;
        let asJson = false;

        for (let i = 0; i < args.length; i += 1) {
          const arg = args[i]!;
          if (arg === "--count") {
            teamCount = Number(args[++i]);
          } else if (arg === "--max-size") {
            maxTeamSize = Number(args[++i]);
          } else if (arg === "--no-shuffle") {
            shuffle = false;
          } else if (arg === "--json") {
            asJson = true;
          } else if (arg.startsWith("-") && arg !== "-") {
            throw new Error(`Unknown option: ${arg}`);
          } else if (file === undefined) {
            file = arg;
          } else {
            throw new Error(`Unexpected extra argument: ${arg}`);
          }
        }

        const items = splitLines(readTextInput(file))
          .map((s) => s.trim())
          .filter((s) => s.length > 0);

        const teams =
          teamCount !== undefined
            ? splitRandomTeams(items, { teamCount, shuffle })
            : maxTeamSize !== undefined
              ? splitRandomTeams(items, { maxTeamSize, shuffle })
              : (() => {
                  throw new Error("`teams` requires either --count <n> or --max-size <n>.");
                })();

        if (asJson) {
          return { exitCode: 0, stdout: JSON.stringify({ teams }, null, 2) + "\n", stderr: "" };
        }

        const out = teams
          .map((members, idx) => `Team ${idx + 1} (${members.length}): ${members.join(", ")}`)
          .join("\n");
        return { exitCode: 0, stdout: out.length > 0 ? out + "\n" : "", stderr: "" };
      }

      case "secret-santa": {
        let file: string | undefined;
        const exclusions: Array<[string, string]> = [];
        const mutualExclusions: Array<[string, string]> = [];
        let caseSensitive = true;
        let asJson = false;

        for (let i = 0; i < args.length; i += 1) {
          const arg = args[i]!;
          if (arg === "--exclude") {
            exclusions.push(parsePair(args[++i] ?? "", "--exclude"));
          } else if (arg === "--mutual-exclude") {
            mutualExclusions.push(parsePair(args[++i] ?? "", "--mutual-exclude"));
          } else if (arg === "--ignore-case") {
            caseSensitive = false;
          } else if (arg === "--json") {
            asJson = true;
          } else if (arg.startsWith("-") && arg !== "-") {
            throw new Error(`Unknown option: ${arg}`);
          } else if (file === undefined) {
            file = arg;
          } else {
            throw new Error(`Unexpected extra argument: ${arg}`);
          }
        }

        const participants = splitLines(readTextInput(file))
          .map((s) => s.trim())
          .filter((s) => s.length > 0);

        const assignments = drawSecretSanta(participants, {
          exclusions,
          mutualExclusions,
          caseSensitive
        });

        if (asJson) {
          return {
            exitCode: 0,
            stdout: JSON.stringify({ assignments }, null, 2) + "\n",
            stderr: ""
          };
        }

        const out = assignments.map((a) => `${a.giver} -> ${a.receiver}`).join("\n");
        return { exitCode: 0, stdout: out + "\n", stderr: "" };
      }

      case "clean":
      case "alphabetize": {
        let file: string | undefined;
        let order: SortOrder = "asc";
        let caseSensitive = false;
        let natural = true;
        let dedupe = false;
        let stripBullets = false;
        let collapseWhitespace = false;
        let trim = true;
        let ignoreEmpty = true;
        let asJson = false;

        for (const arg of args) {
          if (arg === "--desc") order = "desc";
          else if (arg === "--no-sort") order = "none";
          else if (arg === "--case-sensitive") caseSensitive = true;
          else if (arg === "--no-natural") natural = false;
          else if (arg === "--dedupe") dedupe = true;
          else if (arg === "--strip-bullets") stripBullets = true;
          else if (arg === "--collapse-whitespace") collapseWhitespace = true;
          else if (arg === "--no-trim") trim = false;
          else if (arg === "--keep-empty") ignoreEmpty = false;
          else if (arg === "--json") asJson = true;
          else if (arg.startsWith("-") && arg !== "-") {
            throw new Error(`Unknown option: ${arg}`);
          } else if (file === undefined) {
            file = arg;
          } else {
            throw new Error(`Unexpected extra argument: ${arg}`);
          }
        }

        const lines = splitLines(readTextInput(file));
        const result = cleanAndSortList(lines, {
          order,
          caseSensitive,
          natural,
          dedupe,
          stripBullets,
          collapseWhitespace,
          trim,
          ignoreEmpty
        });

        if (asJson) {
          return {
            exitCode: 0,
            stdout: JSON.stringify(result, null, 2) + "\n",
            stderr: ""
          };
        }

        const out = result.items.join("\n");
        return { exitCode: 0, stdout: out.length > 0 ? out + "\n" : "", stderr: "" };
      }

      default:
        return {
          exitCode: 1,
          stdout: "",
          stderr: `Unknown command "${command}". Run \`client-list-bench --help\` for usage.\n`
        };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { exitCode: 1, stdout: "", stderr: `Error: ${message}\n` };
  }
}

const isDirectExecution =
  typeof process !== "undefined" &&
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith("/cli.js") ||
    process.argv[1].endsWith("\\cli.js") ||
    process.argv[1].endsWith("/client-list-bench"));

if (isDirectExecution) {
  const result = runCli(process.argv.slice(2));
  if (result.stdout.length > 0) {
    process.stdout.write(result.stdout);
  }
  if (result.stderr.length > 0) {
    process.stderr.write(result.stderr);
  }
  process.exitCode = result.exitCode;
}
