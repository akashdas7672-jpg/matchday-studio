/**
 * Live-link checks, per platform. Deterministic and offline: a link is
 * checked for the shape of a single post on that platform, never fetched or
 * scraped. A well-formed link is checkable (a person can open it); it is not
 * proof on its own, which is why a named reviewer still confirms it.
 */

export const PLATFORMS = ["instagram", "facebook", "x", "tiktok", "youtube", "threads", "linkedin", "website"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_NAMES: Record<Platform, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  x: "X",
  tiktok: "TikTok",
  youtube: "YouTube",
  threads: "Threads",
  linkedin: "LinkedIn",
  website: "Website",
};

/** Where a promise is delivered. Social channels need a post on that platform; the rest accept any post that shows it. */
export const CHANNELS = ["instagram", "facebook", "x", "tiktok", "youtube", "website", "matchday_graphics", "led_board", "programme", "kit", "newsletter", "pitchside_board", "shirt_sleeve", "player_of_match", "boundary_board", "sight_screen", "match_ball", "other"] as const;
export type Channel = (typeof CHANNELS)[number];

export const CHANNEL_NAMES: Record<Channel, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  x: "X",
  tiktok: "TikTok",
  youtube: "YouTube",
  website: "Club website",
  matchday_graphics: "Matchday graphics",
  led_board: "LED board",
  programme: "Matchday programme",
  kit: "Kit",
  newsletter: "Newsletter",
  pitchside_board: "Pitchside board",
  shirt_sleeve: "Shirt sleeve",
  player_of_match: "Player of the match",
  boundary_board: "Boundary board",
  sight_screen: "Sight screen",
  match_ball: "Match ball",
  other: "Other",
};

export type LinkCheck = { ok: true; platform: Platform; url: string } | { ok: false; reason: string };

const ID = "[A-Za-z0-9_-]";
const RULES: Array<{ platform: Platform; hosts: RegExp; post: RegExp; hint: string }> = [
  // A post, reel or video; or one story (instagram.com/stories/account/1234…/), which is a single item even though it expires.
  { platform: "instagram", hosts: /^(www\.)?instagram\.com$/, post: new RegExp(`^/((${ID}+/)?(p|reel|reels|tv)/${ID}{5,}|stories/(?!highlights/)[A-Za-z0-9._]{1,30}/\\d{5,})/?$`), hint: "an Instagram post link looks like instagram.com/p/…, and a story like instagram.com/stories/yourclub/…" },
  {
    platform: "facebook",
    hosts: /^((www|m|web)\.)?(facebook\.com|fb\.com)$/,
    post: /^\/(([^/]+\/(posts|videos|photos)\/[^/]+.*)|(photo(\.php)?\/?)|(permalink\.php)|(share\/[prv]\/[A-Za-z0-9]+\/?)|(reel\/\d+\/?)|(watch\/?))$/,
    hint: "a Facebook post link looks like facebook.com/yourclub/posts/…",
  },
  { platform: "facebook", hosts: /^fb\.watch$/, post: /^\/[A-Za-z0-9_-]{5,}\/?$/, hint: "an fb.watch link looks like fb.watch/…" },
  { platform: "x", hosts: /^(www\.|mobile\.)?(x\.com|twitter\.com)$/, post: /^\/[A-Za-z0-9_]{1,15}\/status\/\d{5,}\/?$/, hint: "an X post link looks like x.com/yourclub/status/…" },
  { platform: "tiktok", hosts: /^(www\.|m\.)?tiktok\.com$/, post: /^\/@[A-Za-z0-9._]+\/video\/\d{5,}\/?$/, hint: "a TikTok link looks like tiktok.com/@yourclub/video/…" },
  { platform: "tiktok", hosts: /^vm\.tiktok\.com$/, post: /^\/[A-Za-z0-9]{6,}\/?$/, hint: "a TikTok short link looks like vm.tiktok.com/…" },
  { platform: "youtube", hosts: /^(www\.|m\.)?youtube\.com$/, post: /^\/(watch\/?|shorts\/[A-Za-z0-9_-]{11}\/?)$/, hint: "a YouTube link looks like youtube.com/watch?v=…" },
  { platform: "youtube", hosts: /^youtu\.be$/, post: /^\/[A-Za-z0-9_-]{11}\/?$/, hint: "a youtu.be link looks like youtu.be/…" },
  { platform: "threads", hosts: /^(www\.)?threads\.(net|com)$/, post: new RegExp(`^/@[A-Za-z0-9._]+/post/${ID}{5,}/?$`), hint: "a Threads link looks like threads.net/@yourclub/post/…" },
  { platform: "linkedin", hosts: /^(www\.)?linkedin\.com$/, post: /^\/(posts\/[^/]+\/?|feed\/update\/urn:li:(activity|share):\d+\/?)$/, hint: "a LinkedIn post link looks like linkedin.com/posts/…" },
];

export function checkLink(raw: string): LinkCheck {
  const text = raw.trim();
  if (!text) return { ok: false, reason: "Paste the link to the live post." };
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return { ok: false, reason: "That isn't a web link." };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, reason: "That isn't a web link." };
  if (!url.hostname.includes(".") || /\s/.test(text)) return { ok: false, reason: "That isn't a web link." };
  const host = url.hostname.toLowerCase();
  const rule = RULES.find((r) => r.hosts.test(host));
  if (rule) {
    const path = url.pathname;
    let ok = rule.post.test(path);
    // Query-string post forms: facebook photo/permalink/watch, youtube watch.
    if (ok && rule.platform === "facebook" && /^\/(photo(\.php)?\/?|permalink\.php)$/.test(path)) ok = url.searchParams.has("fbid") || url.searchParams.has("story_fbid");
    if (ok && rule.platform === "facebook" && /^\/watch\/?$/.test(path)) ok = url.searchParams.has("v");
    if (ok && rule.platform === "youtube" && /^\/watch\/?$/.test(path)) ok = /^[A-Za-z0-9_-]{11}$/.test(url.searchParams.get("v") ?? "");
    if (!ok) return { ok: false, reason: `That looks like ${/^[AEIOU]/.test(PLATFORM_NAMES[rule.platform]) ? "an" : "a"} ${PLATFORM_NAMES[rule.platform]} page, not a single post: ${rule.hint}.` };
    url.hash = "";
    return { ok: true, platform: rule.platform, url: url.toString() };
  }
  // Anything else is a web page (the club website, a news story). It must point at a page, not just a home page.
  if (url.pathname === "/" && !url.search) return { ok: false, reason: "Link to the page where it appeared, not just the home page." };
  url.hash = "";
  return { ok: true, platform: "website", url: url.toString() };
}

/** Can a link on this platform prove a promise on this channel? Social channels need that platform; the rest accept any post that shows it. */
export function platformFits(channel: Channel, platform: Platform): boolean {
  if ((PLATFORMS as readonly string[]).includes(channel)) return channel === platform;
  return true;
}
