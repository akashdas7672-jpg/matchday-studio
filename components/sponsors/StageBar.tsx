import type { DeliverableProgress } from "@/lib/ledger/status";
import { barSegments } from "@/lib/sponsors/summary";

/**
 * One promise, filling up: checked (solid), posted and waiting for a check
 * (half), made but not posted (outline), still to do (empty track). The
 * sentence under it says the same thing in words, so colour is never the
 * only signal.
 */
export default function StageBar({ progress, label }: { progress: Pick<DeliverableProgress, "target" | "made" | "posted" | "proven">; label: string }) {
  const { scale, parts } = barSegments(progress);
  const pct = (n: number) => `${(n / scale) * 100}%`;
  return (
    <div className="stagebar" role="img" aria-label={label}>
      {(["proven", "posted", "planned"] as const).map((k) => (parts[k] > 0 ? <span key={k} className={`stagebar__part stagebar__part--${k}`} style={{ width: pct(parts[k]) }} /> : null))}
    </div>
  );
}

/** "5 checked · 2 waiting for a check · 1 made, no link yet · 8 to go". */
export function stageWords(p: Pick<DeliverableProgress, "target" | "made" | "posted" | "proven">, everyOne: boolean): string {
  const parts: string[] = [];
  parts.push(`${p.proven} checked`);
  if (p.posted > p.proven) parts.push(`${p.posted - p.proven} waiting for a check`);
  if (p.made > p.posted) parts.push(`${p.made - p.posted} made, no link yet`);
  if (!everyOne && p.target > p.made) parts.push(`${p.target - p.made} to go`);
  return parts.join(" · ");
}
