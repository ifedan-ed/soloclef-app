// A Data Table's workbook (.xlsx) read on the phone, for a read-only grid
// with sheet tabs, as the website reads it in the browser
// (the website's features/file-viewers/parse-workbook.ts, with exceljs): no
// server involved. The same view: each worksheet in the workbook's order,
// its first MAX_DISPLAY_ROWS rows (the rest: "Showing the first 500 rows"),
// as many columns as its widest row with a value, and each cell's text as
// exceljs and the web's cellText give it: shared and inline strings (rich
// text joined), booleans as TRUE/FALSE, errors as written, a formula's
// cached result, numbers and dates through SheetJS's SSF with the cell's
// number format (the web's own formatter, the same version), a merged range's
// text in its first cell only. A file over MAX_VIEWER_BYTES is not read.
// The web also reads each column's set width to size its grid; the app sizes
// columns from their text, within GRID_MIN_COLUMN..GRID_MAX_COLUMN.
// Where the web prints "[object Object]" (a cell filled from a shared
// formula, a formula whose result is an error, rich text in a link) the app
// shows the result, the error or the words instead.
//
// The workbook is a zip of XML: unzipped with fflate, the few parts read
// here with small patterns (the files a spreadsheet program or openpyxl
// writes). tests/web/workbook.test.ts parses workbooks made by
// exceljs with the web's own parseWorkbook and with this, and compares them.
// docs/limits.md, "Studio".
import { unzipSync } from "fflate";
import * as SSF from "ssf";

/** At most this many rows of a sheet are drawn: 500, the web's (the file itself has them all). docs/limits.md, "Studio". */
export const MAX_DISPLAY_ROWS = 500;
/** A workbook over 15 MB is not read on the phone: the web's preview limit. docs/limits.md, "Studio". */
export const MAX_VIEWER_BYTES = 15 * 1024 * 1024;

export type CellView = { text: string };
export type SheetView = { name: string; cells: CellView[][]; truncated: boolean };
export type WorkbookView = { sheets: SheetView[] };

export class ParseWorkbookError extends Error {
  constructor(
    readonly code: "oversize" | "corrupt",
    message: string,
  ) {
    super(message);
    this.name = "ParseWorkbookError";
  }
}

/** exceljs's built-in number formats (lib/xlsx/defaultnumformats.js), the ones with one code. */
const DEFAULT_NUM_FORMATS: Record<number, string> = {
  0: "General", 1: "0", 2: "0.00", 3: "#,##0", 4: "#,##0.00", 9: "0%", 10: "0.00%", 11: "0.00E+00", 12: "# ?/?", 13: "# ??/??",
  14: "mm-dd-yy", 15: "d-mmm-yy", 16: "d-mmm", 17: "mmm-yy", 18: "h:mm AM/PM", 19: "h:mm:ss AM/PM", 20: "h:mm", 21: "h:mm:ss", 22: 'm/d/yy "h":mm',
  37: "#,##0 ;(#,##0)", 38: "#,##0 ;[Red](#,##0)", 39: "#,##0.00 ;(#,##0.00)", 40: "#,##0.00 ;[Red](#,##0.00)", 45: "mm:ss", 46: "[h]:mm:ss", 47: "mmss.0", 48: "##0.0E+0", 49: "@",
};

/** exceljs's utils.isDateFmt: a format with date or time parts, outside quotes and brackets. */
export function isDateFmt(fmt: string | undefined): boolean {
  if (!fmt) return false;
  return /[ymdhMsb]+/.test(fmt.replace(/\[[^\]]*]/g, "").replace(/"[^"]*"/g, ""));
}

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITY[e.toLowerCase()] ?? m;
  });
}

function attrs(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of text.matchAll(/([\w:]+)="([^"]*)"/g)) out[m[1]] = decode(m[2]);
  return out;
}

/** Every <t> text in a run of rich text or a plain string, phonetic guides left out. */
function textOf(xml: string): { text: string; rich: boolean } {
  const plain = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  const parts = [...plain.matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)].map((m) => decode(m[1] ?? ""));
  return { text: parts.join(""), rich: /<r\b/.test(plain) };
}

/** "B12" → [12, 2]. */
function cellRef(ref: string): [number, number] | null {
  const m = /^([A-Z]+)(\d+)$/i.exec(ref);
  if (!m) return null;
  let col = 0;
  for (const ch of m[1].toUpperCase()) col = col * 26 + (ch.charCodeAt(0) - 64);
  return [Number(m[2]), col];
}

