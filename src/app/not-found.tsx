import Link from "next/link";
import { ErrorState } from "@/components/ui/error-state";

export default function NotFound() {
  return (
    <ErrorState
      code="404"
      title="Page not found"
      description="This page doesn't exist, or you don't have access to it."
      actions={
        <Link
          href="/"
          className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white hover:bg-accent-strong dark:text-[#0B1F2E]"
        >
          Go home
        </Link>
      }
    />
  );
}
