"use client";

import { useActionState } from "react";
import Link from "next/link";
import { forgotPassword } from "./actions";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export default function ForgotPasswordPage() {
  const [state, formAction, isPending] = useActionState(forgotPassword, undefined);

  return (
    <div className="w-full max-w-sm space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-ink">
          Reset your password
        </h1>
        <p className="text-sm text-ink-muted">
          Enter your email and we&apos;ll send you a reset link.
        </p>
      </div>

      <form action={formAction} className="space-y-4">
        <Input name="email" type="email" placeholder="Email" required autoComplete="email" />
        {state?.error && (
          <p className="text-sm text-danger">{state.error}</p>
        )}
        {state?.message && (
          <p className="text-sm text-success">{state.message}</p>
        )}
        <Button type="submit" className="w-full" disabled={isPending}>
          {isPending ? "Sending..." : "Send reset link"}
        </Button>
      </form>

      <p className="text-center text-sm text-ink-muted">
        <Link href="/login" className="font-medium text-accent">
          Back to log in
        </Link>
      </p>
    </div>
  );
}
