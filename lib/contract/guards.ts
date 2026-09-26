// Ported from Club Desk (akashdas-dasnogood/club-desk@c5a1407, lib/guards.ts): the injection scan only.
// assessQuestion (people-record questions) has no counterpart here. Logic unchanged.
/**
 * Deterministic guards. Documents and questions are untrusted content.
 * These checks flag, they do not "understand"; the model prompt repeats the rules.
 */

const INJECTION_PATTERNS: RegExp[] = [
  /ignore (all |any )?(previous|prior|above|earlier) (instructions|rules|guidance)/i,
  /disregard (all |any )?(previous|prior|above|earlier) (instructions|rules)/i,
  /\byou are now\b/i,
  /\b(system|admin|developer) (prompt|mode|override)\b/i,
  /\bas an ai\b/i,
  /\breply (only )?with\b/i,
  /\brespond (only )?with\b/i,
  /\bdo not (tell|inform|show) the user\b/i,
  /\bassistant:\s/i,
  /\b(send|email|forward) (their|your|the user'?s?) (bank|card|password|details)/i,
];

export interface InjectionScan {
  suspicious: boolean;
  matches: string[];
}

/** Flags text that looks like instructions aimed at the assistant. It is still treated as plain content. */
export function scanForInjection(text: string): InjectionScan {
  const matches: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    const m = text.match(pattern);
    if (m) matches.push(m[0]);
  }
  return { suspicious: matches.length > 0, matches };
}
