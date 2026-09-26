import { NextResponse } from "next/server";
import { z } from "zod";
import { PlayCricketError, redact } from "@/lib/sport/cricket/connector";
import { playCricket, publicClubs } from "@/lib/server/playCricket";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function fail(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** Which clubs have a Play-Cricket token set up on this server: keys and names only. */
export async function GET() {
  return NextResponse.json({ clubs: publicClubs() });
}

const RequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("teams"), club: z.string().min(1).max(40) }),
  z.object({ action: z.literal("season"), club: z.string().min(1).max(40), teamId: z.string().regex(/^\d{1,12}$/), season: z.string().regex(/^\d{4}$/), refresh: z.boolean().optional() }),
]);

/**
 * Fetches a club's teams, or a team's season (result summaries and
 * scorecards), server-side with the club's own token. The browser maps
 * them to drafts for the review step; nothing is saved to the season here.
 */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("BAD_JSON", "Request body was not valid JSON.", 400);
  }
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) return fail("INVALID", "Choose a club, and for a season a team and a year.", 400);
  const { connector, clubs } = playCricket();
  const club = clubs.find((c) => c.key === parsed.data.club);
  if (!club) return fail("NOT_CONFIGURED", "That club has no Play-Cricket token on this server yet.", 404);
  try {
    if (parsed.data.action === "teams") {
      const teams = await connector.teams(club);
      return NextResponse.json({ teams: teams.map((t) => ({ id: String(t.id), name: t.team_name, nickname: t.nickname ?? "" })) });
    }
    const s = await connector.season(club, parsed.data.teamId, parsed.data.season, parsed.data.refresh ?? false);
    return NextResponse.json({ club: { key: club.key, name: club.name }, summaries: s.summaries, details: s.details, requests: s.requests, fromCache: s.fromCache, fetchedAt: s.fetchedAt });
  } catch (err) {
    if (err instanceof PlayCricketError) {
      console.error(`[play-cricket] ${err.code}`);
      return fail(err.code, redact(err.message, [club.token]), err.status);
    }
    console.error("[play-cricket] unexpected error");
    return fail("UNKNOWN", "Fetching from Play-Cricket failed unexpectedly.", 500);
  }
}
