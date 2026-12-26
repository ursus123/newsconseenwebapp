import { MAX_BYTES } from "./etlLimits.js";
import { validateRows } from "./etl.js";

export async function parseExtractFile(file, sheet) {
  if (file.size > MAX_BYTES) throw Error("File exceeds 32 MB.");
  if (/\.json$/i.test(file.name)) {
    const obj = JSON.parse(await file.text());
    return validateRows(
      Array.isArray(obj) ? obj : (obj?.results ?? obj?.data ?? obj?.items),
    );
  }
  const csv = /\.csv$/i.test(file.name);
  if (!csv && !/\.xlsx?$/i.test(file.name))
    throw Error("Choose CSV, Excel or JSON.");
  const { read, utils } = await import("xlsx");
  const book = csv
    ? read(await file.text(), { type: "string", raw: true, cellHTML: false })
    : read(await file.arrayBuffer(), { type: "array", cellHTML: false });
  const name = (!csv && sheet?.trim()) || book.SheetNames[0];
  if (!Object.hasOwn(book.Sheets, name))
    throw Error("Choose a worksheet from " + book.SheetNames.join(", "));
  return validateRows(utils.sheet_to_json(book.Sheets[name], { defval: null }));
}
export function publicUrl(value, base) {
  const url = new URL(value, base);
  if (url.protocol !== "https:" || url.username || url.password)
    throw Error("Use a public HTTPS URL.");
  url.hash = "";
  return url;
}
