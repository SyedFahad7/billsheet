import type { OcrPage, OcrWord, SheetData } from "@/lib/types";

const DATE =
  /\b(\d{1,2}[\/\-.\s]+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\/\-.\s]+\d{2,4}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2,4}|MM\/DD\/YYYY)\b/i;
const GSTIN = /\b(\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9])\b/i;
const INVOICE_NO = /\binvoice\s*(?:no\.?|number|#)\s*:?\s*([A-Z0-9][A-Z0-9\/-]*)/i;
const MONEY_TOKEN =
  /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2})+,\d{3}(?:\.\d{1,2})?|\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{2})/gi;
const HEADERISH =
  /^(item|particulars?|description|desc|qty|quantity|rate|price|amt|amount|total|hsn|gst|cgst|sgst|igst|tax|disc|discount|sr\.?|s\.?no|no\.?)$/i;
const JUNK = /^[\s|./\\:;_\-~•·'`"'=*<>@]+$/;
const LOGO_ONLY =
  /^(apple|samsung|mi|oneplus|google|oppo|huawei|vivo|nokia|asus|sony|honor|oreo|phone shop|slogan here)$/i;
const SKIP_LINE =
  /\b(terms and conditions|certified that|authorised signatory|authorized signatory|pay using upi|original for recipient|goods once sold|subject to .{0,20} jurisdiction|e\s*&\s*o\.?\s*e|slogan here|get all your desired|huge discounts|easy emi|for go gst|phone shop)\b/i;

export function cleanOcrText(raw: string): string {
  return raw
    .replace(/[|<>]/g, " ")
    .replace(/([.\-_=eE~•·])\1{3,}/g, " ")
    .replace(/(.)\1{6,}/g, "$1")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\s+([.,])/g, "$1")
    .trim();
}

export function extractMoney(text: string): string[] {
  return [...text.matchAll(new RegExp(MONEY_TOKEN.source, "gi"))].map((match) => match[1]);
}

export function moneyValue(text: string): number {
  const trimmed = text.replace(/[₹\s]/g, "");
  const lastDot = trimmed.lastIndexOf(".");
  const lastComma = trimmed.lastIndexOf(",");
  const normalized =
    lastDot > lastComma ? trimmed.replace(/,/g, "") : trimmed.replace(/\./g, "").replace(",", ".");
  const value = Number(normalized);
  return Number.isFinite(value) ? value : 0;
}

function isJunkLine(line: string): boolean {
  const text = cleanOcrText(line);
  if (!text || JUNK.test(text) || LOGO_ONLY.test(text)) return true;
  if (text.length <= 2 && !/\d/.test(text)) return true;
  const letters = (text.match(/[a-zA-Z]/g) ?? []).length;
  const digits = (text.match(/\d/g) ?? []).length;
  const noise = (text.match(/[^a-zA-Z0-9.,₹\s/-]/g) ?? []).length;
  if (letters + digits === 0) return true;
  if (text.length >= 4 && noise > letters + digits) return true;
  return false;
}

function looksLikeGst(text: string): boolean {
  return /gstin|tax invoice|hsn|igst|cgst|sgst|place of supply|taxable value/i.test(text);
}

function parseGstItem(line: string): string[] | null {
  const text = cleanOcrText(line).replace(/[!]+/g, " ");
  const serial = text.match(/^(\d{1,3})[.)\s]+/);
  if (!serial) return null;
  if (SKIP_LINE.test(text)) return null;

  const hsn = text.match(/\b(\d{4,8})\b/);
  const monies = extractMoney(text);
  if (monies.length < 2) return null;

  let name = text.slice(serial[0].length);
  if (hsn) name = name.replace(hsn[0], " ");
  for (const amount of monies) name = name.replace(amount, " ");
  name = name
    .replace(/\b(?:NOS?|PCS|QTY|SAC)\b/gi, " ")
    .replace(/\(\s*IMEI[^)]*\)/gi, " ")
    .replace(/\bIMEI\s*\d+\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (name.length < 3 || LOGO_ONLY.test(name)) return null;

  const qty =
    text.match(/\b(\d+(?:\.\d+)?)\s*(?:NOS?|PCS)\b/i)?.[1] ??
    (hsn ? text.match(new RegExp(`${hsn[1]}\\s+(\\d+)(?:\\s|$)`))?.[1] : undefined) ??
    "1";

  const percent = monies.find((amount) => {
    const value = moneyValue(amount);
    return value > 0 && value <= 40 && /^\d{1,2}\.\d{2}$/.test(amount);
  });
  const rest = monies
    .filter((amount) => amount !== percent)
    .map((amount) => ({ amount, value: moneyValue(amount) }))
    .sort((a, b) => a.value - b.value);
  if (rest.length === 0) return null;

  const total = rest[rest.length - 1];
  const rate = rest.find((item) => item.value >= 50) ?? rest[0];
  const expectedGst = percent ? (rate.value * moneyValue(percent)) / 100 : 0;
  const gstAmt =
    rest.find((item) => item !== total && item !== rate && Math.abs(item.value - expectedGst) < Math.max(2, expectedGst * 0.05))
      ?.amount ??
    rest.find((item) => item !== total && item !== rate)?.amount ??
    "";

  return [serial[1], name, hsn?.[1] ?? "", qty, rate.amount, rate.amount, percent ?? "", gstAmt, total.amount];
}

