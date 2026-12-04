import { redirect } from "next/navigation";
import { requireServerCaller } from "@/server/caller";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { CreateOrgForm } from "./CreateOrgForm";
import { PendingInvites } from "./PendingInvites";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const caller = await requireServerCaller();
  const orgs = await caller.organization.listMine();
  // `?new=1` (sidebar → New workspace) lets an existing member create another.
  const creatingAnother = (await searchParams).new === "1";

  if (orgs.length > 0 && !creatingAnother) {
    redirect(`/w/${orgs[0].slug}`);
  }

  // Fallback for when an invite token didn't survive the signup/login
  // redirect chain (e.g. the user navigated away from the emailed link
  // and came back cold) — without this, a brand-new invited user only
  // ever sees "create workspace" here, with no way back to the org they
  // were actually invited to short of re-finding the original email.
  const invites = await caller.membership.listMyInvites();

  return (
    <div className="relative flex flex-1 flex-col items-center justify-center gap-8 bg-canvas px-6">
      <ThemeToggle className="absolute top-4 right-4 rounded-md p-1.5 text-ink-muted hover:bg-[#14242E]/5 dark:hover:bg-[#E7EEF0]/10" />
      <span className="font-[family-name:var(--font-plex-mono)] text-sm font-semibold tracking-[0.15em] text-accent uppercase">
        Kelbara
      </span>

      {invites.length > 0 && <PendingInvites invites={invites} />}

      <div className="w-full max-w-sm rounded-lg border border-line bg-surface p-6 shadow-sm">
        {invites.length > 0 ? (
          <details>
            <summary className="cursor-pointer text-sm font-medium text-ink-muted">
              Or create a new workspace instead
            </summary>
            <div className="mt-4">
              <CreateOrgForm />
            </div>
          </details>
        ) : (
          <CreateOrgForm />
        )}
      </div>
    </div>
  );
}
