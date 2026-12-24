import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCli } from "../src/cli.js";

describe("CLI commands", () => {
  let workDir: string;

  beforeEach(() => {
    workDir = mkdtempSync(join(tmpdir(), "client-list-bench-"));
  });

  afterEach(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  it("prints help and version", () => {
    expect(runCli(["--help"]).exitCode).toBe(0);
    expect(runCli(["--version"]).stdout.trim()).toBe("1.1.0");
  });

  it("runs dedupe with --ignore-case and --counts", () => {
    const file = join(workDir, "emails.txt");
    writeFileSync(file, "Alice@test.com\nbob@test.com\nalice@test.com\n");

    const res = runCli(["dedupe", file, "--ignore-case", "--counts"]);
    expect(res.exitCode).toBe(0);
    expect(res.stdout).toBe("2\tAlice@test.com\n1\tbob@test.com\n");
  });

  it("runs compare and csv-diff", () => {
    const fileA = join(workDir, "a.txt");
    const fileB = join(workDir, "b.txt");
    writeFileSync(fileA, "SKU-1\nSKU-2\nSKU-3\n");
    writeFileSync(fileB, "SKU-2\nSKU-4\n");

    const onlyA = runCli(["compare", fileA, fileB, "--only-a"]);
    expect(onlyA.exitCode).toBe(0);
    expect(onlyA.stdout).toBe("SKU-1\nSKU-3\n");

    const csvA = join(workDir, "a.csv");
    const csvB = join(workDir, "b.csv");
    writeFileSync(csvA, 'id,email\n1,"Alice@Test.com"\n2,bob@test.com\n');
    writeFileSync(csvB, "email\nalice@test.com\ncarol@test.com\n");

    const csvRes = runCli(["csv-diff", csvA, csvB, "--col", "email", "--ignore-case", "--json"]);
    expect(csvRes.exitCode).toBe(0);
    const parsed = JSON.parse(csvRes.stdout) as {
      intersection: string[];
      onlyA: string[];
      onlyB: string[];
    };
    expect(parsed.intersection).toEqual(["Alice@Test.com"]);
    expect(parsed.onlyA).toEqual(["bob@test.com"]);
    expect(parsed.onlyB).toEqual(["carol@test.com"]);
  });

  it("runs teams and secret-santa", () => {
    const names = join(workDir, "names.txt");
    writeFileSync(names, "Alice\nBob\nCarol\nDave\n");

    const teamsRes = runCli(["teams", names, "--count", "2", "--json"]);
    expect(teamsRes.exitCode).toBe(0);
    const teamsJson = JSON.parse(teamsRes.stdout) as { teams: string[][] };
    expect(teamsJson.teams).toHaveLength(2);
    expect(teamsJson.teams.flat().sort()).toEqual(["Alice", "Bob", "Carol", "Dave"]);

    const santaRes = runCli([
      "secret-santa",
      names,
      "--mutual-exclude",
      "Alice:Bob",
      "--json"
    ]);
    expect(santaRes.exitCode).toBe(0);
    const santaJson = JSON.parse(santaRes.stdout) as {
      assignments: Array<{ giver: string; receiver: string }>;
    };
    expect(santaJson.assignments).toHaveLength(4);
    for (const pair of santaJson.assignments) {
      expect(pair.giver).not.toBe(pair.receiver);
      expect(
        (pair.giver === "Alice" && pair.receiver === "Bob") ||
          (pair.giver === "Bob" && pair.receiver === "Alice")
      ).toBe(false);
    }
  });

  it("runs clean / alphabetize command with bullet stripping and deduplication", () => {
    const file = join(workDir, "raw.txt");
    writeFileSync(file, "-  Task 10\n1. task 2\n* Task 1\n- task 2\n\n");

    const res = runCli(["clean", file, "--strip-bullets", "--dedupe"]);
    expect(res.exitCode).toBe(0);
    expect(res.stdout).toBe("Task 1\ntask 2\nTask 10\n");

    const descRes = runCli(["alphabetize", file, "--strip-bullets", "--dedupe", "--desc", "--json"]);
    expect(descRes.exitCode).toBe(0);
    const parsed = JSON.parse(descRes.stdout) as { items: string[]; duplicatesRemoved: number };
    expect(parsed.items).toEqual(["Task 10", "task 2", "Task 1"]);
    expect(parsed.duplicatesRemoved).toBe(1);
  });
});
