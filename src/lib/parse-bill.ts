import type { OcrPage, OcrWord, SheetData } from "@/lib/types";

const AMOUNT = /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*$/i;
const DATE = /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2,4})\b/;
const TOTAL = /\b(?:grand\s*)?total\b/i;
const QTY = /\b(?:qty|quantity|nos?|pcs?)\b/i;
const HEADERISH = /^(item|particulars?|description|desc|qty|quantity|rate|price|amt|amount|total|hsn|gst|cgst|sgst|igst|tax|disc|discount|sn|s\.?no|no\.?)$/i;

function looksLikeHeader(text: string): boolean {
  return HEADERISH.test(text.trim());
}

function groupWordsIntoRows(words: OcrWord[]): OcrWord[][] {
  const usable = words
    .filter((word) => word.text.trim() && word.confidence >= 25)
    .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);

  if (usable.length === 0) return [];

  const rows: OcrWord[][] = [];
  let current: OcrWord[] = [usable[0]];
  let band = (usable[0].y0 + usable[0].y1) / 2;
  let height = Math.max(usable[0].y1 - usable[0].y0, 14);

  for (let i = 1; i < usable.length; i += 1) {
    const word = usable[i];
    const mid = (word.y0 + word.y1) / 2;
    const wordHeight = Math.max(word.y1 - word.y0, 14);
    const threshold = Math.max(height, wordHeight) * 0.7;
    if (Math.abs(mid - band) <= threshold) {
      current.push(word);
      band = (band * current.length + mid) / (current.length + 1);
      height = (height + wordHeight) / 2;
    } else {
      rows.push(current.sort((a, b) => a.x0 - b.x0));
      current = [word];
      band = mid;
      height = wordHeight;
    }
  }
  rows.push(current.sort((a, b) => a.x0 - b.x0));
  return rows;
}

function splitRowIntoCells(row: OcrWord[]): string[] {
  if (row.length === 0) return [];
  const gaps: number[] = [];
  for (let i = 1; i < row.length; i += 1) {
    gaps.push(row[i].x0 - row[i - 1].x1);
  }
  const medianGap = gaps.length
    ? [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)]
    : 12;
  const splitAt = Math.max(medianGap * 2.4, 22);

  const cells: string[] = [row[0].text];
  for (let i = 1; i < row.length; i += 1) {
    const gap = row[i].x0 - row[i - 1].x1;
    if (gap > splitAt) {
      cells.push(row[i].text);
    } else {
      cells[cells.length - 1] = `${cells[cells.length - 1]} ${row[i].text}`.trim();
    }
  }
  return cells;
}

function normalizeGrid(rows: string[][]): string[][] {
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  return rows.map((row) => {
    const next = row.map((cell) => cell.trim());
    while (next.length < width) next.push("");
    return next;
  });
}

function inferHeaders(grid: string[][]): string[][] {
  if (grid.length === 0) return grid;
  const first = grid[0];
  const headerHits = first.filter((cell) => looksLikeHeader(cell)).length;
  if (headerHits >= Math.max(1, Math.ceil(first.length / 3))) {
    return [first.map((cell, i) => cell || `Column ${i + 1}`), ...grid.slice(1)];
  }

  const hasAmounts = grid.some((row) => AMOUNT.test(row[row.length - 1] ?? ""));
  if (first.length <= 2 && hasAmounts) {
    return [["Details", "Amount"], ...grid];
  }

  return [
    first.map((_, i) => {
      if (i === 0) return "Details";
      if (i === first.length - 1) return "Amount";
      return `Column ${i + 1}`;
    }),
    ...grid,
  ];
}

function linesToSheet(lines: string[]): string[][] {
  const body = lines
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((line) => {
      const amount = line.match(AMOUNT);
      if (amount && line.length - amount[0].length > 2) {
        return [line.slice(0, line.length - amount[0].length).trim(), amount[1]];
      }
      return [line, ""];
    });

  return body.length ? [["Details", "Amount"], ...body] : [["Details", "Amount"]];
}

function pickField(lines: string[], test: RegExp): string {
  for (const line of lines) {
    if (test.test(line)) {
      return line.replace(test, "").replace(/^[:\-\s]+/, "").trim() || line;
    }
  }
  return "";
}

function summaryRows(pages: OcrPage[]): string[][] {
  const lines = pages.flatMap((page) => page.lines);
  const dateLine = lines.find((line) => DATE.test(line)) ?? "";
  const totalLine = [...lines].reverse().find((line) => TOTAL.test(line)) ?? "";
  const qtyHint = lines.find((line) => QTY.test(line)) ?? "";

  const rows: string[][] = [
    ["Field", "Value"],
    ["Date", dateLine.match(DATE)?.[1] ?? ""],
    ["Total", totalLine.match(AMOUNT)?.[1] ?? pickField(lines, TOTAL)],
  ];
  if (qtyHint) rows.push(["Notes", qtyHint]);
  return rows;
}

export function pagesToWorkbook(pages: OcrPage[]): SheetData[] {
  const allWords = pages.flatMap((page) => page.words);
  const allLines = pages.flatMap((page) => page.lines).filter((line) => line.trim());

  let billRows: string[][];
  if (allWords.length >= 6) {
    const clustered = groupWordsIntoRows(allWords).map(splitRowIntoCells).filter((row) => row.some(Boolean));
    billRows = inferHeaders(normalizeGrid(clustered));
  } else {
    billRows = linesToSheet(allLines);
  }

  const fullText: string[][] = [["Line", "Text"], ...allLines.map((line, i) => [String(i + 1), line])];
  if (fullText.length === 1) {
    const fallback = pages.map((page) => page.text.trim()).filter(Boolean).join("\n");
    fallback.split(/\n/).forEach((line, i) => {
      if (line.trim()) fullText.push([String(i + 1), line.trim()]);
    });
  }

  return [
    { name: "Bill", rows: billRows },
    { name: "Summary", rows: summaryRows(pages) },
    { name: "Full text", rows: fullText.length > 1 ? fullText : [["Line", "Text"], ["1", "Nothing readable yet. Try more light, or type the bill in."]] },
  ];
}
