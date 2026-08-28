"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

const modes = [
  { id: "light", label: "Light", hint: "Paper white", icon: Sun },
  { id: "dark", label: "Dark", hint: "Easy at night", icon: Moon },
  { id: "system", label: "System", hint: "Match this device", icon: Monitor },
] as const;

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-6">
      <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Settings</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">How BillSheet feels</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        Appearance is saved on this device only. Bills are never saved here.
      </p>

      <section className="mt-8">
        <h2 className="text-sm font-medium">Appearance</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {modes.map((mode) => {
            const Icon = mode.icon;
            const active = mounted && theme === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setTheme(mode.id)}
                className={cn(
                  "rounded-2xl border px-4 py-4 text-left transition",
                  active ? "border-foreground bg-card shadow-sm" : "border-border hover:bg-muted/50",
                )}
              >
                <Icon className="size-4" />
                <span className="mt-3 block text-sm font-medium">{mode.label}</span>
                <span className="mt-1 block text-xs text-muted-foreground">{mode.hint}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-10 rounded-2xl border border-border bg-card p-5">
        <h2 className="text-sm font-medium">Privacy</h2>
        <ul className="mt-3 space-y-2 text-sm leading-6 text-muted-foreground">
          <li>Bills are read on this phone or PC with local packages. They are not sent to the internet or to AI.</li>
          <li>Nothing is stored on a server. Close or refresh the tab and the bill is gone.</li>
          <li>Download Excel if you want a copy. That file stays wherever you save it.</li>
          <li>Kachi handwritten bills can be read, then you fix any cell before downloading.</li>
        </ul>
      </section>
    </div>
  );
}
