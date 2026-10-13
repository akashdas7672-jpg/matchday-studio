# Research notes: rules, providers and terms the app relies on

Checked in a browser in September 2026 while building the season engine. These notes were first kept outside the repo and lost when that temporary folder was cleared; this is a reconstruction from the session record, so a line marked *not verified* means exactly that. Re-check before relying on anything here commercially.

## Play-Cricket (ECB) API

Help centre section: <https://play-cricket.ecb.co.uk/hc/en-us/sections/360000978518-API-Experienced-Developers-Only>

**Access** (FAQ 115004270145): the club's main admin or a committee member contacts the help desk (<https://play-cricket.ecb.co.uk/hc/en-us/requests/new>), signs an agreement on the club's behalf and authorises access; the ECB then issues an API key. The site ID is in the footer of the club's Play-Cricket site. No stats endpoints. Not real-time. No published rate limits, but the ECB reserves the right to limit, and revokes access for irregular patterns: fetch once after a game, cache overnight, minimise data (UK law). No technical support.

**Commercial use** (article 24640412683037): the ECB does not onboard start-ups or experimental products. Its advice: let clubs add their own API tokens; at the scale of hundreds of clubs or thousands of users, contact the help desk.

**Endpoints** (base `http://play-cricket.com/api/v2/`, some docs use `https://www.play-cricket.com/api/v2/`; every call takes `api_token`). Values are strings, dates `dd/mm/yyyy`, missing values `""`.

| Endpoint | Parameters | Returns | Used here |
|---|---|---|---|
| `sites/{site_id}/teams.json` | api_token; optional site_type, from/end_entry_date | `teams[]`: id, status, last_updated, site_id, team_name, other_team_name, nickname, team_captain | Yes: choose the team |
| `result_summary.json` | api_token, site_id, season required; team_id, division_id, cup_id, competition_type, from/end_match_date, from/end_entry_date | `result_summary[]`: match fields plus toss, batted_first, no_of_overs, result ("W"), result_description, result_applied_to, points[], innings[] (team_batting_id, innings_number, extras, runs, wickets, overs, balls, declared, revised_target_runs/overs/balls) | Yes: one call per season |
| `match_detail.json` | api_token, match_id | `match_details[]`: as above plus no_of_players, players[], match_result_types (`X - Won`, `Tied`, `Cancelled`, `Abandoned`, `X - Conceded`, `Match In Progress`), innings[] with bat[] (batsman_name, how_out: `b`, `ct`, `no` = not out, runs, fours, sixes, balls), fow[], bowl[] (bowler_name, overs, maidens, runs, wides, wickets, no_balls) | Yes: only when last_updated changed |
| `matches.json` | api_token, site_id; season recommended; team_id, division_id, cup_id, competition_type, from/end_entry_date, include_unpublished | `matches[]` | No |
| `sites/{site_id}/players` (no `.json` in the doc) | api_token; include_everyone, include_historic | `players[]`: member_id, name | No |
| `league_table.json` | api_token, division_id (changes each season) | `league_table[]` with display columns and a key | No |
| `competition_teams.json`, `competitions.json`, `clubs.json`, `league_sites.json`, `CCBs.json` | see docs | | No |
| `deleted_matches` | | **not verified**: no article found | No |

Documented incremental pattern: run result_summary, store it locally, then fetch match_detail per fixture only when its `last_updated` changed. `last_updated` changes on a result update, a scorecard change, or lock/unlock.

