/**
 * High-precision safety-hazard detection & triage hazard sanitization.
 *
 * Pure module (no server-only / firebase / genkit imports) so it can be unit
 * tested directly with `npx tsx` and shared across fallback + model triage.
 *
 * Philosophy: a safety flag triggers auto-escalation, red card borders and a
 * safety banner, so precision matters more than catching ambiguous phrasing.
 * Ordinary wear-and-tear (broken chairs, wobbly legs, minor tap drips, peeling
 * paint, missing fire extinguishers, LAN cable faults) must NEVER become a
 * safety hazard. Real hazards (fire, gas leak, live electricity/shock, falling
 * ceiling/collapse, sharp jutting metal, burst-pipe flooding) must be caught
 * from both the text description and visual evidence reported by the model.
 */

export type HazardKind =
  | "fire"
  | "gas"
  | "electrical"
  | "structural"
  | "sharpMetal"
  | "flooding";

export const HAZARD_LABELS: Record<HazardKind, string> = {
  fire: "Fire hazard",
  gas: "Gas leak risk",
  electrical: "Electrical hazard",
  structural: "Falling ceiling / structural collapse risk",
  sharpMetal: "Sharp protruding metal hazard",
  flooding: "Dangerous leak / flooding risk",
};

/** Canonical display order for safety flags. */
export const HAZARD_KIND_ORDER: HazardKind[] = [
  "fire",
  "gas",
  "electrical",
  "structural",
  "sharpMetal",
  "flooding",
];

/** Hazards that justify P1 (Principal band); remaining hazards are P2 (HOD). */
export const P1_HAZARD_KINDS = new Set<HazardKind>([
  "fire",
  "gas",
  "electrical",
  "structural",
]);

function re(source: string, flags = "i"): RegExp {
  return new RegExp(source, flags.includes("g") ? flags : `${flags}g`);
}

function test(source: string | RegExp, text: string): boolean {
  const r = typeof source === "string" ? re(source) : re(source.source, source.flags.replace(/g/g, ""));
  return r.test(text);
}

