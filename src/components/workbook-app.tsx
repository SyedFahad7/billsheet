"use client";

import { useCallback, useRef, useState } from "react";
import { Camera, Download, ImagePlus, LoaderCircle, ShieldCheck, Trash2 } from "lucide-react";
import { CameraModal } from "@/components/camera-modal";
import { SpreadsheetGrid } from "@/components/spreadsheet-grid";
import { downloadWorkbook } from "@/lib/excel";
import { scanFile } from "@/lib/scan";
import type { ScanProgress, WorkbookData } from "@/lib/types";
import { cn } from "@/lib/utils";

const ACCEPT = "image/*,.pdf,application/pdf";

export function WorkbookApp() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [workbook, setWorkbook] = useState<WorkbookData | null>(null);
  const [activeSheet, setActiveSheet] = useState(0);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const clearWorkbook = useCallback(() => {
    setWorkbook((current) => {
      if (current?.previewUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(current.previewUrl);
      }
      return null;
    });
    setActiveSheet(0);
    setProgress(null);
    setError(null);
  }, []);

  const runScan = useCallback(async (file: File, fromCamera = false) => {
    setError(null);
    setCameraOpen(false);
    setProgress({ stage: "Starting on this device…", percent: 4 });
    try {
      const next = await scanFile(file, { fromCamera, onProgress: setProgress });
      setWorkbook((current) => {
        if (current?.previewUrl?.startsWith("blob:")) {
          URL.revokeObjectURL(current.previewUrl);
        }
        return next;
      });
      setActiveSheet(0);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not read that bill.");
    } finally {
      setProgress(null);
    }
  }, []);

  function onFiles(files: FileList | null, fromCamera = false) {
    const file = files?.[0];
    if (!file) return;
    void runScan(file, fromCamera);
  }

  function changeCell(sheetIndex: number, row: number, col: number, value: string) {
    setWorkbook((current) => {
      if (!current) return current;
      const sheets = current.sheets.map((sheet, index) => {
        if (index !== sheetIndex) return sheet;
        const rows = sheet.rows.map((cells) => [...cells]);
        while (rows.length <= row) rows.push([]);
        while (rows[row].length <= col) rows[row].push("");
        rows[row][col] = value;
        return { ...sheet, rows };
      });
      return { ...current, sheets };
    });
  }

  const busy = Boolean(progress);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6 sm:py-8">
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        onChange={(event) => {
          onFiles(event.target.files);
          event.target.value = "";
        }}
      />

      {!workbook && !busy ? (
        <section className="flex flex-1 flex-col justify-center">
          <div className="mx-auto max-w-2xl text-center">
            <p className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
              <ShieldCheck className="size-3.5 text-accent-foreground" />
              Bills stay on this phone or PC
            </p>
            <h1 className="text-balance text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
              Scan a bill.
              <span className="text-muted-foreground"> Open the sheet.</span>
            </h1>
            <p className="mx-auto mt-4 max-w-lg text-pretty text-[15px] leading-7 text-muted-foreground">
              Camera, photo, or PDF — printed invoices and kachi paper bills. Columns fill from what is on the page. Nothing is uploaded.
            </p>
          </div>

          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              onFiles(event.dataTransfer.files);
            }}
            className={cn(
              "mx-auto mt-10 w-full max-w-xl rounded-[28px] border border-dashed p-5 transition-colors sm:p-8",
              dragOver ? "border-foreground bg-accent/50" : "border-border bg-card/80",
            )}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                className="flex min-h-28 flex-col items-start justify-between rounded-2xl bg-foreground px-5 py-4 text-left text-background transition hover:opacity-90"
              >
                <Camera className="size-5" />
                <span>
                  <span className="block text-base font-medium">Use camera</span>
                  <span className="mt-1 block text-sm text-background/70">Best on a phone at the counter</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="flex min-h-28 flex-col items-start justify-between rounded-2xl border border-border bg-background px-5 py-4 text-left transition hover:bg-muted/60"
              >
                <ImagePlus className="size-5" />
                <span>
                  <span className="block text-base font-medium">Upload photo or PDF</span>
                  <span className="mt-1 block text-sm text-muted-foreground">From the counter PC or files</span>
                </span>
              </button>
            </div>
            <p className="mt-4 text-center text-xs text-muted-foreground">
              Or drop a file here. Handwritten bills may need a quick edit after reading.
            </p>
          </div>
        </section>
      ) : null}

      {busy ? (
        <section className="flex flex-1 flex-col items-center justify-center text-center">
          <div className="flex size-14 items-center justify-center rounded-full border border-border bg-card">
            <LoaderCircle className="size-6 animate-spin text-foreground" />
          </div>
          <h2 className="mt-6 text-2xl font-semibold tracking-tight">{progress?.stage}</h2>
          <p className="mt-2 max-w-sm text-sm text-muted-foreground">
            Reading stays on this device. You can close the tab later and the bill is gone.
          </p>
          <div className="mt-8 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-foreground transition-all duration-300"
              style={{ width: `${progress?.percent ?? 8}%` }}
            />
          </div>
        </section>
      ) : null}

      {workbook && !busy ? (
        <section className="flex min-h-0 flex-1 flex-col gap-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Ready on this device</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Your sheet</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Edit any cell. Download when it looks right. Refreshing the page clears the bill.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => downloadWorkbook(workbook.sheets, workbook.sourceName)}
                className="inline-flex items-center gap-2 rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background hover:opacity-90"
              >
                <Download className="size-4" />
                Download Excel
              </button>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-medium hover:bg-muted/70"
              >
                Scan another
              </button>
              <button
                type="button"
                onClick={clearWorkbook}
                className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm text-muted-foreground hover:text-foreground"
              >
                <Trash2 className="size-4" />
                Clear
              </button>
            </div>
          </div>

          <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
            {workbook.previewUrl ? (
              <aside className="hidden overflow-hidden rounded-2xl border border-border bg-card lg:block">
                <p className="border-b border-border px-3 py-2 text-xs text-muted-foreground">Bill photo</p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={workbook.previewUrl} alt="Scanned bill" className="max-h-[70vh] w-full object-contain" />
              </aside>
            ) : null}
            <SpreadsheetGrid
              sheets={workbook.sheets}
              activeIndex={activeSheet}
              onSheetChange={setActiveSheet}
              onChangeCell={changeCell}
            />
          </div>
        </section>
      ) : null}

      {error ? (
        <p className="mt-4 rounded-2xl border border-destructive/20 bg-destructive/8 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <CameraModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => void runScan(file, true)}
      />
    </div>
  );
}