type Raw =
  | { kind: "empty" }
  | { kind: "string"; text: string; rich: boolean }
  | { kind: "number"; value: number }
  | { kind: "boolean"; value: boolean }
  | { kind: "error"; value: string }
  | { kind: "formula"; result: Raw | undefined };

type Cell = { raw: Raw; numFmt: string | undefined; link: boolean; hasValue: boolean };

function formatNumber(value: number, numFmt: string | undefined, date1904: boolean): string {
  if (isDateFmt(numFmt)) {
    // exceljs turns it into a Date (to the millisecond) and the web counts it back to a serial day.
    const ms = Math.round((value - 25569 + (date1904 ? 1462 : 0)) * 86_400_000);
    const serial = ms / 86_400_000 + 25569;
    try {
      return SSF.format(numFmt || "yyyy-mm-dd", serial);
    } catch {
      return new Date(ms).toISOString().slice(0, 10);
    }
  }
  try {
    return SSF.format(numFmt || "General", value);
  } catch {
    return String(value);
  }
}

/** The web's cellText (parse-workbook.ts), on what exceljs makes of the cell. */
function cellText(cell: Cell | undefined, date1904: boolean): string {
  if (!cell) return "";
  const { raw, numFmt } = cell;
  if (cell.link) {
    // A hyperlink: exceljs keeps the cell's value as the link's text, which the web prints as it is.
    const value = raw.kind === "formula" ? raw.result : raw;
    if (!value || value.kind === "empty") return "";
    // (Rich text in a link is "[object Object]" on the web; its words here.)
    if (value.kind === "string") return value.text;
    if (value.kind === "number") return String(value.value);
    if (value.kind === "boolean") return String(value.value);
    return value.kind === "error" ? value.value : "";
  }
  switch (raw.kind) {
    case "empty":
      return "";
    case "string":
      return raw.text;
    case "boolean":
      return raw.value ? "TRUE" : "FALSE";
    case "error":
      return raw.value;
    case "number":
      return formatNumber(raw.value, numFmt, date1904);
    case "formula": {
      // (The web prints "[object Object]" for a cell filled from a shared formula, whose exceljs value has no
      // formula of its own, and for a formula whose result is an error: the app shows the result and the error.)
      const result = raw.result;
      if (!result || result.kind === "empty") return "";
      // A date-formatted number becomes a Date, which is kept whatever it is.
      if (result.kind === "number" && isDateFmt(numFmt)) return formatNumber(result.value, numFmt, date1904);
      // exceljs's formula value keeps only a result that is truthy: 0, FALSE and "" show nothing.
      if (result.kind === "string") return result.text;
      if (result.kind === "boolean") return result.value ? "TRUE" : "";
      if (result.kind === "number") return result.value ? formatNumber(result.value, numFmt, date1904) : "";
      if (result.kind === "error") return result.value;
      return "";
    }
  }
}

function read(files: Record<string, Uint8Array>, path: string): string | null {
  const bytes = files[path];
  return bytes ? new TextDecoder("utf-8").decode(bytes) : null;
}

/** A path inside the zip from a relationship's target, relative to the part that names it. */
function resolve(base: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = base.split("/").slice(0, -1);
  for (const piece of target.split("/")) {
    if (piece === "..") parts.pop();
    else if (piece !== ".") parts.push(piece);
  }
  return parts.join("/");
}

function relsOf(files: Record<string, Uint8Array>, part: string): Record<string, string> {
  const dir = part.split("/").slice(0, -1).join("/");
  const name = part.split("/").pop();
  const xml = read(files, `${dir ? `${dir}/` : ""}_rels/${name}.rels`) ?? "";
  const out: Record<string, string> = {};
  for (const m of xml.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const a = attrs(m[1]);
    if (a.Id && a.Target) out[a.Id] = a.TargetMode === "External" ? a.Target : resolve(part, a.Target);
  }
  return out;
}

