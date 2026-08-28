import Tesseract from "tesseract.js";
import type { OcrPage, OcrWord, ScanProgress } from "@/lib/types";

type RecognizePayload = {
  data?: {
    text?: string;
    tsv?: string | null;
    confidence?: number;
    blocks?: Array<{
      paragraphs?: Array<{
        lines?: Array<{
          words?: Array<{
            text?: string;
            confidence?: number;
            bbox?: { x0: number; y0: number; x1: number; y1: number };
          }>;
        }>;
      }>;
    }> | null;
  };
};

const MONEYISH = /(?:₹|rs\.?|inr)?\s*\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+\.\d{2}/i;

function tsvToWords(tsv: string): OcrWord[] {
  const words: OcrWord[] = [];
  for (const line of tsv.split(/\r?\n/).slice(1)) {
    const cols = line.split("\t");
    if (cols.length < 12 || Number(cols[0]) !== 5) continue;
    const text = (cols[11] ?? "").trim();
    if (!text) continue;
    words.push({
      text,
      x0: Number(cols[6]) || 0,
      y0: Number(cols[7]) || 0,
      x1: Number(cols[8]) || 0,
      y1: Number(cols[9]) || 0,
      confidence: Number(cols[10]) || 0,
    });
  }
  return words;
}

function wordsFromResult(result: RecognizePayload): OcrWord[] {
  const fromBlocks: OcrWord[] = [];
  for (const block of result.data?.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        for (const word of line.words ?? []) {
          const text = (word.text ?? "").trim();
          if (!text) continue;
          fromBlocks.push({
            text,
            x0: word.bbox?.x0 ?? 0,
            y0: word.bbox?.y0 ?? 0,
            x1: word.bbox?.x1 ?? 0,
            y1: word.bbox?.y1 ?? 0,
            confidence: word.confidence ?? 0,
          });
        }
      }
    }
  }
  if (fromBlocks.length) return fromBlocks;
  if (result.data?.tsv) return tsvToWords(result.data.tsv);
  return [];
}

function keepWord(word: OcrWord): boolean {
  if (MONEYISH.test(word.text) || /^(tax|total|date|qty|gst|cash)$/i.test(word.text)) return true;
  return word.confidence >= 48 && !/^[\s|./\\:;_\-~•·'`"'=*<>@]+$/.test(word.text);
}

function scorePage(page: OcrPage): number {
  const moneyHits = (page.text.match(/\d+[.,]\d{2}/g) ?? []).length;
  const letters = (page.text.match(/[A-Za-z]/g) ?? []).length;
  const noise = (page.text.match(/[^A-Za-z0-9.,₹\s/-]/g) ?? []).length;
  const conf = page.words.length
    ? page.words.reduce((sum, word) => sum + word.confidence, 0) / page.words.length
    : 0;
  return moneyHits * 14 + conf + letters * 0.08 - noise * 0.45;
}

function toPage(result: RecognizePayload): OcrPage {
  const text = result.data?.text?.trim() ?? "";
  const words = wordsFromResult(result).filter(keepWord);
  const lines = text
    .split(/\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return { text, words, lines };
}

let workerPromise: Promise<Awaited<ReturnType<typeof Tesseract.createWorker>>> | null = null;

async function getWorker(onProgress?: (progress: ScanProgress) => void) {
  if (!workerPromise) {
    workerPromise = (async () => {
      const worker = await Tesseract.createWorker("eng", 1, {
        workerPath: "/ocr/worker.min.js",
        corePath: "/ocr/core",
        langPath: "/ocr",
        errorHandler: (error) => {
          console.error("OCR worker error", error);
        },
        logger: (message) => {
          if (!onProgress) return;
          const percent = typeof message.progress === "number" ? Math.round(message.progress * 100) : 0;
          if (message.status === "recognizing text") {
            onProgress({ stage: "Reading the bill…", percent: 35 + Math.round(percent * 0.55) });
          }
        },
      });
      return worker;
    })();
  }
  return workerPromise;
}

const PASSES = [Tesseract.PSM.SINGLE_BLOCK, Tesseract.PSM.SINGLE_COLUMN] as const;

export async function recognizeImage(
  image: HTMLCanvasElement | Blob,
  onProgress?: (progress: ScanProgress) => void,
): Promise<OcrPage> {
  const worker = await getWorker(onProgress);
  let best: { page: OcrPage; score: number } | null = null;

  for (const [index, mode] of PASSES.entries()) {
    onProgress?.({
      stage: index === 0 ? "Reading the bill…" : "Reading again for a cleaner sheet…",
      percent: 38 + index * 28,
    });
    await worker.setParameters({
      tessedit_pageseg_mode: mode,
      preserve_interword_spaces: "1",
      user_defined_dpi: "300",
    });
    const result = (await worker.recognize(image, {}, { text: true, tsv: true, blocks: true })) as RecognizePayload;
    const page = toPage(result);
    const score = scorePage(page);
    if (!best || score > best.score) best = { page, score };
  }

  return best?.page ?? { text: "", words: [], lines: [] };
}