function pickField(lines: string[], test: RegExp): string {
  for (const line of lines) {
    if (test.test(line)) {
      return line.replace(test, "").replace(/^[:\-\s]+/, "").trim();
    }
  }
  return "";
}

function cleanShop(raw: string): string {
  return raw
    .replace(/^[^A-Za-z]+/, "")
    .replace(/\b(apple|samsung|mi|oneplus|google|oppo|huawei|vivo|nokia|asus|sony|honor|oreo)\b/gi, "")
    .replace(/[^A-Za-z0-9&.'\s-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function invoiceSummary(lines: string[], text: string, items: string[][]): string[][] {
  const shop =
    cleanShop(lines.find((line) => /\b(shop|store|mart|traders|enterprises|mobile)\b/i.test(line) && !SKIP_LINE.test(line)) ?? "") ||
    cleanShop(lines.find((line) => /[A-Za-z]{4,}/.test(line) && !SKIP_LINE.test(line) && !DATE.test(line)) ?? "");

  const date =
    text.match(DATE)?.[1] ??
    lines.find((line) => DATE.test(line))?.match(DATE)?.[1] ??
    "";

  const allMoney = extractMoney(text);
  const afterTax = lines.find((line) => /after\s*tax|grand\s*total|total amount after/i.test(line));
  const labeledTotal = afterTax ? extractMoney(afterTax).at(-1) : "";
  const largest = [...allMoney].sort((a, b) => moneyValue(b) - moneyValue(a))[0] ?? "";
  const itemTotal = items.reduce((sum, row) => sum + moneyValue(row[8] ?? ""), 0);
  const total =
    labeledTotal && moneyValue(labeledTotal) >= itemTotal * 0.5
      ? labeledTotal
      : largest && moneyValue(largest) >= itemTotal * 0.5
        ? largest
        : itemTotal
          ? itemTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
          : "";

  const taxLine = lines.find((line) => /\b(?:total\s*tax|add\s*:?\s*igst|igst|cgst)\b/i.test(line) && extractMoney(line).length);
  const tax = taxLine ? extractMoney(taxLine).at(-1) ?? "" : items.reduce((sum, row) => sum + moneyValue(row[7] ?? ""), 0)
    ? items
        .reduce((sum, row) => sum + moneyValue(row[7] ?? ""), 0)
        .toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "";

  const customer = pickField(lines, /^\s*name\s*:?\s*/i);
  const place = pickField(lines, /place of supply\s*:?\s*/i);

  return [
    ["Field", "Value"],
    ["Shop", shop],
    ["GSTIN", text.match(GSTIN)?.[1] ?? ""],
    ["Invoice no.", text.match(INVOICE_NO)?.[1] ?? ""],
    ["Date", date],
    ["Customer", customer && !/invoice|gstin|phone/i.test(customer) ? customer : ""],
    ["Place of supply", place],
    ["Tax", tax],
    ["Total", total],
  ];
}

const GST_HEADERS = ["Sr", "Product", "HSN", "Qty", "Rate", "Taxable", "GST %", "GST Amt", "Total"];

function groupWordRows(words: OcrWord[]): OcrWord[][] {
  const usable = words
    .map((word) => ({ ...word, text: cleanOcrText(word.text) }))
    .filter((word) => word.text && !JUNK.test(word.text) && !LOGO_ONLY.test(word.text))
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

function readableName(text: string): boolean {
  const letters = (text.match(/[A-Za-z]/g) ?? []).length;
  const noise = (text.match(/[^A-Za-z0-9.,₹\s/-]/g) ?? []).length;
  return letters >= 3 && letters > noise;
}

function receiptRowsFromWords(words: OcrWord[]): string[][] {
  const body = groupWordRows(words)
    .map((row) => {
      const rightEdge = Math.max(...row.map((word) => word.x1));
      const cut = rightEdge * 0.58;
      const left = row.filter((word) => (word.x0 + word.x1) / 2 < cut);
      const right = row.filter((word) => (word.x0 + word.x1) / 2 >= cut);
      const leftText = cleanOcrText(left.map((word) => word.text).join(" ")).replace(/[.\-_=]{2,}/g, " ").trim();
      const rightText = right.map((word) => word.text).join(" ");
      const amount = extractMoney(rightText).at(-1) ?? extractMoney(`${leftText} ${rightText}`).at(-1) ?? "";
      let details = leftText.replace(amount, "").trim();
      if (!readableName(details)) {
        details = left
          .filter((word) => word.confidence >= 55 && /[A-Za-z]{3,}/.test(word.text))
          .map((word) => word.text)
          .join(" ");
      }
      return [details, amount];
    })
    .filter(([details, amount]) => (details && !isJunkLine(details)) || amount);

  return body.length ? [["Details", "Amount"], ...body] : [["Details", "Amount"]];
}

function rowQuality(rows: string[][]): number {
  return rows.filter(([details, amount]) => Boolean(amount) && readableName(details ?? "")).length;
}

function receiptRows(lines: string[]): string[][] {
  const body = lines
    .filter((line) => !SKIP_LINE.test(line) && !LOGO_ONLY.test(line))
    .map((line) => {
      const monies = extractMoney(line);
      if (monies.length === 0) return [line, ""];
      const amount = monies[monies.length - 1];
      const details = line.replace(amount, "").replace(/[.\-_=:]+\s*$/, "").trim();
      return [details || line, amount];
    })
    .filter(([details]) => details && !isJunkLine(details));

  if (body.length === 0) return [["Details", "Amount"]];
  const first = body[0];
  if (HEADERISH.test(first[0] ?? "") || HEADERISH.test(first[1] ?? "")) {
    return [first.map((cell, i) => cell || (i === 1 ? "Amount" : "Details")), ...body.slice(1)];
  }
  return [["Details", "Amount"], ...body];
}

function receiptSummary(lines: string[], text: string, billRows: string[][]): string[][] {
  const date = text.match(DATE)?.[1] ?? "";
  const shop = cleanShop(
    billRows.find(([details]) => /shop|store|mart|traders/i.test(details))?.[0] ??
      billRows.find(([details]) => /[A-Za-z]{4,}/.test(details) && !DATE.test(details))?.[0] ??
      "",
  );
  const afterTax = lines.find((line) => /after\s*tax|grand\s*total|total amount/i.test(line));
  const totalFromSheet = billRows.find(([details]) => /^total\b/i.test(details ?? ""))?.[1];
  const taxFromSheet = billRows.find(([details]) => /^(tax|gst)\b/i.test(details ?? ""))?.[1];
  const total =
    totalFromSheet ||
    (afterTax ? extractMoney(afterTax).at(-1) : undefined) ||
    [...extractMoney(text)].sort((a, b) => moneyValue(b) - moneyValue(a))[0] ||
    "";
  const taxLine = lines.find((line) => /\b(?:total\s*tax|tax|gst|igst|cgst)\b/i.test(line) && extractMoney(line).length);
  return [
    ["Field", "Value"],
    ["Shop", shop],
    ["Invoice no.", text.match(INVOICE_NO)?.[1] ?? ""],
    ["Date", date],
    ["Tax", taxFromSheet || (taxLine ? extractMoney(taxLine).at(-1) ?? "" : "")],
    ["Total", total],
  ];
}

function groupWordsIntoRows(words: OcrWord[]): string[] {
  return groupWordRows(words)
    .map((row) => row.map((word) => word.text).join(" "))
    .map(cleanOcrText)
    .filter(Boolean);
}

function collectLines(pages: OcrPage[]): string[] {
  const fromOcr = pages.flatMap((page) => page.lines).map(cleanOcrText).filter((line) => line && !isJunkLine(line));
  const fromWords = groupWordsIntoRows(pages.flatMap((page) => page.words));
  const merged = [...fromOcr];
  for (const line of fromWords) {
    if (!merged.some((existing) => existing.includes(line) || line.includes(existing))) {
      merged.push(line);
    }
  }
  return merged;
}

export function pagesToWorkbook(pages: OcrPage[]): SheetData[] {
  const text = pages.map((page) => page.text).join("\n");
  const lines = collectLines(pages);
  const items = lines.map(parseGstItem).filter((row): row is string[] => Boolean(row));
  const uniqueItems = items.filter((row, index, all) => all.findIndex((other) => other[1] === row[1] && other[8] === row[8]) === index);

  const gst = looksLikeGst(text) || uniqueItems.length >= 1;
  const spatial = receiptRowsFromWords(pages.flatMap((page) => page.words));
  const linear = receiptRows(lines);
  const billRows =
    gst && uniqueItems.length
      ? [GST_HEADERS, ...uniqueItems]
      : rowQuality(spatial) >= rowQuality(linear)
        ? spatial
        : linear;
  const summary = gst
    ? invoiceSummary(lines, text, uniqueItems)
    : receiptSummary(lines, text, billRows.slice(1));

  const fullText: string[][] = [
    ["Line", "Text"],
    ...lines.filter((line) => !SKIP_LINE.test(line)).map((line, i) => [String(i + 1), line]),
  ];

  return [
    { name: "Bill", rows: billRows },
    { name: "Summary", rows: summary },
    {
      name: "Full text",
      rows: fullText.length > 1 ? fullText : [["Line", "Text"], ["1", "Nothing readable yet. Try more light, or type the bill in."]],
    },
  ];
}
