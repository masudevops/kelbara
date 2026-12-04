import Link from "next/link";
import { BoardDemo } from "./BoardDemo";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

const BOARD_FEATURES = [
  {
    eyebrow: "Templates",
    color: "#1D5C8A",
    title: "Start from how your team already works",
    body: "Software, Construction, General Project Management, or blank. Rename, reorder, add, or delete columns any time — or save your own setup as a template for next time.",
  },
  {
    eyebrow: "Blocked",
    color: "#C1440E",
    title: "Blocked isn't just a column",
    body: "Flag any piece of work blocked, in any column, with a reason. Dashboards and My Work count it either way.",
  },
  {
    eyebrow: "Activity",
    color: "#0F7A5C",
    title: "A record of who changed what",
    body: "Every status change, assignment, and deletion is logged — useful when someone asks who signed off, and when.",
  },
];

export function LandingPage() {
  return (
    <div className="flex flex-1 flex-col bg-canvas text-ink">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-line px-6 py-4">
        <span className="font-[family-name:var(--font-plex-mono)] text-sm font-semibold tracking-[0.15em] uppercase">
          Kelbara
        </span>
        <nav className="flex items-center gap-4">
          <ThemeToggle className="rounded p-1.5 text-ink/70 hover:bg-[#14242E]/5 hover:text-ink dark:hover:bg-[#E7EEF0]/10" />
          <Link
            href="/login"
            className="rounded px-2 py-1 text-sm text-ink/70 transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5C8A]"
          >
            Log in
          </Link>
          <Link
            href="/signup"
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5C8A] focus-visible:ring-offset-2 focus-visible:ring-offset-canvas dark:text-[#0B1F2E]"
          >
            Sign up
          </Link>
        </nav>
      </header>

      {/* Hero */}
      <section className="blueprint-grid mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-6 py-16 lg:grid-cols-[1fr_1.1fr] lg:gap-16 lg:py-24">
        <div>
          <p className="font-[family-name:var(--font-plex-mono)] text-xs font-medium tracking-[0.12em] text-accent uppercase">
            Flexible work management for every team
          </p>
          <h1 className="mt-4 text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl">
            Same board.
            <br />
            Different job.
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-ink/75">
            Kelbara is a flexible work management platform that adapts to how your team works.
            Plan projects, organize tasks, customize workflows, and keep everyone aligned — all
            in one place.
          </p>
          <div className="mt-7 flex items-center gap-5">
            <Link
              href="/signup"
              className="rounded-md bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5C8A] focus-visible:ring-offset-2 focus-visible:ring-offset-canvas dark:text-[#0B1F2E]"
            >
              Start free
            </Link>
            <a
              href="#how-it-works"
              className="text-sm font-medium text-ink/70 underline decoration-[#D3DBD8] underline-offset-4 transition-colors hover:text-ink hover:decoration-[#1D5C8A]"
            >
              See how it works
            </a>
          </div>
        </div>

        <BoardDemo />
      </section>

      {/* Features */}
      <section id="how-it-works" className="border-t border-line px-6 py-16">
        <div className="mx-auto w-full max-w-6xl">
          <span className="font-[family-name:var(--font-plex-mono)] text-[10px] font-medium tracking-[0.15em] text-ink-muted uppercase">
            How it works
          </span>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight">
            Built to bend, not to be worked around
          </h2>

          <div className="mt-8 grid gap-5 sm:grid-cols-3">
            {BOARD_FEATURES.map((feature) => (
              <div
                key={feature.title}
                className="rounded-lg border border-line bg-surface p-5"
              >
                <div className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: feature.color }} />
                  <span className="font-[family-name:var(--font-plex-mono)] text-[10px] font-medium tracking-[0.1em] text-ink-muted uppercase">
                    {feature.eyebrow}
                  </span>
                </div>
                <h3 className="mt-2.5 text-sm font-semibold text-ink">
                  {feature.title}
                </h3>
                <p className="mt-2 text-[13px] leading-relaxed text-ink/70">
                  {feature.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Two trades comparison */}
      <section className="border-t border-line px-6 py-16">
        <div className="mx-auto w-full max-w-6xl">
          <span className="font-[family-name:var(--font-plex-mono)] text-[10px] font-medium tracking-[0.15em] text-ink-muted uppercase">
            Same engine
          </span>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight">
            Different teams. One flexible platform.
          </h2>

          <div className="mt-8 grid gap-6 sm:grid-cols-2">
            <div className="rounded-lg border border-line bg-surface p-5">
              <span className="font-[family-name:var(--font-plex-mono)] text-[10px] font-medium tracking-[0.15em] text-accent uppercase">
                Software
              </span>
              <div className="mt-3 flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#C1440E]" />
                <span className="font-[family-name:var(--font-plex-mono)] text-[10px] tracking-wide text-ink-muted uppercase">
                  Bug · High priority
                </span>
              </div>
              <p className="mt-2 text-[15px] font-medium">Fix Safari session bug</p>
              <p className="mt-1 text-[13px] text-ink/60">
                Assignee: Unassigned
              </p>
              <div className="mt-3 flex w-fit items-center gap-1.5 rounded bg-[#C1440E]/10 px-2 py-1.5 dark:bg-[#E8703A]/22">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-danger" />
                <span className="text-xs text-danger">
                  Blocked — waiting on design review
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-line bg-surface p-5">
              <span className="font-[family-name:var(--font-plex-mono)] text-[10px] font-medium tracking-[0.15em] text-accent uppercase">
                Construction
              </span>
              <div className="mt-3 flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#6554C0]" />
                <span className="font-[family-name:var(--font-plex-mono)] text-[10px] tracking-wide text-ink-muted uppercase">
                  Inspection · Bldg 2, Unit 4
                </span>
              </div>
              <p className="mt-2 text-[15px] font-medium">Electrical rough-in</p>
              <p className="mt-1 text-[13px] text-ink/60">
                Assignee: Unassigned
              </p>
              <div className="mt-3 flex w-fit items-center gap-1.5 rounded bg-[#C1440E]/10 px-2 py-1.5 dark:bg-[#E8703A]/22">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-danger" />
                <span className="text-xs text-danger">
                  Blocked — waiting on inspector
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Final CTA band */}
      <section className="bg-[#123F5C] px-6 py-16 dark:bg-[#04294D]">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              Start free. No credit card required.
            </h2>
            <p className="mt-2 text-[15px] text-white/75">
              Sign up, create a workspace, and start organizing your team&apos;s work in under a
              minute.
            </p>
          </div>
          <Link
            href="/signup"
            className="shrink-0 rounded-md bg-white px-5 py-2.5 text-sm font-medium text-[#123F5C] transition-colors hover:bg-[#F5F7F4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#123F5C]"
          >
            Start free
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="flex items-center justify-between border-t border-line px-6 py-6">
        <span className="font-[family-name:var(--font-plex-mono)] text-xs tracking-[0.15em] text-ink-muted uppercase">
          Kelbara
        </span>
        <span className="rotate-[-2deg] rounded border border-line px-2 py-0.5 font-[family-name:var(--font-plex-mono)] text-[10px] tracking-wide text-ink-muted uppercase">
          Rev. 01 · {new Date().getFullYear()}
        </span>
      </footer>
    </div>
  );
}
