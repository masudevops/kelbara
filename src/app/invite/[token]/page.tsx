import Link from "next/link";
import { Kanban } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createServerCaller } from "@/server/caller";
import { Button } from "@/components/ui/button";
import { AcceptInviteButton } from "./AcceptInviteButton";

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const caller = await createServerCaller();
  const preview = await caller.membership.previewInvite({ token });

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 bg-canvas px-6">
      <Link
        href="/"
        className="font-[family-name:var(--font-plex-mono)] text-sm font-semibold tracking-[0.15em] text-accent uppercase"
      >
        Kelbara
      </Link>

      <div className="w-full max-w-sm space-y-5 rounded-lg border border-line bg-surface p-6 text-center">
        {!preview ? (
          <>
            <h1 className="text-lg font-semibold text-ink">
              Invite not found
            </h1>
            <p className="text-sm text-ink-muted">
              This invite link is invalid or has expired. Ask whoever invited you to send a new one.
            </p>
            <Link href="/" className="text-sm font-medium text-accent">
              Back to Kelbara
            </Link>
          </>
        ) : (
          <>
            <Kanban className="mx-auto h-8 w-8 text-accent" />
            <div>
              <h1 className="text-lg font-semibold text-ink">
                Join {preview.organizationName}
              </h1>
              <p className="mt-1 text-sm text-ink-muted">
                You&apos;ve been invited as {preview.role === "ADMIN" ? "an admin / project manager" : "a team member"}.
              </p>
            </div>

            {user ? (
              user.email?.toLowerCase() === preview.email.toLowerCase() ? (
                <AcceptInviteButton token={token} />
              ) : (
                <p className="text-sm text-danger">
                  This invite was sent to {preview.email}, but you&apos;re signed in as {user.email}.
                  Log in with the invited email to accept.
                </p>
              )
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-ink-muted">
                  Log in or sign up with <span className="font-medium">{preview.email}</span>, then
                  open this link again to join.
                </p>
                <div className="flex gap-2">
                  <Link href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} className="flex-1">
                    <Button variant="secondary" className="w-full">
                      Log in
                    </Button>
                  </Link>
                  <Link href={`/signup?next=${encodeURIComponent(`/invite/${token}`)}`} className="flex-1">
                    <Button className="w-full">Sign up</Button>
                  </Link>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
