/// Task IDs (roadmap 2.2) as people type them: "con-1", "CON-001" and
/// " Con-0001 " all mean CON-001. Returns the stored form, or null if the
/// text isn't shaped like a task ID.
export function normalizeTaskKey(input: string): string | null {
  const m = /^([A-Za-z][A-Za-z0-9]{0,4})-0*(\d{1,7})$/.exec(input.trim());
  if (!m) return null;
  const n = Number(m[2]);
  return `${m[1].toUpperCase()}-${n < 1000 ? String(n).padStart(3, "0") : n}`;
}
