import { recognizeImage } from "@/lib/ocr";
import { pagesToWorkbook } from "@/lib/parse-bill";
import { pdfToCanvases } from "@/lib/pdf";
import { preprocessForOcr } from "@/lib/preprocess";
import type { ScanProgress, WorkbookData } from "@/lib/types";

function kindFromFile(file: File, fromCamera: boolean): WorkbookData["sourceKind"] {
  if (fromCamera) return "camera";
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) return "pdf";
  return "image";
}

async function previewUrl(file: File, firstCanvas: HTMLCanvasElement | null): Promise<string | null> {
  if (file.type.startsWith("image/")) return URL.createObjectURL(file);
  if (firstCanvas) return firstCanvas.toDataURL("image/jpeg", 0.72);
  return null;
}

export async function scanFile(
  file: File,
  options: { fromCamera?: boolean; onProgress?: (progress: ScanProgress) => void } = {},
): Promise<WorkbookData> {
  const onProgress = options.onProgress;
  onProgress?.({ stage: "Opening the file…", percent: 6 });

  const kind = kindFromFile(file, Boolean(options.fromCamera));
  let canvases: HTMLCanvasElement[] = [];

  if (kind === "pdf") {
    onProgress?.({ stage: "Opening the PDF here…", percent: 12 });
    canvases = await pdfToCanvases(file);
  } else {
    const prepared = await preprocessForOcr(file);
    canvases = [prepared];
  }

  if (canvases.length === 0) {
    throw new Error("Nothing to read in that file.");
  }

  const pages = [];
  for (let i = 0; i < canvases.length; i += 1) {
    const pageLabel = canvases.length > 1 ? ` page ${i + 1}` : "";
    onProgress?.({
      stage: `Reading the bill${pageLabel}…`,
      percent: 20 + Math.round((i / canvases.length) * 70),
    });
    const prepared = kind === "pdf" ? await preprocessForOcr(canvases[i]) : canvases[i];
    pages.push(await recognizeImage(prepared, onProgress));
  }

  onProgress?.({ stage: "Building the sheet…", percent: 94 });
  const sheets = pagesToWorkbook(pages);
  const preview = await previewUrl(file, canvases[0] ?? null);

  onProgress?.({ stage: "Sheet ready", percent: 100 });

  return {
    id: crypto.randomUUID(),
    sourceName: file.name || "scanned-bill",
    sourceKind: kind,
    previewUrl: preview,
    sheets,
    createdAt: Date.now(),
  };
}
