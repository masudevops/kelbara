import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect("/onboarding");
  }

  return (
    <div className="blueprint-grid relative flex flex-1 flex-col items-center justify-center gap-8 bg-canvas px-6">
      <ThemeToggle className="absolute top-4 right-4 rounded-md p-1.5 text-ink-muted hover:bg-[#14242E]/5 dark:hover:bg-[#E7EEF0]/10" />
      <Link
        href="/"
        className="font-[family-name:var(--font-plex-mono)] text-sm font-semibold tracking-[0.15em] text-accent uppercase"
      >
        Kelbara
      </Link>
      <div className="w-full max-w-sm rounded-lg border border-line bg-surface p-6 shadow-sm">
        {children}
      </div>
    </div>
  );
}
