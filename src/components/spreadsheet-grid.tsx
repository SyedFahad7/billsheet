"use client";

import { useMemo, useState } from "react";
import type { SheetData } from "@/lib/types";
import { cn, columnLabel } from "@/lib/utils";

type SpreadsheetGridProps = {
  sheets: SheetData[];
  activeIndex: number;
  onSheetChange: (index: number) => void;
  onChangeCell: (sheetIndex: number, row: number, col: number, value: string) => void;
};

export function SpreadsheetGrid({
  sheets,
  activeIndex,
  onSheetChange,
  onChangeCell,
}: SpreadsheetGridProps) {
  const sheet = sheets[activeIndex];
  const [editing, setEditing] = useState<{ row: number; col: number } | null>(null);

  const width = useMemo(
    () => Math.max(sheet?.rows.reduce((max, row) => Math.max(max, row.length), 0) ?? 0, 4),
    [sheet],
  );
  const height = Math.max(sheet?.rows.length ?? 0, 12);

  if (!sheet) return null;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[0_20px_60px_-40px_rgba(28,25,23,0.45)]">
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="min-w-full border-separate border-spacing-0 text-[13px]">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className="sticky left-0 z-20 w-10 border-b border-r border-border bg-muted/90 px-1 py-1.5 text-center text-[11px] font-medium text-muted-foreground backdrop-blur">
                
              </th>
              {Array.from({ length: width }, (_, col) => (
                <th
                  key={col}
                  className="min-w-32 border-b border-r border-border bg-muted/90 px-2 py-1.5 text-center text-[11px] font-medium text-muted-foreground backdrop-blur"
                >
                  {columnLabel(col)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: height }, (_, row) => (
              <tr key={row}>
                <th className="sticky left-0 z-10 w-10 border-b border-r border-border bg-muted/70 px-1 py-0 text-center text-[11px] font-medium text-muted-foreground">
                  {row + 1}
                </th>
                {Array.from({ length: width }, (_, col) => {
                  const value = sheet.rows[row]?.[col] ?? "";
                  const isHeader = row === 0;
                  const isEditing = editing?.row === row && editing?.col === col;
                  return (
                    <td
                      key={col}
                      className={cn(
                        "border-b border-r border-border p-0 align-top",
                        isHeader && "bg-accent/40 font-medium",
                      )}
                      onClick={() => setEditing({ row, col })}
                    >
                      {isEditing ? (
                        <input
                          autoFocus
                          value={value}
                          onChange={(event) => onChangeCell(activeIndex, row, col, event.target.value)}
                          onBlur={() => setEditing(null)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === "Escape") {
                              setEditing(null);
                            }
                          }}
                          className="h-9 w-full bg-background px-2 text-foreground outline-none ring-2 ring-inset ring-ring"
                        />
                      ) : (
                        <div className="flex min-h-9 items-center px-2 py-1.5 text-foreground">{value}</div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-1 border-t border-border bg-muted/50 px-2 py-2">
        {sheets.map((item, index) => (
          <button
            key={item.name}
            type="button"
            onClick={() => onSheetChange(index)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
              index === activeIndex
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {item.name}
          </button>
        ))}
      </div>
    </div>
  );
}
