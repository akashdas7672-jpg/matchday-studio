// Ported from Sponsor Proof (akashdas-dasnogood/sponsor-proof-with-git@d6f5cf3): the fictional sample
// (public/samples/*.csv plus lib/sample.ts), converted by script to a fixture with the same import
// rules (identical repeats collapse; conflicting repeats keep the first row and record a conflict).
import type { Commitment, ConflictRecord, Dataset, Evidence, SocialMetric } from "@/lib/proof/types";

export const SAMPLE_SETTINGS = {
  club_name: "Riverside Athletic",
  sponsor_name: "Millbrook Hardware Co.",
  period_start: "2026-03-01",
  period_end: "2026-08-31",
  as_of: "2026-08-15",
  reviewer_name: "Sam Rivera (club secretary, fictional)",
};
export const SAMPLE_REVIEWED_AT = "2026-08-15T10:00:00.000Z";
export const SAMPLE_VERIFIED: Record<string, string> = {
  "E001": "Photo checked against the home match list.",
  "E002": "Photo checked against the home match list.",
  "E003": "Photo checked against the home match list.",
  "E004": "Photo checked against the home match list.",
  "E005": "Photo checked against the home match list.",
  "E006": "Photo checked against the home match list.",
  "E007": "Photo checked against the home match list.",
  "E008": "Photo checked against the home match list.",
  "E009": "Photo checked against the home match list.",
  "E010": "Photo checked against the home match list.",
  "E011": "Extra home match added after the cup draw.",
  "E012": "Post opened and sponsor tag confirmed.",
  "E013": "Post opened and sponsor tag confirmed.",
  "E014": "Post opened; one post, not two. Conflicting import row was wrong.",
  "E015": "Post opened and sponsor tag confirmed.",
  "E016": "Post opened and sponsor tag confirmed.",
  "E018": "Printed copy on file.",
  "E019": "Printed copy on file.",
  "E020": "Printed copy on file.",
  "E021": "Printed copy on file (same programme as E020, see duplicate flag).",
  "E022": "Printed copy on file.",
  "E023": "Printed copy on file.",
  "E026": "Screenshot checked.",
  "E027": "Screenshot checked.",
  "E028": "Screenshot checked.",
  "E029": "Screenshot checked.",
  "E031": "Pre-season friendly; outside the reporting period so it will not count."
};
const COMMITMENTS: Commitment[] = [
  {
    "commitment_id": "C001",
    "sponsor": "Millbrook Hardware Co.",
    "description": "Pitch-side banner displayed at home matches",
    "quantity_promised": 10,
    "unit": "matches",
    "due_date": "2026-08-01"
  },
  {
    "commitment_id": "C002",
    "sponsor": "Millbrook Hardware Co.",
    "description": "Sponsor-tagged posts on the club Instagram account",
    "quantity_promised": 8,
    "unit": "posts",
    "due_date": "2026-07-31"
  },
  {
    "commitment_id": "C003",
    "sponsor": "Millbrook Hardware Co.",
    "description": "Half-page advert in the printed match-day programme",
    "quantity_promised": 6,
    "unit": "programmes",
    "due_date": "2026-07-31"
  },
  {
    "commitment_id": "C004",
    "sponsor": "Millbrook Hardware Co.",
    "description": "Sponsor stall at the Riverside summer fair",
    "quantity_promised": 1,
    "unit": "events",
    "due_date": "2026-06-20"
  },
  {
    "commitment_id": "C005",
    "sponsor": "Millbrook Hardware Co.",
    "description": "Sponsor mention in the monthly members newsletter",
    "quantity_promised": 4,
    "unit": "newsletters",
    "due_date": "2026-07-31"
  },
  {
    "commitment_id": "C006",
    "sponsor": "Millbrook Hardware Co.",
    "description": "Naming rights for the end-of-season awards night",
    "quantity_promised": 1,
    "unit": "events",
    "due_date": "2026-09-12"
  },
  {
    "commitment_id": "C007",
    "sponsor": "Millbrook Hardware Co.",
    "description": "Sponsor logo on the club website homepage",
    "quantity_promised": 6,
    "unit": "months",
    "due_date": "2026-08-31"
  }
];
const EVIDENCE: Evidence[] = [
  {
    "evidence_id": "E001",
    "commitment_id": "C001",
    "date": "2026-03-07",
    "quantity": 1,
    "unit": "matches",
    "source_reference": "photos/2026-03-07-banner.jpg",
    "status": "unverified"
  },
  {
    "evidence_id": "E002",
    "commitment_id": "C001",
    "date": "2026-03-21",
    "quantity": 1,
    "unit": "matches",
    "source_reference": "photos/2026-03-21-banner.jpg",
    "status": "unverified"
  },
  {
    "evidence_id": "E003",
    "commitment_id": "C001",
    "date": "2026-04-04",
    "quantity": 1,
    "unit": "matches",
    "source_reference": "photos/2026-04-04-banner.jpg",
    "status": "unverified"
  },
  {
    "evidence_id": "E004",
    "commitment_id": "C001",
    "date": "2026-04-18",
    "quantity": 1,
    "unit": "matches",
    "source_reference": "photos/2026-04-18-banner.jpg",
    "status": "unverified"
  },
  {
    "evidence_id": "E005",
    "commitment_id": "C001",
    "date": "2026-05-02",
    "quantity": 1,
    "unit": "matches",
    "source_reference": "photos/2026-05-02-banner.jpg",
    "status": "unverified"
  },
  {
    "evidence_id": "E006",
    "commitment_id": "C001",
    "date": "2026-05-16",
    "quantity": 1,
    "unit": "matches",
    "source_reference": "photos/2026-05-16-banner.jpg",
    "status": "unverified"
  },
  {
    "evidence_id": "E007",
    "commitment_id": "C001",
    "date": "2026-05-30",
    "quantity": 1,
    "unit": "matches",
    "source_reference": "photos/2026-05-30-banner.jpg",
    "status": "unverified"
  },
  {
    "evidence_id": "E008",
    "commitment_id": "C001",
    "date": "2026-06-13",
    "quantity": 1,
    "unit": "matches",
    "source_reference": "photos/2026-06-13-banner.jpg",
    "status": "unverified"
  },
  {
    "evidence_id": "E009",
    "commitment_id": "C001",
    "date": "2026-06-27",
    "quantity": 1,
    "unit": "matches",
    "source_reference": "photos/2026-06-27-banner.jpg",
    "status": "unverified"
  },
  {
    "evidence_id": "E010",
    "commitment_id": "C001",
    "date": "2026-07-11",
    "quantity": 1,
    "unit": "matches",
    "source_reference": "photos/2026-07-11-banner.jpg",
    "status": "unverified"
  },
  {
    "evidence_id": "E011",
    "commitment_id": "C001",
    "date": "2026-07-25",
    "quantity": 1,
    "unit": "matches",
    "source_reference": "photos/2026-07-25-banner.jpg",
    "status": "unverified"
  },
  {
    "evidence_id": "E012",
    "commitment_id": "C002",
    "date": "2026-03-15",
    "quantity": 1,
    "unit": "posts",
    "source_reference": "https://instagram.example/p/rvs-101",
    "status": "unverified"
  },
  {
    "evidence_id": "E013",
    "commitment_id": "C002",
    "date": "2026-04-12",
    "quantity": 1,
    "unit": "posts",
    "source_reference": "https://instagram.example/p/rvs-102",
    "status": "unverified"
  },
  {
    "evidence_id": "E014",
    "commitment_id": "C002",
    "date": "2026-05-10",
    "quantity": 1,
    "unit": "posts",
    "source_reference": "https://instagram.example/p/rvs-103",
    "status": "unverified"
  },
  {
    "evidence_id": "E015",
    "commitment_id": "C002",
    "date": "2026-06-14",
    "quantity": 1,
    "unit": "posts",
    "source_reference": "https://instagram.example/p/rvs-104",
    "status": "unverified"
  },
  {
    "evidence_id": "E016",
    "commitment_id": "C002",
    "date": "2026-07-05",
    "quantity": 1,
    "unit": "posts",
    "source_reference": "https://instagram.example/p/rvs-105",
    "status": "unverified"
  },
  {
    "evidence_id": "E017",
    "commitment_id": "C002",
    "date": "2026-07-19",
    "quantity": 1,
    "unit": "posts",
    "source_reference": "",
    "status": "unverified"
  },
  {
    "evidence_id": "E018",
    "commitment_id": "C003",
    "date": "2026-03-07",
    "quantity": 1,
    "unit": "programmes",
    "source_reference": "programmes/2026-03-07.pdf",
    "status": "unverified"
  },
  {
    "evidence_id": "E019",
    "commitment_id": "C003",
    "date": "2026-04-04",
    "quantity": 1,
    "unit": "programmes",
    "source_reference": "programmes/2026-04-04.pdf",
    "status": "unverified"
  },
  {
    "evidence_id": "E020",
    "commitment_id": "C003",
    "date": "2026-05-02",
    "quantity": 1,
    "unit": "programmes",
    "source_reference": "programmes/2026-05-02.pdf",
    "status": "unverified"
  },
  {
    "evidence_id": "E021",
    "commitment_id": "C003",
    "date": "2026-05-02",
    "quantity": 1,
    "unit": "programmes",
    "source_reference": "programmes/2026-05-02.pdf",
    "status": "unverified"
  },
  {
    "evidence_id": "E022",
    "commitment_id": "C003",
    "date": "2026-06-13",
    "quantity": 1,
    "unit": "programmes",
    "source_reference": "programmes/2026-06-13.pdf",
    "status": "unverified"
  },
  {
    "evidence_id": "E023",
    "commitment_id": "C003",
    "date": "2026-07-11",
    "quantity": 1,
    "unit": "programmes",
    "source_reference": "programmes/2026-07-11.pdf",
    "status": "unverified"
  },
  {
    "evidence_id": "E024",
    "commitment_id": "C005",
    "date": "2026-04-01",
    "quantity": 1,
    "unit": "newsletters",
    "source_reference": "newsletters/2026-04-members.pdf",
    "status": "unverified"
  },
  {
    "evidence_id": "E025",
    "commitment_id": "C005",
    "date": "2026-05-01",
    "quantity": 1,
    "unit": "newsletters",
    "source_reference": "newsletters/2026-05-members.pdf",
    "status": "unverified"
  },
  {
    "evidence_id": "E026",
    "commitment_id": "C007",
    "date": "2026-03-31",
    "quantity": 1,
    "unit": "months",
    "source_reference": "screenshots/homepage-2026-03-31.png",
    "status": "unverified"
  },
  {
    "evidence_id": "E027",
    "commitment_id": "C007",
    "date": "2026-04-30",
    "quantity": 1,
    "unit": "months",
    "source_reference": "screenshots/homepage-2026-04-30.png",
    "status": "unverified"
  },
  {
    "evidence_id": "E028",
    "commitment_id": "C007",
    "date": "2026-05-31",
    "quantity": 1,
    "unit": "months",
    "source_reference": "screenshots/homepage-2026-05-31.png",
    "status": "unverified"
  },
  {
    "evidence_id": "E029",
    "commitment_id": "C007",
    "date": "2026-06-30",
    "quantity": 1,
    "unit": "months",
    "source_reference": "screenshots/homepage-2026-06-30.png",
    "status": "unverified"
  },
  {
    "evidence_id": "E030",
    "commitment_id": "C007",
    "date": "2026-07-31",
    "quantity": 4,
    "unit": "weeks",
    "source_reference": "screenshots/homepage-2026-07-31.png",
    "status": "unverified"
  },
  {
    "evidence_id": "E031",
    "commitment_id": "C001",
    "date": "2026-02-20",
    "quantity": 1,
    "unit": "matches",
    "source_reference": "photos/2026-02-20-preseason-banner.jpg",
    "status": "unverified"
  },
  {
    "evidence_id": "E032",
    "commitment_id": "C001",
    "date": "2026-08-22",
    "quantity": 1,
    "unit": "matches",
    "source_reference": "photos/2026-08-22-banner.jpg",
    "status": "unverified"
  },
  {
    "evidence_id": "E033",
    "commitment_id": "C099",
    "date": "2026-06-01",
    "quantity": 1,
    "unit": "events",
    "source_reference": "photos/unknown-event.jpg",
    "status": "unverified"
  }
] as Evidence[];
const SOCIAL: SocialMetric[] = [
  {
    "platform": "instagram",
    "post_id": "rvs-101",
    "impressions": 4200,
    "engagements": 310,
    "clicks": 58
  },
  {
    "platform": "instagram",
    "post_id": "rvs-102",
    "impressions": 3900,
    "engagements": 280,
    "clicks": 41
  },
  {
    "platform": "instagram",
    "post_id": "rvs-103",
    "impressions": 5100,
    "engagements": 402,
    "clicks": 77
  },
  {
    "platform": "instagram",
    "post_id": "rvs-104",
    "impressions": 2800,
    "engagements": 190,
    "clicks": 25
  },
  {
    "platform": "instagram",
    "post_id": "rvs-105",
    "impressions": 3300,
    "engagements": 240,
    "clicks": 39
  },
  {
    "platform": "facebook",
    "post_id": "fb-2201",
    "impressions": 1900,
    "engagements": 120,
    "clicks": 22
  },
  {
    "platform": "facebook",
    "post_id": "fb-2202",
    "impressions": 2100,
    "engagements": 150,
    "clicks": 30
  }
];
const CONFLICTS: ConflictRecord[] = [
  {
    "kind": "evidence",
    "key": "E014",
    "kept_line": 15,
    "conflicting_line": 16,
    "differences": [
      "quantity"
    ],
    "kept": {
      "evidence_id": "E014",
      "commitment_id": "C002",
      "date": "2026-05-10",
      "quantity": 1,
      "unit": "posts",
      "source_reference": "https://instagram.example/p/rvs-103",
      "status": "unverified"
    },
    "conflicting": {
      "evidence_id": "E014",
      "commitment_id": "C002",
      "date": "2026-05-10",
      "quantity": 2,
      "unit": "posts",
      "source_reference": "https://instagram.example/p/rvs-103"
    }
  },
  {
    "kind": "social",
    "key": "fb-2202",
    "kept_line": 9,
    "conflicting_line": 10,
    "differences": [
      "impressions"
    ],
    "kept": {
      "platform": "facebook",
      "post_id": "fb-2202",
      "impressions": 2100,
      "engagements": 150,
      "clicks": 30
    },
    "conflicting": {
      "platform": "facebook",
      "post_id": "fb-2202",
      "impressions": 2400,
      "engagements": 150,
      "clicks": 30
    }
  }
] as ConflictRecord[];

/** The sample dataset exactly as Sponsor Proof builds it: imported rows, then the reviewer's decisions. */
export function sampleDataset(): Dataset {
  return {
    settings: { ...SAMPLE_SETTINGS },
    commitments: COMMITMENTS.map((c) => ({ ...c })),
    evidence: EVIDENCE.map((e) => (SAMPLE_VERIFIED[e.evidence_id] ? { ...e, status: "verified" as const, reviewer_note: SAMPLE_VERIFIED[e.evidence_id], reviewed_at: SAMPLE_REVIEWED_AT } : { ...e })),
    social: SOCIAL.map((s) => ({ ...s })),
    conflicts: CONFLICTS.map((c) => ({ ...c })),
    synthetic: true,
  };
}
