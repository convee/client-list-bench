import { describe, expect, it } from "vitest";
import { compareCsvColumns, CsvParseError, parseCsvRfc4180 } from "../src/index.js";

describe("parseCsvRfc4180", () => {
  it("parses quoted delimiters, escaped double quotes, and multiline fields", () => {
    const csv = [
      'id,email,company,notes',
      '1,alice@example.com,"Acme, Inc.","Line 1\nLine ""2""\r\nLine 3"',
      '2,"bob+tag@example.com","Beta ""Quoted"" LLC",""',
      ""
    ].join("\r\n");

    const rows = parseCsvRfc4180(csv);
    expect(rows).toEqual([
      ["id", "email", "company", "notes"],
      ["1", "alice@example.com", "Acme, Inc.", 'Line 1\nLine "2"\r\nLine 3'],
      ["2", "bob+tag@example.com", 'Beta "Quoted" LLC', ""]
    ]);
  });

  it("strips UTF-8 BOM, supports custom delimiters, and handles trailing empty fields", () => {
    const csv = "\uFEFFa;b;c\n1;2;\n3;;";
    expect(parseCsvRfc4180(csv, { delimiter: ";" })).toEqual([
      ["a", "b", "c"],
      ["1", "2", ""],
      ["3", "", ""]
    ]);
  });

  it("returns empty array for empty input", () => {
    expect(parseCsvRfc4180("")).toEqual([]);
  });

  it("throws CsvParseError in strict mode on malformed quotes", () => {
    expect(() => parseCsvRfc4180('a,"unterminated')).toThrowError(CsvParseError);
    expect(() => parseCsvRfc4180('a,b"c,d')).toThrowError(CsvParseError);
    expect(() => parseCsvRfc4180('"hello"world,b')).toThrowError(CsvParseError);
  });

  it("allows lenient parsing when strict: false", () => {
    const rows = parseCsvRfc4180('a,b"c\n"hi"x,y', { strict: false });
    expect(rows).toEqual([
      ["a", 'b"c'],
      ["hix", "y"]
    ]);
  });
});

describe("compareCsvColumns", () => {
  it("diffs email columns across two RFC 4180 CSVs with quoted commas & multiline notes", () => {
    const crmCsv = [
      'id,email,notes',
      '1,"Alice@Example.com","VIP, North America\nRenewed"',
      '2,bob@example.com,"Standard"',
      '3,carol@example.com,"Quote ""test"""'
    ].join("\r\n");

    const newsletterCsv = [
      'subscriber_email,status',
      'alice@example.com,active',
      'dave@example.com,active'
    ].join("\n");

    const res = compareCsvColumns(crmCsv, newsletterCsv, {
      columnA: "email",
      columnB: "subscriber_email",
      caseSensitive: false
    });

    expect(res.columnAIndex).toBe(1);
    expect(res.columnBIndex).toBe(0);
    expect(res.rowsA).toBe(3);
    expect(res.rowsB).toBe(2);
    expect(res.intersection).toEqual(["Alice@Example.com"]);
    expect(res.onlyA).toEqual(["bob@example.com", "carol@example.com"]);
    expect(res.onlyB).toEqual(["dave@example.com"]);
  });

  it("supports headerless CSV comparison by 0-based column index", () => {
    const a = "SKU-1,10\nSKU-2,20";
    const b = "SKU-2,25\nSKU-3,30";
    const res = compareCsvColumns(a, b, { columnA: 0, hasHeader: false });
    expect(res.intersection).toEqual(["SKU-2"]);
    expect(res.onlyA).toEqual(["SKU-1"]);
    expect(res.onlyB).toEqual(["SKU-3"]);
  });

  it("throws a clear error when header column is missing", () => {
    expect(() =>
      compareCsvColumns("id,sku\n1,A", "id,sku\n1,A", { columnA: "email" })
    ).toThrow(/not found/i);
  });
});
