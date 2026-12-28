import ExcelJS from "exceljs";

export type SheetTable = { headers: string[]; rows: string[][] };

const cellText = (value: ExcelJS.CellValue): string => {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value).trim();
  }
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") return value.text.trim();
    if ("result" in value) return cellText(value.result as ExcelJS.CellValue);
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((p) => p.text).join("").trim();
    }
    if ("hyperlink" in value && "text" in value) return String(value.text ?? "").trim();
  }
  return String(value).trim();
};

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some((c) => c)) rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c)) rows.push(row);
  return rows;
}

function tableFromMatrix(matrix: string[][]): SheetTable {
  const headerRow = matrix[0];
  if (!headerRow) throw new Error("The file has no header row.");
  const headers = headerRow.map((h) => h.trim());
  if (!headers.some(Boolean)) throw new Error("The file has no header row.");
  return { headers, rows: matrix.slice(1) };
}

async function parseXlsx(buffer: Buffer): Promise<SheetTable> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("The workbook has no sheet.");
  const matrix: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values: string[] = [];
    const count = Math.max(row.cellCount, sheet.columnCount);
    for (let i = 1; i <= count; i++) values.push(cellText(row.getCell(i).value));
    if (values.some((c) => c)) matrix.push(values);
  });
  return tableFromMatrix(matrix);
}

export async function parseSpreadsheet(filename: string, buffer: Buffer): Promise<SheetTable> {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".csv") || looksLikeCsv(buffer, lower)) {
    return tableFromMatrix(parseCsv(buffer.toString("utf8")));
  }
  if (lower.endsWith(".xlsx") || buffer.subarray(0, 2).toString() === "PK") {
    try {
      return await parseXlsx(buffer);
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : "Could not read that Excel file.");
    }
  }
  throw new Error("Upload an .xlsx or .csv file.");
}

function looksLikeCsv(buffer: Buffer, lower: string): boolean {
  if (lower.endsWith(".xlsx")) return false;
  const sample = buffer.subarray(0, 200).toString("utf8");
  return sample.includes(",") && !sample.includes("\u0000");
}
