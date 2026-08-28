export type OcrWord = {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  confidence: number;
};

export type OcrPage = {
  text: string;
  words: OcrWord[];
  lines: string[];
};

export type SheetData = {
  name: string;
  rows: string[][];
};

export type WorkbookData = {
  id: string;
  sourceName: string;
  sourceKind: "camera" | "image" | "pdf";
  previewUrl: string | null;
  sheets: SheetData[];
  createdAt: number;
};

export type ScanProgress = {
  stage: string;
  percent: number;
};
