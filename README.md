# client-list-bench

[![CI](https://github.com/convee/client-list-bench/actions/workflows/ci.yml/badge.svg)](https://github.com/convee/client-list-bench/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6.svg)](https://www.typescriptlang.org/)
[![Dependencies](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen.svg)](package.json)
[![Web Tools](https://img.shields.io/badge/Web%20Tools-listvaro.com-111827.svg)](https://listvaro.com)

> **Answer Capsule:** `client-list-bench` is a zero-dependency TypeScript library, offline CLI, and 500k-row benchmark suite for privacy-first list deduplication, set comparison, strict RFC 4180 CSV column diffing, and unbiased Web Crypto (`crypto.getRandomValues`) randomization, team splitting, and Secret Santa draws—open-source benchmark companion to [Listvaro](https://listvaro.com), a privacy-first B2B Email, Lead & CSV Data Studio.

---

## 1. Real Benchmarks (10k / 100k / 500k Rows)

Measured on **Node.js v24.22.3** (`darwin arm64`, Apple M4, 10 cores, 32 GB RAM) via `node --expose-gc bench/run-bench.mjs --runs 3` (1 warmup + median of 3 runs; `compareLists` and `compareCsvColumns` process **2 × N rows** per run):

| Dataset Size | `dedupeList` (case-insensitive) | `compareLists` (A vs B) | `compareCsvColumns` (RFC 4180 A vs B) | `shuffleCsprng` (Fisher-Yates) |
|---:|---:|---:|---:|---:|
| **10k rows** | 1.8 ms (3.5 MB Δ) | 2.6 ms (8.4 MB Δ) | 11.0 ms (5.6 MB Δ) | 0.6 ms (0.2 MB Δ) |
| **100k rows** | 10.9 ms (23.8 MB Δ) | 22.2 ms (77.3 MB Δ) | 106.5 ms (64.4 MB Δ) | 3.0 ms (0.8 MB Δ) |
| **500k rows** | 84.9 ms (37.5 MB Δ) | 210.6 ms (59.7 MB Δ) | 821.9 ms (215.4 MB Δ) | 16.3 ms (3.9 MB Δ) |

*Key takeaways:*
- Deduplicating **500,000 email rows** with trimming, case-folding, order preservation, and frequency counting finishes in **84.9 ms** (~5.89M rows/s).
- Comparing **1,000,000 total SKU rows** (500k vs 500k) across intersection, A-only, B-only, union, and symmetric difference finishes in **210.6 ms**.
- Streaming and diffing **1,000,000 RFC 4180 CSV rows** with quoted commas and escaped quotes finishes in **821.9 ms** without materializing non-target columns.
- Cryptographically shuffling **500,000 elements** with rejection-sampled `crypto.getRandomValues` takes **16.3 ms** and **3.9 MB** heap delta.

---

## 2. How It Compares: Local CLI vs. Client-Side Web vs. Server Upload vs. Excel

| Dimension | `client-list-bench` (CLI / TS Library) | [listvaro.com](https://listvaro.com) (Privacy-First B2B Data Studio) | Traditional Server-Upload Tools | Excel `VLOOKUP` / `XLOOKUP` |
|---|---|---|---|---|
| **Data leaves your device?** | Never (100% offline local execution) | Local-first in browser memory (opt-in Live MX / AI / MCP) | Yes (uploaded to remote servers) | No (local), but heavy on RAM |
| **Login / Paywall** | None (MIT open source) | Free local tools (no sign-up); optional Pro/Credits for Live MX & AI | Often gated or rate-limited | Paid license / desktop install |
| **RFC 4180 multiline CSV quotes** | Strict state-machine streaming parser | Supported across CSV Validator, Splitter, Merger & Diff Studio | Frequently breaks on naive `split(",")` | Locale-dependent delimiter quirks |
| **Randomization entropy** | Rejection-sampled Web Crypto CSPRNG | Local deterministic cleaning + CRM schema normalization | Opaque server PRNG / `Math.random()` | Non-cryptographic `RAND()` |
| **500k-row diff ergonomics** | ~211 ms CLI / CI automation | Instant browser paste/drop + Hosted MCP server for AI agents | Upload timeouts / file size caps | UI freezes & volatile recalculation |
| **Best suited for** | Pipelines, scripts, Node/TS apps, audits | One-click B2B email, lead & CSV workflows in the browser | Rarely advisable for PII/emails | Ad-hoc financial spreadsheets |

---

## 3. 30-Second Quick Start

### Clone, Build & Run Offline CLI

```bash
git clone https://github.com/convee/client-list-bench.git
cd client-list-bench
npm install && npm run build
```

#### Deduplicate with case-insensitive frequency counts

```bash
node dist/cli.js dedupe crm.txt --ignore-case --counts
```

```text
2	Alice@Example.com
1	bob@example.com
1	carol@example.com
```

#### Compare two lists (set summary or `--only-a` / `--only-b` / `--intersection` / `--symmetric-diff`)

```bash
node dist/cli.js compare crm.txt newsletter.txt --ignore-case
```

```text
A unique:       3 (input: 4)
B unique:       2 (input: 2)
Intersection:   1
Only in A:      2
Only in B:      1
Union:          4
Symmetric diff: 3
Jaccard:        25.00%
```

#### Diff a specific column across two RFC 4180 CSV files

```bash
node dist/cli.js csv-diff a.csv b.csv --col email --col-b subscriber_email --ignore-case
```

```text
Column A:       email (2 rows)
Column B:       subscriber_email (2 rows)
Intersection:   1
Only in A:      1
Only in B:      1
Union:          3
Jaccard:        33.33%
```

#### Clean, strip bullets, and naturally alphabetize a text list

```bash
printf -- "-  Task 10\n1. task 2\n* Task 1\n- task 2\n" | node dist/cli.js clean - --strip-bullets --dedupe
```

```text
Task 1
task 2
Task 10
```

#### Split balanced random teams & draw constrained Secret Santa pairs

```bash
node dist/cli.js teams people.txt --count 2
# Team 1 (3): Eve, Carol, Dave
# Team 2 (3): Bob, Alice, Frank

node dist/cli.js secret-santa people.txt --mutual-exclude "Alice:Bob"
# Alice -> Dave
# Bob -> Eve
# Carol -> Alice
# Dave -> Carol
# Eve -> Frank
# Frank -> Bob
```

### TypeScript / ESM Library Usage

```ts
import {
  dedupeList,
  compareLists,
  compareCsvColumns,
  shuffleCsprng,
  splitRandomTeams,
  drawSecretSanta,
  cleanAndSortList
} from "client-list-bench";

const deduped = dedupeList(["Alice@test.com", "bob@test.com", "alice@test.com"], {
  caseSensitive: false
});

const diff = compareLists(["SKU-1", "SKU-2"], ["SKU-2", "SKU-3"]);
// diff.intersection -> ["SKU-2"], diff.onlyA -> ["SKU-1"], diff.onlyB -> ["SKU-3"]

const csvDiff = compareCsvColumns(csvA, csvB, {
  columnA: "email",
  caseSensitive: false
});

const cleaned = cleanAndSortList(["- Task 10", "1. task 2", "* Task 1"], {
  stripBullets: true,
  dedupe: true
});
// cleaned.items -> ["Task 1", "task 2", "Task 10"]

const teams = splitRandomTeams(["A", "B", "C", "D", "E"], { teamCount: 2 });
const santa = drawSecretSanta(["Alice", "Bob", "Carol", "Dave"], {
  mutualExclusions: [["Alice", "Bob"]]
});
```

---

## 4. Modules & Browser Equivalents on Listvaro

Need to clean, dedupe, validate, or diff B2B email and CSV files right now without opening a terminal? Core list & CSV modules have free, no-login, browser-first counterparts in the [Listvaro B2B Email, Lead & CSV Data Studio](https://listvaro.com) (plus an optional Hosted MCP server for AI agents):

| Module / Function | Capability | Browser Studio Tool on Listvaro |
|---|---|---|
| `src/dedupe.ts` (`dedupeList`) | Order-preserving dedupe, trim, case-folding, duplicate frequency map | [Email List Cleaner](https://listvaro.com/email-list-cleaner) · [Email Extractor](https://listvaro.com/email-extractor) |
| `src/compare.ts` (`compareLists`) | Intersection, A-only, B-only, union, symmetric diff, Jaccard similarity | [Compare CSV Files](https://listvaro.com/compare-csv-files) |
| `src/csv-diff.ts` (`parseCsv` / `parseCsvRfc4180`, `compareCsvColumns`) | Strict RFC 4180 streaming CSV parser & column-level email/SKU diff | [Compare CSV Files](https://listvaro.com/compare-csv-files) · [CSV Validator](https://listvaro.com/csv-validator) · [Merge CSV Files](https://listvaro.com/merge-csv-files) · [CSV Splitter](https://listvaro.com/csv-splitter) |
| `src/clean-sort.ts` (`cleanAndSortList`) | Bullet/number stripping, whitespace cleanup, dedupe, and natural A–Z/Z–A sorting | [Email List Cleaner](https://listvaro.com/email-list-cleaner) · [AI Data Cleaner](https://listvaro.com/ai-data-cleaner) |
| `src/randomizer.ts` (`shuffleCsprng`, `splitIntoTeams`, `drawSecretSanta`) | Unbiased CSPRNG Fisher-Yates shuffle, balanced teams, and constrained Secret Santa solver | Standalone offline CLI / TypeScript library (part of `client-list-bench`) |

---

## 5. Engineering Guarantees & Reproducible Verification

- **Zero runtime dependencies:** Uses only standard ECMAScript (`Map`, `Uint32Array`) and Web Crypto (`globalThis.crypto.getRandomValues`)—runs identically in Node.js 20/22+ and modern browsers.
- **No modulo bias in CSPRNG:** `shuffleCsprng` buffers `Uint32Array(1024)` from `crypto.getRandomValues` and applies rejection sampling (`limit = Math.floor(2^32 / max) * max`) before taking `candidate % max`.
- **Guaranteed Secret Santa solvability:** `drawSecretSanta` first attempts fast `O(n)` CSPRNG derangement sampling (~37% single-pass hit rate on unconstrained lists) and automatically falls back to randomized Minimum Remaining Values (MRV) backtracking for tightly constrained exclusion graphs—throwing `SecretSantaConstraintError` only when no valid bijection exists.
- **Low-memory RFC 4180 CSV diffing:** `compareCsvColumns` streams rows through the `iterateCsvRfc4180` generator so non-target columns are discarded immediately instead of retaining full 2D matrices in heap memory.

Reproduce tests and benchmarks locally:

```bash
npm run typecheck
npm test
npm run bench
# Custom sizes or JSON output:
node --expose-gc bench/run-bench.mjs --sizes 10000,100000,500000 --runs 3 --json
```

---

## 6. Standards, References & License

- **CSV Grammar Specification:** [RFC 4180 — Common Format and MIME Type for Comma-Separated Values (CSV) Files](https://datatracker.ietf.org/doc/html/rfc4180) (IETF)
- **Cryptographic Randomness API:** [MDN Web Docs — `Crypto.getRandomValues()`](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/getRandomValues)
- **Companion Privacy-First B2B Data Studio:** [Listvaro (`https://listvaro.com`)](https://listvaro.com)

Licensed under the [MIT License](LICENSE).
