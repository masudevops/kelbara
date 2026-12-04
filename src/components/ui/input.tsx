import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// ComponentProps (not InputHTMLAttributes) so `ref` passes through —
// React 19 treats ref as a plain prop (used by MentionInput).
export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "w-full rounded-md border border-line bg-white px-3 py-2 text-sm text-ink placeholder:text-[#55707D]/60 focus:ring-2 focus:ring-[#1D5C8A] focus:outline-none dark:bg-[#0B1F2E]",
        className,
      )}
      {...props}
    />
  );
}
