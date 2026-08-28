import type { OcrPage, OcrWord, SheetData } from "@/lib/types";

const MONEY = /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{2}|\d{1,6})\s*$/i;
const DATE = /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2,4}|MM\/DD\/YYYY)\b/i;
const TOTAL = /\b(?:grand\s*)?total\b/i;
const TAX = /\b(?:tax|gst|cgst|sgst|igst|vat)\b/i;
const HEADERISH =
  /^(item|particulars?|description|desc|qty|quantity|rate|price|amt|amount|total|hsn|gst|cgst|sgst|igst|tax|disc|discount|sn|s\.?no|no\.?)$/i;
const JUNK = /^[\s|./\\:;_\-~•·'`"'=*]+$/;
const LETTERS = /[a-zA-Z]/;

export function cleanOcrText(raw: string): string {
  return raw
    .replace(/[|]/g, " ")
    .replace(/([.\-_=eE~•·])\1{3,}/g, " ")
    .replace(/(.)\1{6,}/g, "$1")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\s+([.,])/g, "$1")
    .trim();
}

function isJunkLine(line: string): boolean {
  const text = cleanOcrText(line);
  if (!text || JUNK.test(text)) return true;
  if (text.length <= 2 && !/\d/.test(text)) return true;
  const letters = (text.match(/[a-zA-Z]/g) ?? []).length;
  const digits = (text.match(/\d/g) ?? []).length;
  const noise = (text.match(/[^a-zA-Z0-9.,₹\s/-]/g) ?? []).length;
  if (letters + digits === 0) return true;
  if (text.length >= 4 && noise > letters + digits) return true;
  return false;
}

function splitDescriptionAmount(line: string): [string, string] {
  const text = cleanOcrText(line);
  const match = text.match(MONEY);
  if (!match || match.index === undefined) return [text, ""];

  const amount = match[1];
  const details = text.slice(0, match.index).replace(/[.\-_=:]+\s*$/, "").trim();
  if (!details) return [text, ""];
  return [details, amount];
}

function groupWordsIntoRows(words: OcrWord[]): OcrWord[][] {
  const usable = words
    .map((word) => ({ ...word, text: cleanOcrText(word.text) }))
    .filter((word) => word.text && word.confidence >= 40 && !JUNK.test(word.text))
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
    const threshold = Math.max(height, wordHeight) * 0.65;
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

function rowsFromWords(words: OcrWord[]): string[][] {
  return groupWordsIntoRows(words)
    .map((row) => {
      const line = row.map((word) => word.text).join(" ");
      return splitDescriptionAmount(line);
    })
    .filter(([details, amount]) => details || amount)
    .filter(([details]) => !isJunkLine(details));
}

function rowsFromLines(lines: string[]): string[][] {
  return lines
    .map(cleanOcrText)
    .filter((line) => line && !isJunkLine(line))
    .map(splitDescriptionAmount)
    .filter(([details, amount]) => details || amount);
}

function looksLikeHeader(text: string): boolean {
  return HEADERISH.test(text.trim());
}

function withHeaders(body: string[][]): string[][] {
  if (body.length === 0) return [["Details", "Amount"]];
  const first = body[0];
  if (looksLikeHeader(first[0] ?? "") || looksLikeHeader(first[1] ?? "")) {
    return [first.map((cell, i) => cell || (i === 1 ? "Amount" : "Details")), ...body.slice(1)];
  }
  return [["Details", "Amount"], ...body];
}

function pickAmount(lines: string[], test: RegExp): string {
  for (const line of [...lines].reverse()) {
    if (!test.test(line)) continue;
    const [, amount] = splitDescriptionAmount(line);
    if (amount) return amount;
  }
  return "";
}

function summaryRows(pages: OcrPage[], billRows: string[][]): string[][] {
  const lines = pages.flatMap((page) => page.lines.map(cleanOcrText)).filter(Boolean);
  const dateLine = lines.find((line) => DATE.test(line)) ?? "";
  const shop =
    billRows.find(([details]) => LETTERS.test(details) && !DATE.test(details) && !MONEY.test(details) && details.length > 2)?.[0] ??
    "";

  return [
    ["Field", "Value"],
    ["Shop", shop && !/^(cash|bill|invoice|receipt)$/i.test(shop) ? shop : ""],
    ["Date", dateLine.match(DATE)?.[1] ?? ""],
    ["Tax", pickAmount(lines, TAX)],
    ["Total", pickAmount(lines, TOTAL)],
  ];
}

export function pagesToWorkbook(pages: OcrPage[]): SheetData[] {
  const allWords = pages.flatMap((page) => page.words);
  const allLines = pages
    .flatMap((page) => page.lines)
    .map(cleanOcrText)
    .filter((line) => line && !isJunkLine(line));

  const fromWords = allWords.length >= 4 ? rowsFromWords(allWords) : [];
  const fromLines = rowsFromLines(allLines);
  const amountCount = (rows: string[][]) => rows.filter(([, amount]) => Boolean(amount)).length;
  const body =
    amountCount(fromWords) > amountCount(fromLines) ||
    (amountCount(fromWords) === amountCount(fromLines) && fromWords.length >= fromLines.length)
      ? fromWords.length
        ? fromWords
        : fromLines
      : fromLines;
  const billRows = withHeaders(body);

  const fullText: string[][] = [
    ["Line", "Text"],
    ...allLines.map((line, i) => [String(i + 1), line]),
  ];

  return [
    { name: "Bill", rows: billRows },
    { name: "Summary", rows: summaryRows(pages, billRows.slice(1)) },
    {
      name: "Full text",
      rows:
        fullText.length > 1
          ? fullText
          : [["Line", "Text"], ["1", "Nothing readable yet. Try more light, or type the bill in."]],
    },
  ];
}