function parseSheet(xml: string, shared: { text: string; rich: boolean }[], numFmtOf: (s: number) => string | undefined, links: Set<string>, date1904: boolean): { cells: CellView[][]; truncated: boolean } {
  const rows = new Map<number, Map<number, Cell>>();
  let rowCount = 0;
  let lastRow = 0;
  const data = /<sheetData\b[^>]*?(?:\/>|>([\s\S]*?)<\/sheetData>)/.exec(xml)?.[1] ?? "";
  for (const rm of data.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const ra = attrs(rm[1]);
    const r = ra.r ? Number(ra.r) : lastRow + 1;
    lastRow = r;
    rowCount = Math.max(rowCount, r);
    const cells = new Map<number, Cell>();
    let lastCol = 0;
    for (const cm of (rm[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ca = attrs(cm[1]);
      const at = ca.r ? cellRef(ca.r) : null;
      const col = at ? at[1] : lastCol + 1;
      lastCol = col;
      const body = cm[2] ?? "";
      const t = ca.t;
      const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1];
      const formula = /<f\b/.test(body);
      const value = (): Raw => {
        if (t === "inlineStr") {
          const is = /<is\b[^>]*>([\s\S]*?)<\/is>/.exec(body)?.[1];
          return is === undefined ? { kind: "empty" } : { kind: "string", ...textOf(is) };
        }
        if (v === undefined) return { kind: "empty" };
        if (t === "s") return shared[parseInt(v, 10)] ? { kind: "string", ...shared[parseInt(v, 10)] } : { kind: "empty" };
        if (t === "str") return { kind: "string", text: decode(v), rich: false };
        if (t === "b") return { kind: "boolean", value: parseInt(v, 10) !== 0 };
        if (t === "e") return { kind: "error", value: decode(v) };
        return { kind: "number", value: parseFloat(v) };
      };
      let raw: Raw;
      if (formula) {
        // A formula's cached result, typed as exceljs types it.
        const result: Raw | undefined = v === undefined || v === "" ? undefined : t === "str" ? { kind: "string", text: decode(v), rich: false } : t === "b" ? { kind: "boolean", value: parseInt(v, 10) !== 0 } : t === "e" ? { kind: "error", value: v } : { kind: "number", value: parseFloat(v) };
        raw = { kind: "formula", result };
      } else raw = value();
      const s = ca.s ? parseInt(ca.s, 10) : 0;
      // exceljs's Row.hasValues: any cell but a styled one with nothing in it (an unstyled empty <c> is a "Merge" cell, which counts).
      const present = formula || v !== undefined || (t === "inlineStr" && /<is\b/.test(body));
      cells.set(col, { raw, numFmt: s ? numFmtOf(s) : undefined, link: links.has(`${r}:${col}`), hasValue: present || !s });
    }
    rows.set(r, cells);
  }
  // A merged range shows its value once, in its first cell, as a spreadsheet does (a title merged
  // across A1:K1 was shown eleven times). The other cells stay exceljs's "Merge" cells, which count
  // as values for their rows and columns, so the grid keeps its shape.
  const mergeXml = /<mergeCells\b[^>]*>([\s\S]*?)<\/mergeCells>/.exec(xml)?.[1] ?? "";
  for (const mm of mergeXml.matchAll(/<mergeCell\b([^>]*?)\/?>/g)) {
    const [from, to] = (attrs(mm[1]).ref ?? "").split(":");
    const a = from ? cellRef(from) : null;
    const b = to ? cellRef(to) : null;
    if (!a || !b) continue;
    for (let r = a[0]; r <= b[0]; r += 1) {
      for (let c = a[1]; c <= b[1]; c += 1) {
        if (r === a[0] && c === a[1]) continue;
        if (!rows.has(r)) rows.set(r, new Map());
        rowCount = Math.max(rowCount, r);
        const row = rows.get(r)!;
        // A merged cell is exceljs's "Merge" type, which counts as a value for its row.
        row.set(c, { raw: { kind: "empty" }, numFmt: undefined, link: false, hasValue: true });
      }
    }
  }
  // exceljs: columns, the widest row that has a value (its last cell, empty or not); rows, the last one there is.
  let colCount = 0;
  for (const row of rows.values()) {
    if (![...row.values()].some((cell) => cell.hasValue)) continue;
    colCount = Math.max(colCount, ...row.keys());
  }
  const shown = Math.min(rowCount, MAX_DISPLAY_ROWS);
  const cells: CellView[][] = [];
  for (let r = 1; r <= shown; r += 1) {
    const row = rows.get(r);
    const out: CellView[] = [];
    for (let c = 1; c <= colCount; c += 1) out.push({ text: cellText(row?.get(c), date1904) });
    cells.push(out);
  }
  return { cells, truncated: rowCount > MAX_DISPLAY_ROWS };
}

/** The workbook's sheets as the web's grid shows them. Throws ParseWorkbookError. */
export function parseWorkbook(bytes: Uint8Array): WorkbookView {
  if (bytes.byteLength > MAX_VIEWER_BYTES) {
    throw new ParseWorkbookError("oversize", `Workbook is ${(bytes.byteLength / (1024 * 1024)).toFixed(1)} MB; preview limit is ${MAX_VIEWER_BYTES / (1024 * 1024)} MB`);
  }
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new ParseWorkbookError("corrupt", "This workbook could not be opened");
  }
  const rootRels = read(files, "_rels/.rels") ?? "";
  const officeDoc = [...rootRels.matchAll(/<Relationship\b([^>]*?)\/?>/g)].map((m) => attrs(m[1])).find((a) => /officeDocument$/.test(a.Type ?? ""))?.Target;
  const workbookPath = officeDoc ? resolve("", officeDoc) : "xl/workbook.xml";
  const workbook = read(files, workbookPath);
  if (!workbook) throw new ParseWorkbookError("corrupt", "This workbook could not be opened");
  const rels = relsOf(files, workbookPath);
  const date1904 = /<workbookPr\b[^>]*\bdate1904="(1|true)"/i.test(workbook);

  // Shared strings and number formats, through the workbook's relationships.
  const relTypes: Record<string, string> = {};
  const relsXml = read(files, `${workbookPath.split("/").slice(0, -1).join("/")}/_rels/${workbookPath.split("/").pop()}.rels`) ?? "";
  for (const m of relsXml.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const a = attrs(m[1]);
    if (a.Id && a.Type) relTypes[a.Id] = a.Type;
  }
  const partOf = (suffix: string) => Object.entries(relTypes).find(([, type]) => type.endsWith(suffix))?.[0];
  const sharedPath = partOf("/sharedStrings") ? rels[partOf("/sharedStrings")!] : "xl/sharedStrings.xml";
  const stylesPath = partOf("/styles") ? rels[partOf("/styles")!] : "xl/styles.xml";
  const shared = [...(read(files, sharedPath) ?? "").matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => textOf(m[1] ?? ""));
  const styles = read(files, stylesPath) ?? "";
  const custom: Record<number, string> = {};
  for (const m of styles.matchAll(/<numFmt\b([^>]*?)\/?>/g)) {
    const a = attrs(m[1]);
    if (a.numFmtId && a.formatCode !== undefined) custom[Number(a.numFmtId)] = a.formatCode;
  }
  const xfs = [...(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1] ?? "").matchAll(/<xf\b([^>]*?)(?:\/>|>)/g)].map((m) => Number(attrs(m[1]).numFmtId ?? 0));
  const numFmtOf = (s: number) => {
    const id = xfs[s];
    return id ? (custom[id] ?? DEFAULT_NUM_FORMATS[id]) : undefined;
  };

  const sheets: SheetView[] = [];
  for (const m of workbook.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const a = attrs(m[1]);
    const path = rels[a["r:id"] ?? ""];
    const xml = path ? read(files, path) : null;
    if (!xml || !/<worksheet\b/.test(xml)) continue;
    const sheetRels = relsOf(files, path!);
    const links = new Set<string>();
    for (const h of (/<hyperlinks\b[^>]*>([\s\S]*?)<\/hyperlinks>/.exec(xml)?.[1] ?? "").matchAll(/<hyperlink\b([^>]*?)\/?>/g)) {
      const ha = attrs(h[1]);
      const at = ha.ref ? cellRef(ha.ref.split(":")[0]) : null;
      if (at && ha["r:id"] && sheetRels[ha["r:id"]]) links.add(`${at[0]}:${at[1]}`);
    }
    sheets.push({ name: a.name ?? `Sheet${sheets.length + 1}`, ...parseSheet(xml, shared, numFmtOf, links, date1904) });
  }
  if (!sheets.length) throw new ParseWorkbookError("corrupt", "This workbook has no worksheets");
  return { sheets };
}

/** A column's letters, as the web's grid heads them: 0 → A, 26 → AA. */
export function columnLabel(index: number): string {
  let n = index;
  let label = "";
  while (n >= 0) {
    label = String.fromCharCode((n % 26) + 65) + label;
    n = Math.floor(n / 26) - 1;
  }
  return label;
}
