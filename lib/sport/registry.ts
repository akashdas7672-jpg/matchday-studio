import type { SportAdapter } from "./adapter";
import { footballAdapter } from "./football";
import type { Sport } from "./types";

/** One adapter per sport. A new sport registers here (see lib/sport/types.ts). */
export const ADAPTERS: Record<Sport, SportAdapter> = {
  football: footballAdapter,
};

export function adapterFor(sport: Sport): SportAdapter {
  return ADAPTERS[sport];
}
