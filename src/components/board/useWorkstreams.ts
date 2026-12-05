"use client";

import { trpc } from "@/trpc/client";
import type { WorkstreamOption } from "./types";

const NONE: WorkstreamOption[] = [];

/// The board's workstreams (roadmap 2.3), in board order.
export function useWorkstreams(boardId: string): WorkstreamOption[] {
  const { data } = trpc.workstream.list.useQuery({ boardId }, { staleTime: 60_000 });
  return data ?? NONE;
}
