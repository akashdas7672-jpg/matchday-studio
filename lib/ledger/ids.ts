/**
 * Record ids: a kind prefix plus a ULID (48-bit millisecond time + 80 random
 * bits, Crockford base32). They sort by creation time, need no coordination,
 * and can be moved to a server unchanged.
 */

export const ID_KINDS = {
  organisation: "org",
  sponsor: "spn",
  deal: "deal",
  deliverable: "dlv",
  asset: "ast",
  placement: "plc",
  evidence: "evd",
  competition: "cmp",
  match: "mat",
  player: "ply",
} as const;

export type IdKind = keyof typeof ID_KINDS;

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const ULID_RE = "[0-9A-HJKMNP-TV-Z]{26}";

export function idPattern(kind: IdKind): RegExp {
  return new RegExp(`^${ID_KINDS[kind]}_${ULID_RE}$`);
}

/** A random source for ids; injectable so demo data and tests are reproducible. */
export type RandomBytes = (n: number) => Uint8Array;

export const cryptoRandom: RandomBytes = (n) => {
  const bytes = new Uint8Array(n);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
};

/** A seeded random source (Park–Miller), for fixtures only. */
export function seededRandom(seed: number): RandomBytes {
  let s = seed % 2147483647 || 1;
  return (n) => {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      s = (s * 16807) % 2147483647;
      out[i] = s & 0xff;
    }
    return out;
  };
}

export function ulid(time: number, random: RandomBytes = cryptoRandom): string {
  let t = Math.max(0, Math.floor(time));
  let head = "";
  for (let i = 0; i < 10; i++) {
    head = CROCKFORD[t % 32] + head;
    t = Math.floor(t / 32);
  }
  const bytes = random(16);
  let tail = "";
  for (let i = 0; i < 16; i++) tail += CROCKFORD[bytes[i] % 32];
  return head + tail;
}

export function newId(kind: IdKind, time: number = Date.now(), random?: RandomBytes): string {
  return `${ID_KINDS[kind]}_${ulid(time, random)}`;
}
