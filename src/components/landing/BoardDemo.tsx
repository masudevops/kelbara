"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

type DemoCard = {
  title: string;
  type: string;
  typeColor: string;
  tag?: string;
  blocked?: string;
};

type DemoColumn = {
  name: string;
  cards: DemoCard[];
};

type DemoMode = "IT_DEV" | "CONSTRUCTION";

const DEMO_DATA: Record<DemoMode, DemoColumn[]> = {
  IT_DEV: [
    {
      name: "To Do",
      cards: [{ title: "Add dark mode toggle", type: "Feature", typeColor: "#1D5C8A" }],
    },
    {
      name: "In Progress",
      cards: [
        { title: "Fix Safari session bug", type: "Bug", typeColor: "#C1440E", tag: "High" },
      ],
    },
    {
      name: "Blocked",
      cards: [
        {
          title: "Payment webhook retry",
          type: "Task",
          typeColor: "#55707D",
          blocked: "Waiting on design review",
        },
      ],
    },
    {
      name: "Done",
      cards: [{ title: "Ship onboarding flow", type: "Feature", typeColor: "#1D5C8A" }],
    },
  ],
  CONSTRUCTION: [
    {
      name: "Scheduled",
      cards: [{ title: "Frame east wall", type: "Task", typeColor: "#55707D", tag: "Bldg 2" }],
    },
    {
      name: "In Progress",
      cards: [
        { title: "Rough-in plumbing", type: "Task", typeColor: "#55707D", tag: "Unit 4" },
      ],
    },
    {
      name: "Blocked / Inspection",
      cards: [
        {
          title: "Electrical rough-in",
          type: "Inspection",
          typeColor: "#6554C0",
          blocked: "Waiting on inspector",
        },
      ],
    },
    {
      name: "Complete",
      cards: [{ title: "Pour foundation", type: "Task", typeColor: "#55707D", tag: "Pad C" }],
    },
  ],
};

export function BoardDemo() {
  const [mode, setMode] = useState<DemoMode>("IT_DEV");

  return (
    <div className="w-full">
      <div
        role="tablist"
        aria-label="Board vocabulary"
        className="mb-3 inline-flex rounded-md border border-line bg-surface p-0.5"
      >
        {(["IT_DEV", "CONSTRUCTION"] as const).map((option) => (
          <button
            key={option}
            role="tab"
            aria-selected={mode === option}
            onClick={() => setMode(option)}
            className={cn(
              "rounded px-3 py-1.5 font-[family-name:var(--font-plex-mono)] text-xs font-medium tracking-wide uppercase transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5C8A] focus-visible:ring-offset-1",
              mode === option
                ? "bg-accent text-white dark:text-[#0B1F2E]"
                : "text-ink-muted hover:text-ink",
            )}
          >
            {option === "IT_DEV" ? "Software" : "Construction"}
          </button>
        ))}
      </div>

      <div className="rounded-lg border border-line bg-surface p-3 shadow-[0_1px_0_#D3DBD8] dark:shadow-[0_1px_0_#23414F]">
        <div key={mode} className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {DEMO_DATA[mode].map((column, ci) => (
            <div key={column.name} className="min-w-0">
              <div className="mb-2 flex items-center justify-between px-0.5">
                <span className="font-[family-name:var(--font-plex-mono)] text-[10px] leading-tight font-medium tracking-wide text-ink-muted uppercase">
                  {column.name}
                </span>
              </div>
              <div className="space-y-2">
                {column.cards.map((card) => (
                  <div
                    key={card.title}
                    className="motion-safe:animate-fade-up rounded-md border border-line bg-subtle p-2 text-left"
                    style={{ animationDelay: `${ci * 40}ms` }}
                  >
                    <div className="mb-1.5 flex items-center gap-1">
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: card.typeColor }}
                      />
                      <span className="font-[family-name:var(--font-plex-mono)] text-[9px] tracking-wide text-ink-muted uppercase">
                        {card.type}
                      </span>
                    </div>
                    <p className="text-[11px] leading-tight font-medium text-ink">
                      {card.title}
                    </p>
                    {card.tag && (
                      <span className="mt-1.5 inline-block font-[family-name:var(--font-plex-mono)] text-[9px] text-ink-muted">
                        {card.tag}
                      </span>
                    )}
                    {card.blocked && (
                      <div className="mt-1.5 flex items-center gap-1 rounded bg-[#C1440E]/10 px-1.5 py-1 dark:bg-[#E8703A]/22">
                        <span className="h-1 w-1 shrink-0 rounded-full bg-danger" />
                        <span className="text-[9px] leading-tight text-danger">
                          {card.blocked}
                        </span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