**General terms** (<https://www.play-cricket.com/terms_and_conditions>): permitted uses are linking to the service and downloading certain content for the organisation's own league table, handbook or website. Without prior written consent you must not copy, store or distribute content, use it for any commercial purpose "(including to provide services to any third party)", combine or integrate it with any other software, tool or application, access it "using automated means", or make it available to any third party. There is no explicit API clause; the club's separate API agreement wasn't available to read. **Hence the open item:** written confirmation that the club's agreement covers us acting for it, before any real token. Admin terms (<https://www.play-cricket.com/admin_terms>): one main site administrator per organisation, nominated in writing; nothing on the API.

**Points vary by league** (so no cricket table is computed and points are set per competition):
- Kent Cricket League 2026 playing conditions (<https://kcl.play-cricket.com/web_pages/2026_playing_conditions>), the app's default: win 18, tie 10 each, abandoned 9 each, incomplete 6 each, conceded 18 to the opponent and 0 to the side conceding.
- Surrey Championship Premier 2026 (<https://surreycricketchampionship.play-cricket.com/website/division/135099>): won (time) 24, won (overs) 20, tied 10, winning draw 6, even draw 3, losing draw 2, cancelled 8, abandoned 8, opposition conceded 20, plus batting and bowling bonus points.
- BDPCL Premier Division One 2026 (<https://bdpcl.play-cricket.com/website/division/135530>): win 24 or 20, tie 8, winning draw 10 or 8, draw on equal run rate 5, losing draw 2, abandoned 5, plus bonus points.
- Pontefract & District 2026 (<https://pontefractdcl.play-cricket.com/web_pages/league_match_rules>): win 10 plus bonus, tie 5, cancelled/abandoned 5, conceded 16 to the opponent and −5 to the side conceding.
- Net run rate on Play-Cricket (article 115004270165) excludes no-result games.

## Cricket laws and conventions

- MCC Laws, Law 16, The result (<https://www.lords.org/mcc/the-laws/the-result>): win, tie, draw. The Laws have no "no result"; leagues record it, so the app does.
- ICC Men's Standard ODI Playing Conditions (July 2025) for DLS; the exact "(DLS method)" wording is **not verified**, so captions say "(DLS)".
- Hat-trick: not defined in the MCC Laws (only secondary sources), so it's never derived from a scorecard; the reviewer marks it.
- Lord's honours boards (<https://www.lords.org/lords/our-history/about-honours-boards>) recognise a century and five wickets in an innings, which matches the milestones used.

## Football

- **FA Standard Code of Rules 2026/27** (adult: <https://www.thefa.com/-/media/files/thefaportal/governance-docs/rules-of-the-association/2026-27/section-29---standard-code-of-rules.ashx>): Rule 22(A) three points for a win, one for a draw; Rule 20(E) a match awarded "without the awarding of goals". Same text checked in the 2025/26 edition.
- **FA Youth Standard Code** (<https://www.thefa.com/-/media/files/thefaportal/governance-docs/rules-of-the-association/2026-27/section-30---standard-code-of-rules-for-mini-soccer-and-youth-football-competitions.ashx>): Rule 21(D), no results, scores or league tables published for U7–U11. Youth tables separate teams by points only.
- **FA Full-Time**: no API. Its embeddable code snippets were moved from public pages into team admin (Full-Time Admin › Media › Code Snippets) to reduce scraping, which had severely affected site performance (<https://grassrootstechnology.thefa.com/support/solutions/articles/48001158072>). A "Secure API Access" idea is deferred. FA terms of use: <https://www.thefa.com/public/terms>. **The app never fetches from Full-Time.**
- Full-Time player stats (article 48001026721): penalties are recorded separately from goals (total = goals + penalties); no statement on own goals, so the app credits own goals to the team, never a player.
- IFAB Law 10 (<https://www.theifab.com/laws/latest/determining-the-outcome-of-a-match/>): no mention of own goals.

## Spreadsheet parsers (September 2026)

- read-excel-file 9.3.10 (MIT): universal build 49.5 KB minified, 15.5 KB gzipped (fflate bundled); `npm audit` clean. Chosen.
- SheetJS `xlsx` on npm: stuck at 0.18.5 with published advisories (prototype pollution, ReDoS); `read` + `utils` bundle to about 340 KB minified, 113 KB gzipped. Newer versions only from SheetJS's own CDN.
- ExcelJS: larger again, and writes files, which isn't needed.
