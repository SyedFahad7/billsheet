import Tesseract from "tesseract.js";
import type { OcrPage, OcrWord, ScanProgress } from "@/lib/types";

type RecognizePayload = {
  data?: {
    text?: string;
    tsv?: string | null;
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

function tsvToWords(tsv: string): OcrWord[] {
  const words: OcrWord[] = [];
  const lines = tsv.split(/\r?\n/).slice(1);
  for (const line of lines) {
    const cols = line.split("\t");
    if (cols.length < 12) continue;
    const level = Number(cols[0]);
    if (level !== 5) continue;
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
          if (message.status === "loading tesseract core") {
            onProgress({ stage: "Preparing the reader…", percent: Math.max(percent, 8) });
          } else if (message.status === "initializing tesseract") {
            onProgress({ stage: "Starting on this device…", percent: Math.max(percent, 16) });
          } else if (message.status === "loading language traineddata") {
            onProgress({ stage: "Loading English…", percent: Math.max(percent, 22) });
          } else if (message.status === "recognizing text") {
            onProgress({ stage: "Reading the bill…", percent: 35 + Math.round(percent * 0.6) });
          }
        },
      });
      await worker.setParameters({
        tessedit_pageseg_mode: Tesseract.PSM.SINGLE_COLUMN,
        preserve_interword_spaces: "1",
        tessedit_char_blacklist: "|[]{}",
      });
      return worker;
    })();
  }
  return workerPromise;
}

export async function recognizeImage(
  image: HTMLCanvasElement | Blob,
  onProgress?: (progress: ScanProgress) => void,
): Promise<OcrPage> {
  const worker = await getWorker(onProgress);
  onProgress?.({ stage: "Reading the bill…", percent: 40 });
  const result = (await worker.recognize(image, {}, { text: true, tsv: true, blocks: true })) as RecognizePayload;
  const text = result.data?.text?.trim() ?? "";
  const words = wordsFromResult(result).filter((word) => word.confidence >= 40);
  const lines = text
    .split(/\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  return { text, words, lines };
}
