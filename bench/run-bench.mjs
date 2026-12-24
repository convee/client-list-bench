#!/usr/bin/env node
import os from "node:os";
import { performance } from "node:perf_hooks";
import {
  dedupeList,
  compareLists,
  compareCsvColumns,
  shuffleCsprng
} from "../dist/index.js";

function parseArgs(argv) {
  let sizes = [10_000, 100_000, 500_000];
  let runs = 3;
  let json = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--sizes" && argv[i + 1]) {
      sizes = argv[++i]
        .split(",")
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
    } else if (arg === "--runs" && argv[i + 1]) {
      runs = Math.max(1, Number(argv[++i]));
    } else if (arg === "--json") {
      json = true;
    }
  }
  return { sizes, runs, json };
}

function buildDedupeDataset(n) {
  const uniquePool = Math.max(1, Math.floor(n * 0.7));
  const items = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const id = i % uniquePool;
    items[i] =
      i % 5 === 0
        ? `  USER_${id}@example.com  `
        : `user_${id}@example.com`;
  }
  return items;
}

function buildCompareDatasets(n) {
  const overlap = Math.floor(n * 0.5);
  const listA = new Array(n);
  const listB = new Array(n);
  for (let i = 0; i < n; i += 1) {
    listA[i] = `SKU-${String(i).padStart(7, "0")}`;
    listB[i] =
      i < overlap
        ? `SKU-${String(i).padStart(7, "0")}`
        : `SKU-${String(n + i).padStart(7, "0")}`;
  }
  return { listA, listB };
}

function buildCsvDatasets(n) {
  const overlap = Math.floor(n * 0.5);
  const rowsA = new Array(n + 1);
  const rowsB = new Array(n + 1);
  rowsA[0] = "id,email,company,note";
  rowsB[0] = "id,email,company,note";
  for (let i = 0; i < n; i += 1) {
    rowsA[i + 1] = `${i},customer_${i}@acme.test,"Acme, Inc.","Tier ""A"""`;
    const bId = i < overlap ? i : n + i;
    rowsB[i + 1] = `${i},customer_${bId}@acme.test,"Beta, LLC","Tier ""B"""`;
  }
  return { csvA: rowsA.join("\r\n"), csvB: rowsB.join("\r\n") };
}

function buildShuffleDataset(n) {
  const items = new Array(n);
  for (let i = 0; i < n; i += 1) {
    items[i] = `item_${i}`;
  }
  return items;
}

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function measure(fn, runs) {
  // Warmup
  fn();

  const timesMs = [];
  let maxHeapDeltaBytes = 0;

  for (let r = 0; r < runs; r += 1) {
    if (typeof globalThis.gc === "function") {
      globalThis.gc();
    }
    const heapBefore = process.memoryUsage().heapUsed;
    const t0 = performance.now();
    const out = fn();
    const t1 = performance.now();
    const heapAfter = process.memoryUsage().heapUsed;
    // Prevent dead-code elimination
    if (!out) {
      throw new Error("Unexpected empty benchmark output");
    }
    timesMs.push(t1 - t0);
    const delta = Math.max(0, heapAfter - heapBefore);
    if (delta > maxHeapDeltaBytes) {
      maxHeapDeltaBytes = delta;
    }
  }

  return {
    medianMs: median(timesMs),
    minMs: Math.min(...timesMs),
    maxMs: Math.max(...timesMs),
    heapDeltaMb: maxHeapDeltaBytes / (1024 * 1024)
  };
}

function formatRows(n) {
  return n >= 1000 ? `${n / 1000}k` : String(n);
}

function main() {
  const { sizes, runs, json } = parseArgs(process.argv.slice(2));
  const envInfo = {
    node: process.version,
    platform: `${os.platform()} ${os.arch()}`,
    cpu: os.cpus()[0]?.model ?? "unknown",
    cpuCores: os.cpus().length,
    totalMemGb: Number((os.totalmem() / 1024 ** 3).toFixed(1)),
    runsPerCase: runs
  };

  const results = [];

  for (const n of sizes) {
    let dedupeStat;
    {
      const dedupeInput = buildDedupeDataset(n);
      dedupeStat = measure(
        () => dedupeList(dedupeInput, { caseSensitive: false, trim: true }),
        runs
      );
    }

    let compareStat;
    {
      const { listA, listB } = buildCompareDatasets(n);
      compareStat = measure(
        () => compareLists(listA, listB, { caseSensitive: true }),
        runs
      );
    }

    let csvStat;
    {
      const { csvA, csvB } = buildCsvDatasets(n);
      csvStat = measure(
        () =>
          compareCsvColumns(csvA, csvB, {
            columnA: "email",
            caseSensitive: false
          }),
        runs
      );
    }

    let shuffleStat;
    {
      const shuffleInput = buildShuffleDataset(n);
      shuffleStat = measure(() => shuffleCsprng(shuffleInput), runs);
    }

    results.push({
      rows: n,
      label: formatRows(n),
      dedupe: {
        ...dedupeStat,
        rowsPerSec: Math.round(n / (dedupeStat.medianMs / 1000))
      },
      compare: {
        ...compareStat,
        rowsPerSec: Math.round((n * 2) / (compareStat.medianMs / 1000))
      },
      csvDiff: {
        ...csvStat,
        rowsPerSec: Math.round((n * 2) / (csvStat.medianMs / 1000))
      },
      shuffle: {
        ...shuffleStat,
        rowsPerSec: Math.round(n / (shuffleStat.medianMs / 1000))
      }
    });
  }

  if (json) {
    console.log(JSON.stringify({ env: envInfo, results }, null, 2));
    return;
  }

  console.log(
    `client-list-bench | Node ${envInfo.node} | ${envInfo.platform} | ${envInfo.cpu} (${envInfo.cpuCores} cores, ${envInfo.totalMemGb} GB RAM) | median of ${runs} run(s)\n`
  );
  console.log(
    "| Dataset Size | `dedupeList` (case-insensitive) | `compareLists` (A vs B) | `compareCsvColumns` (RFC 4180 A vs B) | `shuffleCsprng` (Fisher-Yates) |"
  );
  console.log("|---:|---:|---:|---:|---:|");

  for (const row of results) {
    const fmt = (s) =>
      `${s.medianMs.toFixed(1)} ms (${s.heapDeltaMb.toFixed(1)} MB Δ)`;
    console.log(
      `| **${row.label} rows** | ${fmt(row.dedupe)} | ${fmt(row.compare)} | ${fmt(row.csvDiff)} | ${fmt(row.shuffle)} |`
    );
  }
}

main();
