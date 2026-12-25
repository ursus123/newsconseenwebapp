import { MAX_BYTES, MAX_ROWS } from "./etlLimits.js";

export async function readBytes(response) {
  if (Number(response.headers.get("Content-Length")) > MAX_BYTES)
    throw Error("Response exceeds 32 MB.");
  const reader = response.body?.getReader();
  if (!reader) throw Error("Empty download.");
  let size = 0;
  const chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((size += value.byteLength) > MAX_BYTES) {
      await reader.cancel();
      throw Error("Response exceeds 32 MB.");
    }
    chunks.push(value);
  }
  if (!size) throw Error("Empty download.");
  return new Blob(chunks);
}

export async function identifyFile(blob, format, mime, filename) {
  const prefix = new Uint8Array(await blob.slice(0, 1024).arrayBuffer());
  const sample = new TextDecoder().decode(prefix).trimStart();
  const zip =
    prefix[0] === 80 && prefix[1] === 75 && prefix[2] === 3 && prefix[3] === 4;
  const binary =
    prefix[0] === 208 &&
    prefix[1] === 207 &&
    prefix[2] === 17 &&
    prefix[3] === 224;
  const book = zip || binary;
  if (!book && (/json/i.test(mime) || /^[\[{]/.test(sample))) {
    if (format === "auto") return null;
    throw Error(
      "Received JSON instead of a file. Check the endpoint or choose JSON.",
    );
  }
  if (
    !book &&
    (/html/i.test(mime) || sample.startsWith("<") || prefix.includes(0))
  )
    throw Error(
      "Expected a CSV, TSV or Excel download. Check for an HTML page or unsupported file.",
    );
  if (format !== "auto" && (format === "excel") !== book)
    throw Error("Response does not match the selected format.");
  const safe =
    filename
      .replace(/[^a-zA-Z0-9_.-]/g, "_")
      .replace(/^\.+/, "")
      .slice(-128) || "download";
  const ext = zip
    ? "xlsx"
    : binary
      ? "xls"
      : format === "tsv" ||
          (format === "auto" &&
            (/\.(tsv|tab)$/i.test(safe) ||
              /tab-separated/i.test(mime) ||
              sample.split(/\r?\n/)[0].includes("\t")))
        ? "tsv"
        : "csv";
  const name = safe.toLowerCase().endsWith("." + ext) ? safe : safe + "." + ext;
  const sha256 = Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  return { blob, name, ext, sha256, book, originalName: safe };
}

export async function importFile(file, settings = {}) {
  const { blob, book, ext } = file;
  const { read, utils } = await import("xlsx");
  const header = Number(settings.header || 1);
  const first = Number(settings.first || header + 1);
  const last = Number(settings.last || Math.min(1048576, first + MAX_ROWS));
  if (
    ![header, first, last].every(
      (n) => Number.isInteger(n) && n > 0 && n <= 1048576,
    ) ||
    header >= first ||
    first > last
  )
    throw Error(
      "Choose a header row before the first data row, then an equal or later last row.",
    );
  const opts = { cellHTML: false, cellFormula: false };
  let workbook;
  if (book) {
    workbook = read(await blob.arrayBuffer(), {
      ...opts,
      type: "array",
      sheets: settings.sheet || 0,
    });
  } else {
    const text = new TextDecoder(settings.encoding || "utf-8", {
      fatal: true,
    }).decode(await blob.arrayBuffer());
    const FS = settings.delimiter || (ext === "tsv" ? "\t" : undefined);
    if (!text.trim() || text.trimStart().startsWith("<"))
      throw Error("No delimited data found.");
    workbook = read(text, { ...opts, type: "string", raw: true, FS });
  }
  const sheets = workbook.SheetNames;
  const selected = (book && settings.sheet) || sheets[0];
  if (!Object.hasOwn(workbook.Sheets, selected))
    throw Error(
      "Worksheet unavailable. Choose a worksheet from " +
        sheets.join(", ") +
        ".",
    );
  const sheet = workbook.Sheets[selected];
  if (!sheet["!ref"]) throw Error("Empty sheet. Choose a different worksheet.");
  const range = utils.decode_range(sheet["!ref"]);
  const lastColumn = range.e.c;
  if (lastColumn >= 250)
    throw Error("This file exceeds 250 columns. Choose a narrower source.");
  if (
    !book &&
    !lastColumn &&
    !(settings.delimiter || /\.(csv|tsv)$/i.test(file.originalName || ""))
  )
    throw Error(
      "No delimiter detected. Choose a delimiter or check the file URL.",
    );
  const headings = [],
    used = new Set(["__proto__", "prototype", "constructor"]);
  for (let c = 0; c <= lastColumn; c++) {
    const base =
      String(sheet[utils.encode_cell({ r: header - 1, c })]?.v ?? "").trim() ||
      "column_" + (c + 1);
    let name = base;
    for (let i = 2; used.has(name); i++) name = base + "_" + i;
    used.add(name);
    headings.push(name);
  }
  const end = Math.min(range.e.r + 1, last);
  const rows = [];
  for (let r = first - 1; r < end && rows.length <= MAX_ROWS; r++) {
    const entries = headings.map((name, c) => [
      name,
      sheet[utils.encode_cell({ r, c })]?.v ?? null,
    ]);
    if (entries.some(([, v]) => v !== null && v !== ""))
      rows.push(Object.fromEntries(entries));
  }
  if (!rows.length)
    throw Error("No rows in this selection. Check the sheet and row numbers.");
  const overflow =
    rows.length > MAX_ROWS || (!settings.last && range.e.r + 1 > last);
  return {
    data: rows,
    file: {
      ...file,
      sheets,
      selected,
      headings,
      overflow,
      headerRow: header,
      firstRow: first,
      lastRow: end,
    },
  };
}

export async function parsePart(part, settings) {
  try {
    const parsed = await importFile(part.file, settings);
    return {
      ...part,
      ...parsed,
      fileError: parsed.file.overflow
        ? "Over 50,000 rows. Set a smaller range to continue."
        : null,
    };
  } catch (err) {
    let sheets = [];
    if (part.file.book) {
      try {
        const { read } = await import("xlsx");
        sheets = read(await part.file.blob.arrayBuffer(), {
          type: "array",
          bookSheets: true,
        }).SheetNames;
      } catch {
        throw Error(
          "Unable to open the Excel workbook. Check the format or encryption.",
        );
      }
    }
    return {
      ...part,
      data: [],
      file: { ...part.file, sheets },
      fileError: err.message,
    };
  }
}
export async function reparse(result, settings) {
  if (!result.responses) return parsePart(result, settings);
  const responses = [];
  for (const part of result.responses)
    responses.push(await parsePart(part, settings));
  return { ...responses[0], responses };
}
export function saveOriginal(file) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file.blob);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