/** True when the specific match at `index` in `clause` is negated or negated just after. */
function isNegated(clause: string, index: number, length: number): boolean {
  const before = clause.slice(Math.max(0, index - 36), index);
  const after = clause.slice(index + length, index + length + 28);
  const beforeNeg =
    /\b(?:no|not|never|without|none|neither|nor|absence\s+of|free\s+of)\b[^.;,!]{0,32}$/i.test(before) ||
    /\b(?:is|are|was|were)\s+not\s+(?:any\s+)?$/i.test(before);
  const afterNeg =
    /^\s*(?:is|are|was|were)\s+(?:not|n't)\s+(?:present|visible|found|seen|leaking|coming)\b/i.test(after) ||
    /^\s+(?:has|have)\s+(?:stopped|ceased)\b/i.test(after) ||
    /^\s*(?:is|are)\s+absent\b/i.test(after) ||
    /^\s+(?:already\s+)?(?:repaired|fixed)\b/i.test(after);
  return beforeNeg || afterNeg;
}

interface HazardRule {
  kind: HazardKind;
  /** Positive patterns — a match un-negated and not benign is sufficient. */
  patterns: RegExp[];
  /** Checked on a local span (±36 chars) around a match to rule out benign contexts. */
  benignSpan?: RegExp;
  /** Whole-clause co-occurrence rules (regex source strings, case-insensitive). */
  clauseRules?: { all: string[]; not?: string }[];
}

const LAN_OR_DATA_CABLE =
  /\b(?:lan|network|ethernet|rj45|internet|data\s+cable|broadband|hdmi|usb|vga|telephone\s+(?:line|wire|cable)|fiber[- ]optic|cat\s*6)\b/;
const SERIOUS_ELECTRICAL_MARKER =
  /\b(?:shock|electrocut\w*|sparking|sparks|mains|220|440|burning|burnt|charred|live\s+wire)\b/;

const RULES: HazardRule[] = [
  {
    kind: "fire",
    patterns: [
      re(String.raw`\bon\s+fire\b`),
      re(String.raw`\b(?:fire|flames?)\b`),
      re(String.raw`\bsmoke\b`),
      re(String.raw`\bsmoking\b`),
      re(String.raw`\bsmouldering\b|\bsmoldering\b`),
      re(String.raw`\b(?:blaze|blazing)\b`),
      re(String.raw`\b(?:catching|caught)\s+fire\b`),
      re(
        String.raw`\bburning\s+(?:smell|odou?r|wire|wires|insulation|plastic|cable|cables|panel|board|socket|switch|paper|wood|trash|garbage|rubbish|curtain|curtains|furniture|building|ceiling|room|material)\b`
      ),
      re(String.raw`\bsmell\s+of\s+(?:burning|something\s+burning)\b`),
    ],
    benignSpan: new RegExp(
      [
        String.raw`\bfire\s+(?:extinguishers?|alarms?|exit|exits|doors?|hydrants?|hoses?|safety|drills?|sprinklers?|protection|buckets?|fighting|suppression|resistant|proof|retardant|warden|point|station|blanket|seals?|stopping)\b`,
        String.raw`\bsmoke\s+(?:detectors?|alarms?|sensors?)\b`,
        String.raw`\bsmoking\s+(?:area|zone|room|policy|sign|cigarettes?|bidi|beedi)\b`,
        String.raw`\b(?:cigarette|beedi|bidi)\s+smoking\b`,
      ].join("|"),
      "i"
    ),
    clauseRules: [
      // Someone smoking a cigarette is not a fire hazard unless wire/material burning.
      {
        all: [String.raw`\bsomeone\s+smoking\b|\bperson\s+smoking\b|\bstudents?\s+smoking\b`],
      },
    ],
  },
  {
    kind: "gas",
    patterns: [
      re(String.raw`\b(?:gas|lpg|cng|methane|propane|butane)\s+(?:leak(?:age|ing|s)?|escape|escaping|odou?r|smell(?:ing)?)\b`),
      re(String.raw`\b(?:leak(?:age|ing|s)?|escape|escaping)\s+of\s+(?:gas|lpg|cng|methane|propane)\b`),
      re(String.raw`\bsmell(?:ing)?\s+(?:of\s+)?(?:gas|lpg|cng)\b`),
      re(String.raw`\b(?:odou?r|smell)\s+of\s+(?:gas|lpg|cng|methane)\b`),
    ],
    benignSpan: new RegExp(
      [
        String.raw`\bgas\s+leak\s+(?:alarm|detector|sensor)\b`,
        String.raw`\bno\s+gas\s+(?:leak|smell)\b`,
      ].join("|"),
      "i"
    ),
    clauseRules: [
      {
        all: [
          String.raw`\b(?:gas\s+cylinder|gas\s+pipeline|gas\s+pipe|gas\s+line|gas\s+valve|gas\s+regulator)\b`,
          String.raw`\b(?:leak\w*|hissing|smell\w*|odou?r|burst\w*|ruptur\w*|fumes?)\b`,
        ],
        not: String.raw`\bno\s+(?:gas\s+)?(?:leak|smell)\b`,
      },
    ],
  },
  {
    kind: "electrical",
    patterns: [
      re(
        String.raw`\b(?:exposed|bare|live|frayed|damaged|broken|burnt|burned|melted|charred|naked|uncovered|loose)\s+(?:copper\s+|electric\w*\s+)?(?:wires?|cables?|wiring|conductors?)\b`
      ),
      re(
        String.raw`\bwir(?:e|es|ing)\s+(?:is\s+|are\s+|was\s+|were\s+)?(?:exposed|bare|live|sparking|burning|smoking|melted|charred)\b`
      ),
      re(String.raw`\bwires?\s+without\s+(?:insulation|cover)\b`),
      re(String.raw`\bexposed\s+(?:electrical\s+)?(?:wiring|connections?|terminals?)\b`),
      re(String.raw`\bsparks?\b`),
      re(String.raw`\bsparking\b|\barcing\b`),
      re(String.raw`\b(?:electric|electrical)\s+arcs?\b`),
      re(String.raw`\belectric(?:al)?\s+shocks?\b`),
      re(String.raw`\belectrocut\w*\b`),
      re(String.raw`\b(?:got|getting|gave|giving|receiving|receive|felt|feel|feeling)\s+(?:an?\s+)?(?:electric\s+)?shock\b`),
      re(String.raw`\bshock\s+(?:from|when\s+touching|on\s+touch|while\s+touching)\b`),
      re(String.raw`\bcurrent\s+(?:leakage|passing\s+through|coming\s+(?:in|through))\b`),
      re(String.raw`\bshort[- ]circuit\w*\b`),
      re(String.raw`\belectric(?:al)?\s+hazards?\b`),
      re(String.raw`\bhanging\s+(?:live\s+)?wires?\b`),
    ],
    benignSpan: new RegExp(
      [
        String.raw`\bspark\s+(?:plugs?|arrestors?|arresters?)\b`,
        String.raw`\bno\s+(?:sparks?|short\s+circuit)\b`,
      ].join("|"),
      "i"
    ),
    clauseRules: [
      // Electrical board/switchboard with water, exposed live parts or overheating.
      {
        all: [
          String.raw`\b(?:switchboard|switch\s+board|electrical\s+panel|electric\s+panel|distribution\s+board|mcb\s+(?:box|board)|db\s+box|meter\s+box|fuse\s+box)\b`,
          String.raw`\b(?:water|leak\w*|dripping|wet|sparks?|sparking|burning|smoke|smoking|exposed|open\s+(?:cover|door|wires)|broken\s+cover)\b`,
        ],
        not: String.raw`\bno\s+(?:water|leak|sparks?)\b`,
      },
      // Water near sockets / outlets.
      {
        all: [
          String.raw`\b(?:water|leak\w*|dripping)\b`,
          String.raw`\b(?:socket|sockets|power\s+outlet|wall\s+outlet)\b`,
        ],
        not: String.raw`\bno\s+(?:water|leak)\b`,
      },
      // Flames / burning at a socket, switchboard, panel or wiring.
      {
        all: [
          String.raw`\b(?:flames?|on\s+fire|burning|charred)\b`,
          String.raw`\b(?:socket|sockets|power\s+outlet|switchboard|switch\s+board|electrical\s+panel|mcb|wiring|cables?)\b`,
        ],
        not: String.raw`\bno\s+(?:fire|flames?|burning)\b`,
      },
    ],
  },
  {
    kind: "structural",
    patterns: [
      re(String.raw`\bstructural\s+(?:collapse|instability|failure)\b`),
      re(
        String.raw`\b(?:ceiling|roof|slab|plaster|wall\s+plaster|plasterwork|lintel|parapet)\b[^.;]{0,35}\b(?:falling|fell\s+down|fallen|falls?\s+down|coming\s+down|coming\s+off|falling\s+off|chipping\s+off|crumbling|about\s+to\s+fall|about\s+to\s+collapse|caving\s+in|caved\s+in|giving\s+way|sagging|bulging|dangling|hanging\s+(?:loosely|loose|down|dangerously)|collaps\w*)\b`
      ),
      re(
        String.raw`\b(?:ceiling|roof|slab|plaster|lintel|parapet)\b[^.;]{0,20}\bpeeling\s+off\b`
      ),
      re(
        String.raw`\b(?:falling|crumbling|loose|hanging|dangling|falling\s+pieces\s+of)\s+(?:chunks?\s+of\s+)?(?:ceiling|roof|plaster|slab)\b`
      ),
      re(String.raw`\bchunks?\s+of\s+(?:ceiling|plaster|concrete)\s+(?:falling|fell)\b`),
      re(
        String.raw`\b(?:collapsing|collapsed|collapse\s+risk\s+of)\s+(?:ceiling|roof|slab|wall)\b`
      ),
      re(String.raw`\b(?:wall|roof|ceiling|building)\s+(?:about\s+to\s+collapse|about\s+to\s+cave\s+in)\b`),
    ],
    benignSpan: new RegExp(
      [
        String.raw`\bceiling\s+fans?\b`,
        String.raw`\b(?:paint|distemper|emulsion|whitewash|wallpaper)\s+(?:is\s+|are\s+)?(?:peeling|flaking|chipping)\b`,
      ].join("|"),
      "i"
    ),
    clauseRules: [
      // "broken/hanging false ceiling tile" type hazards when fall-loose language is present.
      {
        all: [
          String.raw`\b(?:false\s+ceiling|ceiling\s+tile|gypsum\s+ceiling)\b`,
          String.raw`\b(?:falling|about\s+to\s+fall|hanging\s+loose|loose\s+and\s+hanging|collapsed|broken\s+and\s+hanging)\b`,
        ],
      },
    ],
  },
  {
    kind: "sharpMetal",
    patterns: [
      re(
        String.raw`\b(?:metal|steel|iron|rebar|tmt|m\.s\.)\b[^.;]{0,28}\b(?:jutting\s+out|juts\s+out|protruding|protrudes|sticking\s+out|sticking\s+up|poking\s+out|poking\s+up|pointing\s+out|pointing\s+up|projecting\s+out)\b`
      ),
      re(
        String.raw`\b(?:protruding|jutting\s+out|sticking\s+out|pointing\s+out|poking\s+out)\s+(?:sharp\s+|rusty\s+)?(?:metal|steel|iron|rebar)\b`
      ),
      re(String.raw`\bsharp\s+(?:metal|steel|iron)\s+(?:rods?|bars?|pieces?|shards?|strips?|sheets?)\b`),
      re(String.raw`\bexposed\s+(?:steel\s+|iron\s+|rusty\s+)?(?:rebar|reinforcement\s+bars?)\b`),
      re(String.raw`\bexposed\s+(?:steel|iron|metal)\s+rods?\b`),
      re(
        String.raw`\b(?:sharp|jagged)\s+(?:metal\s+)?edges?\b[^.;]{0,25}\b(?:jutting|protruding|sticking\s+out|pointing)\b`
      ),
    ],
    benignSpan: new RegExp(
      [
        String.raw`\b(?:pencil\s+)?sharpener\b`,
        // A merely sharp metal edge on small furniture (no protruding rod/bar) is not an impalement hazard.
        String.raw`\b(?:chair|stool|desk|table|bench)\b[^.;]{0,25}\bsharp\s+metal\s+edges?\b`,
        String.raw`\bsharp\s+metal\s+edges?\b[^.;]{0,25}\b(?:chair|stool|desk|table|bench)\b`,
      ].join("|"),
      "i"
    ),
  },
  {
    kind: "flooding",
    patterns: [
      re(String.raw`\bburst\s+(?:water\s+)?pipes?\b`),
      re(String.raw`\bpipes?\s+(?:has\s+|have\s+)?burst\b`),
      re(String.raw`\bpipeline\s+(?:burst|bursting)\b`),
      re(String.raw`\bwater\s+pipe\s+(?:burst|bursting)\b`),
      re(String.raw`\bruptured\s+(?:water\s+)?pipe\b`),
      re(String.raw`\bwater\s+(?:is\s+)?(?:gushing|pouring|spouting|spraying\s+out|shooting\s+out|rushing)\b`),
      re(String.raw`\b(?:gushing|spouting)\s+water\b`),
      re(String.raw`\bjet\s+of\s+water\b`),
      re(String.raw`\bflood(?:ing|ed|s)?\b`),
      re(String.raw`\bwater[- ]?logged\b|\bwater\s+logging\b|\bwaterlogging\b`),
      re(String.raw`\binundated\b`),
      re(String.raw`\b(?:sewage|sewer|drain|drainage)\s+(?:overflow\w*|leak\w*|backflow|backing\s+up)\b`),
      re(String.raw`\boverflow\w*\s+(?:of\s+)?(?:sewage|drain|drainage)\b`),
      re(String.raw`\btoilet\s+(?:is\s+)?overflowing\b`),
      re(String.raw`\b(?:heavy|major|severe|massive|huge|continuous)\s+(?:water\s+)?(?:leak|leakage|leaking)\b`),
      re(String.raw`\bpool\s+of\s+water\b`),
      re(String.raw`\bwater\s+(?:leaking\s+into|entering)\s+(?:switchboard|electrical|panel|mcb|sockets?)\b`),
      re(String.raw`\bdangerous\s+leak\b`),
      re(
        String.raw`\bwater\s+(?:accumulating|accumulation)\s+(?:in|on)\s+(?:corridor|room|stairs|staircase|passage|lobby|classroom|lab|basement)\b`
      ),
    ],
    benignSpan: new RegExp(
      [
        String.raw`\b(?:plant\s+)?pots?\s+water\s+logging\b`,
        String.raw`\bwater\s+logging\s+in\s+(?:plant\s+)?pots?\b`,
        String.raw`\bflood\s+(?:light|lights|lighting|lamp|lamps)\b`,
      ].join("|"),
      "i"
    ),
  },
];

// Special benign handling for electrical: LAN/network/data cables are not live-wire hazards.
function isBenignElectricalSpan(span: string, matchText: string): boolean {
  if (!LAN_OR_DATA_CABLE.test(span)) return false;
  return !SERIOUS_ELECTRICAL_MARKER.test(`${matchText} ${span}`);
}

function splitClauses(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[.;\n]+|,\s*(?:but|however|although|though|yet)\b/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function ruleHitsClause(rule: HazardRule, clause: string): boolean {
  for (const pattern of rule.patterns) {
    const r = re(pattern.source, pattern.flags.replace(/g/g, ""));
    let m: RegExpExecArray | null;
    while ((m = r.exec(clause)) !== null) {
      if (isNegated(clause, m.index, m[0].length)) {
        if (m[0].length === 0) r.lastIndex++;
        continue;
      }
      const start = Math.max(0, m.index - 36);
      const end = Math.min(clause.length, m.index + m[0].length + 36);
      const span = clause.slice(start, end);
      if (rule.benignSpan && rule.benignSpan.test(span)) {
        // Benign exclusions like "fire extinguisher" or "smoke detector" should
        // only suppress the specific match they belong to — if another match
        // exists outside that benign phrase, the loop below catches it. Because
        // our span is ±36 chars, also verify the benign phrase overlaps THIS match.
        if (benignOverlapsMatch(rule, span, start, m.index, m[0].length)) {
          continue;
        }
      }
      if (rule.kind === "electrical" && isBenignElectricalSpan(span, m[0])) {
        continue;
      }
      return true;
    }
  }

  for (const cr of rule.clauseRules || []) {
    const allHit = cr.all.every((p) => {
      const r = re(p, "");
      const m = r.exec(clause);
      if (!m) return false;
      return !isNegated(clause, m.index, m[0].length);
    });
    if (!allHit) continue;
    if (cr.not && test(cr.not, clause)) continue;
    if (rule.kind === "fire") {
      // Cigarette smoking ("someone smoking") is not a fire hazard on its own.
      continue;
    }
    return true;
  }

  return false;
}

/** Checks whether a benign phrase from `benignSpan` actually overlaps the matched token range. */
function benignOverlapsMatch(
  rule: HazardRule,
  span: string,
  spanStart: number,
  matchIndex: number,
  matchLength: number
): boolean {
  if (!rule.benignSpan) return false;
  const mStart = matchIndex - spanStart;
  const mEnd = mStart + matchLength;
  const br = new RegExp(rule.benignSpan.source, "gi");
  let b: RegExpExecArray | null;
  while ((b = br.exec(span)) !== null) {
    const bStart = b.index;
    const bEnd = bStart + b[0].length;
    if (bStart < mEnd && bEnd > mStart) return true;
    if (b[0].length === 0) br.lastIndex++;
  }
  // Also handle furniture-adjacency benign rules (where furniture word is outside match but context matters).
  if (
    rule.kind === "sharpMetal" &&
    /\b(?:chair|stool|desk|table|bench)\b/.test(span) &&
    /\bsharp\s+metal\s+edges?\b/.test(span)
  ) {
    return true;
  }
  return false;
}

/** Detect canonical hazard kinds mentioned in a free-text string. */
export function detectHazardsInText(text: string): HazardKind[] {
  if (!text || !text.trim()) return [];
  const clauses = splitClauses(text);
  const found = new Set<HazardKind>();

  for (const rule of RULES) {
    for (const clause of clauses) {
      if (ruleHitsClause(rule, clause)) {
        found.add(rule.kind);
        break;
      }
    }
  }
  return HAZARD_KIND_ORDER.filter((k) => found.has(k));
}

/** Map canonical hazard kinds to their persisted label strings. */
export function hazardLabels(kinds: Iterable<HazardKind>): string[] {
  const set = new Set(kinds);
  return HAZARD_KIND_ORDER.filter((k) => set.has(k)).map((k) => HAZARD_LABELS[k]);
}

/** True when the description is a furniture/furnishing repair (chair, desk, bench, etc.). */
export function isFurnitureIssue(description: string): boolean {
  return /\b(?:chairs?|desks?|benches?|stools?|tables?|furniture|cupboards?|wardrobes?|cabinets?|drawers?|bookshelves|shelves|wooden|plywood)\b/i.test(
    description || ""
  );
}

/** Minor/cosmetic non-hazard phrasing (minor drip, slight stain, cosmetic crack…). */
export function isMinorRoutineIssue(description: string): boolean {
  const t = description || "";
  if (/\b(?:urgent|emergency|critical|flooding|burst|gushing|overflowing|collapse)\b/i.test(t))
    return false;
  return /\b(?:minor|slight|small\s+drip|tiny|drip|dripping|cosmetic)\b/i.test(t);
}

/**
 * Single sanitization funnel for AI triage output (and fallback guardrails):
 * - Spam → no safety flags, P5.
 * - Safety flags are ONLY canonical real hazards found in the text description,
 *   in specific model-flagged strings (visual observations), or in a relevant
 *   photo summary — vague flags like "Injury risk" / "Safety hazard" on a broken
 *   chair are dropped, so no red borders, banners, or auto-escalation fire.
 * - Priority: fire/gas/electrical/structural → P1; sharp-metal/flooding → P2;
 *   no hazard → never P1 (floored ≥2), and furniture-only issues floored ≥3.
 */
export function sanitizeTriageHazards(opts: {
  description: string;
  suggestedPriority: number;
  modelFlags?: string[] | null;
  photoSummary?: string | null;
  photoQuality?: string | null;
  isSpam: boolean;
}): { safetyFlags: string[]; suggestedPriority: number } {
  if (opts.isSpam) return { safetyFlags: [], suggestedPriority: 5 };

  const kinds = new Set<HazardKind>();
  for (const k of detectHazardsInText(opts.description || "")) kinds.add(k);

  for (const f of opts.modelFlags || []) {
    if (typeof f !== "string" || !f.trim()) continue;
    for (const k of detectHazardsInText(f)) kinds.add(k);
  }

  if (
    opts.photoSummary &&
    opts.photoQuality !== "irrelevant" &&
    opts.photoQuality !== "mismatch"
  ) {
    for (const k of detectHazardsInText(opts.photoSummary)) kinds.add(k);
  }

  const orderedKinds = HAZARD_KIND_ORDER.filter((k) => kinds.has(k));
  const safetyFlags = orderedKinds.map((k) => HAZARD_LABELS[k]);

  let p = Math.round(Number(opts.suggestedPriority));
  if (!Number.isFinite(p)) p = 3;
  p = Math.min(5, Math.max(1, p));

  if (orderedKinds.some((k) => P1_HAZARD_KINDS.has(k))) {
    p = 1;
  } else if (orderedKinds.length > 0) {
    p = 2;
  } else {
    p = Math.max(2, p);
    if (isFurnitureIssue(opts.description || "") || isMinorRoutineIssue(opts.description || "")) {
      p = Math.max(3, p);
    }
  }

  return { safetyFlags, suggestedPriority: p };
}
