import "server-only";

import type { Part } from "genkit";
import { adminDb } from "../firebaseAdmin";
import { escalateForSafety } from "../issueMachine";
import { notifyMany } from "../notifications";
import { aiEnabled, getGenkit, triageModelChain, normalizeModelRef } from "./genkit";
import { detectHazardsInText, hazardLabels, sanitizeTriageHazards } from "./safetyHazards";

export interface TriageResult {
  category: string;
  suggestedPriority: number;
  reasons: string[];
  photoSummary?: string;
  photoQuality?: "relevant" | "irrelevant" | "low_quality" | "mismatch";
  safetyFlags: string[];
  isSpam?: boolean;
  spamReasons?: string[];
  modelUsed?: string;
}

/** Load an uploaded issue image's base64 payload from Firestore.
 *  `imageUrl` is typically `/api/images/{uuid}` → `imageBlobs/{uuid}`. */
async function loadImageBlob(imageUrl?: string): Promise<{ data: string; mimeType: string } | null> {
  if (!imageUrl) return null;
  const m = imageUrl.match(/\/images\/([a-f0-9-]{8,})/i);
  if (!m) return null;
  try {
    const snap = await adminDb().doc(`imageBlobs/${m[1]}`).get();
    if (!snap.exists) return null;
    const d = snap.data();
    if (!d?.data) return null;
    return { data: d.data, mimeType: d.contentType || "image/jpeg" };
  } catch {
    return null;
  }
}

/**
 * Deterministic spam check. Catches the obvious stuff (keyboard mashing,
 * character runs, placeholder/test messages, promotional off-topic content)
 * even when the model call is unavailable or rate-limited. The AI triage
 * prompt handles the subtler cases.
 */
export function spamCheck(text: string): { isSpam: boolean; reasons: string[] } {
  const raw = (text || "").trim();
  const t = raw.toLowerCase().replace(/\s+/g, " ").trim();
  const reasons: string[] = [];
  if (!t) return { isSpam: true, reasons: ["empty description"] };

  const compact = t.replace(/[^a-z0-9]/g, "");
  if (/(.)\1{4,}/.test(compact)) reasons.push("repeated characters (possible keyboard mashing)");

  const words = t.split(/[^a-z0-9]+/).filter(Boolean);

  // Keyboard mashing ("asdf", "asdfjkl", "qwerty"…)
  const KEYMASH = ["asdf", "asdfjkl", "asdfgh", "qwerty", "qwertz", "qwer", "zxcv", "lkjh", "poiu", "fdsa", "hjkl", "asdfghjkl"];
  if (words.some((w) => w.length >= 4 && KEYMASH.some((k) => w.includes(k)))) {
    reasons.push("random keyboard mash detected");
  }

  // Low real-word ratio → gibberish
  const alpha = words.filter((w) => /[a-z]/.test(w));
  const real = alpha.filter((w) => /[aeiouy]/.test(w));
  if (alpha.length >= 3 && real.length / alpha.length < 0.5) {
    reasons.push("low real-word ratio (possible gibberish)");
  }

  // Placeholder / test / filler dominated
  const FILLER = [
    "test", "testing", "tester", "tested", "asdf", "qwerty", "lorem", "ipsum",
    "abc", "xyz", "random", "nothing", "dummy", "fake", "junk", "spam", "blah",
    "lol", "hii", "hiii", "hello", "hey", "hi", "na", "n/a", "none", "filler",
  ];
  const fillerHits = alpha.filter((w) => FILLER.includes(w)).length;
  if (alpha.length > 0 && alpha.length <= 8 && fillerHits >= Math.ceil(alpha.length / 2)) {
    reasons.push("mostly placeholder or filler words");
  }
  if (alpha.length <= 3 && /^(test|testing|asdf|qwerty|lorem|random|nothing|hello|hey|hi+|abc|xyz|spam|lol|filler)([\s,!.]+.*)?$/i.test(t)) {
    reasons.push("looks like a test message");
  }

  // Promotional / off-topic advertising
  const ADS = [
    "discount", "offers", "offer", "promo", "promotion", "limited time", "buy one",
    "get one free", "free", "visit our", "shop", "cheap", "deal", "subscribe",
    "click here", "website", "win", "prize", "bitcoin", "loan", "cash prize",
  ];
  const adHits = ADS.filter((a) => t.includes(a));
  if (adHits.length >= 2) reasons.push(`promotional / off-topic content (${adHits.join(", ")})`);

  // Highly repetitive ("spam spam spam spam")
  const freq: Record<string, number> = {};
  for (const w of alpha) freq[w] = (freq[w] || 0) + 1;
  const topFreq = Math.max(0, ...Object.values(freq));
  if (alpha.length >= 6 && topFreq / alpha.length >= 0.6) reasons.push("highly repetitive content");

  return { isSpam: reasons.length > 0, reasons };
}

const CATEGORIES = ["Electrical", "Plumbing", "HouseKeeping", "General", "IT"];

const KEYWORDS: Record<string, { words: string[]; priority: number }> = {
  Electrical: {
    words: [
      "power", "light", "bulb", "tube light", "socket", "switch", "fan", "ac",
      "air conditioning", "air conditioner", "wiring", "short circuit",
      "tripping", "voltage", "inverter", "generator", "cable", "led",
      "breaker", "fuse", "plug", "electric", "electrical",
    ],
    priority: 3,
  },
  Plumbing: {
    words: [
      "water", "leak", "leaking", "pipe", "tap", "toilet", "flush", "drain",
      "sewer", "sewage", "sink", "washbasin", "damp", "moisture", "overflow",
      "faucet", "clogged", "clog", "pipeline", "cistern", "geyser", "bathroom",
    ],
    priority: 3,
  },
  HouseKeeping: {
    words: [
      "clean", "cleaning", "garbage", "trash", "waste", "dust", "cobweb",
      "spill", "stain", "rodent", "pest", "mosquito", "litter", "foul smell",
      "unhygienic", "sweeping", "swab", "spider",
    ],
    priority: 3,
  },
  IT: {
    words: [
      "computer", "laptop", "internet", "wifi", "wi-fi", "network", "printer",
      "projector", "display", "server", "password", "software", "mouse",
      "keyboard", "email", "login", "system", "screen", "pc", "monitor",
      "lan", "router", "ethernet",
    ],
    priority: 3,
  },
  General: {
    words: [
      "door", "window", "furniture", "chair", "desk", "lock", "paint", "wall",
      "ceiling", "crack", "floor", "tile", "bench", "broken", "damaged",
      "stair", "railing", "glass", "signboard", "clamp", "fitting",
    ],
    priority: 4,
  },
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

interface FallbackOpts {
  categories?: string[];
  categoryDetails?: { name: string; description?: string }[];
}

export function fallbackTriage(description: string, hasImage = false, opts?: FallbackOpts): TriageResult {
  const spam = spamCheck(description);
  if (spam.isSpam) {
    return {
      category: opts?.categories?.[0] || "General",
      suggestedPriority: 5,
      reasons: [...spam.reasons, "Rated P5 — possible spam, flag for review"],
      safetyFlags: [],
      isSpam: true,
      spamReasons: spam.reasons,
      photoQuality: hasImage ? "irrelevant" : undefined,
    };
  }

  const text = description.toLowerCase();
  const allowed = opts?.categories?.length ? opts.categories : CATEGORIES;

  // Weighted scoring: count word-boundary hits per category, weight by specificity
  const scores: Record<string, { score: number; hits: string[]; basePriority: number }> = {};
  for (const [cat, cfg] of Object.entries(KEYWORDS)) {
    let score = 0;
    const hits: string[] = [];
    for (const w of cfg.words) {
      const regex = new RegExp(`\\b${escapeRegExp(w)}\\b`);
      const matches = text.match(regex);
      if (matches) {
        score += matches.length * (10 - cfg.words.indexOf(w)); // earlier words = more specific
        hits.push(w);
      }
    }
    if (score > 0) scores[cat] = { score, hits, basePriority: cfg.priority };
  }

  // Pick category with highest score; tie-break by lower basePriority (more urgent), then non-General
  let category = allowed[0] || "General";
  let priority = 3;
  let bestScore = -1;
  let bestBasePriority = Infinity;
  let matched: string[] = [];

  for (const [cat, data] of Object.entries(scores)) {
    // Map to allowed categories (case-insensitive)
    const allowedMatch = allowed.find((a) => a.toLowerCase() === cat.toLowerCase());
    const effectiveCat = allowedMatch || cat;
    if (
      data.score > bestScore ||
      (data.score === bestScore && data.basePriority < bestBasePriority) ||
      (data.score === bestScore && data.basePriority === bestBasePriority && effectiveCat !== "General" && category === "General")
    ) {
      bestScore = data.score;
      bestBasePriority = data.basePriority;
      category = effectiveCat;
      priority = data.basePriority;
      matched = data.hits;
    }
  }

  // If no keyword match, use reporter's category if it's in allowed list
  if (bestScore === -1 && opts?.categoryDetails) {
    // No strong keyword signal — leave at default (first allowed category, P3)
    priority = 3;
  }

  const kinds = detectHazardsInText(description);
  // Hazard-specific routing overrides for clear hazard types so the right
  // trade (Electrical / Plumbing) gets the ticket even with unusual wording.
  if (kinds.includes("electrical")) {
    const allowedMatch = allowed.find((a) => a.toLowerCase() === "electrical");
    category = allowedMatch || "Electrical";
    priority = 3;
  } else if (kinds.includes("gas") || kinds.includes("flooding")) {
    const allowedMatch = allowed.find((a) => a.toLowerCase() === "plumbing");
    category = allowedMatch || "Plumbing";
    priority = 3;
  }

  const safetyFlags = hazardLabels(kinds);
  if (kinds.length) {
    priority = 1; // sanitizeTriageHazards below assigns exact P1/P2 per hazard kind
  } else {
    // More precise urgency detection — require scope/impact words, not just "urgent"
    const hasStrongUrgency = /\b(urgent|immediately|emergency|danger|critical)\b/.test(text) &&
      /\b(cannot use|can't use|completely down|blocked|evacuat|everyone|all floors|building|entire|whole)\b/.test(text);
    if (hasStrongUrgency) {
      priority = Math.min(priority, 2);
    }
    // Minor/cosmetic phrasing
    if (/\b(minor|cosmetic|slight|small drip|tiny|aesthetic|surface stain|peeling paint)\b/.test(text)) {
      priority = Math.max(priority, 4);
    }
  }

  const clean = sanitizeTriageHazards({
    description,
    suggestedPriority: priority,
    modelFlags: [],
    isSpam: false,
  });
  priority = clean.suggestedPriority;

  const reasons: string[] = [];
  if (matched.length) reasons.push(`Matches "${matched[0]}" → ${category}`);
  if (clean.safetyFlags.length) reasons.push(`Safety hazard detected: ${clean.safetyFlags.join(", ")}`);
  reasons.push(`Rated P${priority} — ${priority <= 2 ? "requires fast response" : "routine maintenance"}`);

  return {
    category,
    suggestedPriority: priority,
    reasons,
    photoSummary:
      "Photo attached — an image was provided; visual quality could not be assessed without the AI model.",
    photoQuality: hasImage ? "relevant" : undefined,
    safetyFlags,
  };
}

/**
 * F1 — Auto-triage with photo inspection. Reads text + optional photo and
 * returns a category (constrained to the configured list), priority and
 * safety flags. Runs async after submission; writes aiSuggestion only.
 */
export async function triageFlow(
  input: {
    description: string;
    imageUrl?: string;
    department: string;
    categories?: string[];
    // New richer context for better triage decisions
    title?: string;
    location?: string;
    reporterCategory?: string;
    reporterPriority?: number;
    categoryDetails?: { name: string; description?: string }[];
  },
  opts?: { triageModel?: string; enabled?: boolean }
): Promise<TriageResult> {
  if (!aiEnabled(opts?.enabled)) return fallbackTriage(input.description, Boolean(input.imageUrl));

  const ai = await getGenkit();
  const { z } = await import("genkit");
  const allowed = input.categories?.length ? input.categories : CATEGORIES;

  const image = await loadImageBlob(input.imageUrl);

  const schema = z.object({
    category: z.enum(allowed as [string, ...string[]]),
    suggestedPriority: z.number().int().min(1).max(5),
    reasons: z.array(z.string()),
    photoSummary: z.string().optional(),
    photoQuality: z.enum(["relevant", "irrelevant", "low_quality", "mismatch"]).optional(),
    safetyFlags: z.array(z.string()),
    isSpam: z.boolean().optional().default(false),
    spamReasons: z.array(z.string()).optional().default([]),
  });

  // Build structured context for the prompt
  const contextParts: string[] = [];
  if (input.title) contextParts.push(`TITLE: ${input.title}`);
  contextParts.push(`REPORTER DESCRIPTION:\n${input.description || "(empty)"}`);
  if (input.department) contextParts.push(`DEPARTMENT: ${input.department}`);
  if (input.location) contextParts.push(`LOCATION: ${input.location}`);
  if (input.reporterCategory) contextParts.push(`REPORTER'S INITIAL CATEGORY: ${input.reporterCategory} (may be wrong — verify independently)`);
  if (input.reporterPriority) contextParts.push(`REPORTER'S INITIAL PRIORITY: P${input.reporterPriority}`);
  if (input.categoryDetails?.length) {
    const catLines = input.categoryDetails.map((c) => `- ${c.name}${c.description ? `: ${c.description}` : ""}`).join("\n");
    contextParts.push(`ACTIVE CATEGORIES WITH DESCRIPTIONS:\n${catLines}`);
  } else if (allowed.length) {
    contextParts.push(`ACTIVE CATEGORIES: ${allowed.join(", ")}`);
  }

  const promptParts: Part[] = [{ text: contextParts.join("\n\n") }];
  if (image) {
    promptParts.push({ media: { url: `data:${image.mimeType};base64,${image.data}` } });
  }

  // Try a chain of providers/models so a single quota/RateLimit error (429) on
  // one model doesn't silently drop us to the fallback classifier. The
  // admin-configured `config.ai.triageModel` leads the chain when set (AI-4).
  const configured = opts?.triageModel;
  const models = [...new Set([
    ...(configured ? [normalizeModelRef(configured)] : []),
    ...triageModelChain(),
  ])];

  for (const model of models) {
    // Per-attempt timeout to prevent hanging on slow/unhealthy models
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const isGoogle = model.startsWith("googleai/");
    try {
      const res = await ai.generate({
        model,
        system: `You are a campus maintenance triage assistant. Map the issue to exactly ONE category from: ${allowed.join(", ")}.

First decide if the submission is SPAM: test/placeholder messages, keyboard mashing, gibberish, incoherent text, off-topic advertising or promotions, or content with no real maintenance request. If it is spam, set isSpam=true, add a short explanation to spamReasons, set suggestedPriority=5, set safetyFlags=[], and still pick the closest category for filing.

If a photo is provided, inspect it carefully and describe in photoSummary what you actually see: the object(s), damage, condition and surroundings. Judge the situation contextually from BOTH the photo and the written description together — never ignore either one, and check whether they agree or contradict each other. Set photoQuality to exactly one of: "relevant" (photo shows the reported issue), "irrelevant" (unrelated to the report — e.g. a screenshot, face/selfie, document or text-only image), "low_quality" (blurry, dark, cut-off or unreadable), or "mismatch" (photo shows something other than what the text describes).

SAFETY FLAGS (safetyFlags) — BE EXTREMELY STRICT AND HIGH-PRECISION:
safetyFlags is ONLY for genuine, immediate safety hazards that endanger people. Non-empty safetyFlags triggers automatic emergency escalation, red hazard borders, and safety banners, so false positives are harmful.
Allowed hazards ONLY (use clear specific wording):
1. Fire hazard: visible flames, active fire, smoke coming from equipment/building, burning smell from wiring/appliances. NOT fire extinguishers, fire alarms, fire exits, smoke detectors, or someone smoking a cigarette.
2. Gas leak risk: actual gas smell/odour, hissing gas pipe or cylinder, confirmed gas leak. NOT a gas stove/burner not working or a gas cylinder merely present with no leak.
3. Electrical hazard: exposed/bare/live wires, sparks or sparking from sockets/wires/panels, electric shock reports, short circuit burning, water entering or near switchboards/electrical panels/sockets. NOT a broken LAN/ethernet/data cable, dead tube light, non-working fan, or ordinary electrical repair with no exposed live parts.
4. Falling ceiling / structural collapse risk: ceiling plaster or slabs falling/crumbling/detached, ceiling or roof sagging/bulging/about to collapse, hanging loose ceiling tiles above people. NOT peeling paint, hairline cracks, or a broken ceiling fan.
5. Sharp protruding metal hazard: sharp metal rods, rebar, steel bars or jagged metal sheets jutting out/protruding/pointing into walkways or at body height where someone can be cut or impaled. NOT a broken chair, wobbly chair leg, wooden splinter, or merely sharp furniture edge.
6. Dangerous leak / flooding risk: burst pipe gushing water, flooding/waterlogging of corridors/rooms/stairs, sewage overflow, heavy water leak spreading across floors. NOT a minor dripping tap, small sink drip, minor seepage/damp wall, or water stain.

NEVER put generic labels like "Injury risk", "Safety hazard", "Water damage risk", or "Slip risk" in safetyFlags — list the specific hazard from the 6 categories above, or leave safetyFlags=[] when none apply. When in doubt whether something is a minor maintenance fault vs a true danger, prefer routine maintenance (safetyFlags=[]) unless the danger is clear.

CATEGORY SELECTION — category = the trade that fixes the ROOT CAUSE (independent of hazard severity):
- Electrical: power, lights, sockets, wiring, AC units, fans, generators, breakers, fuses, inverters, cables. AC cooling issue → Electrical. AC water drip → Electrical (drain line), not Plumbing.
- Plumbing: taps, toilets, flush valves, drains, sinks, pipes, cisterns, geysers, sewage, bathroom leaks. Tap/pipe leak → Plumbing. Burst pipe → Plumbing.
- HouseKeeping: cleaning, garbage, waste, dust, cobwebs, spills, stains, pests, rodents, mosquitoes, litter, sweeping, swabbing. Garbage/pests/stains → HouseKeeping.
- General: doors, windows, furniture (chairs, desks, benches), locks, paint, walls, ceilings, floors, tiles, stairs, railings, glass, signboards, clamps, fittings. Broken chair → General. Peeling paint → General.
- IT: computers, laptops, internet, Wi-Fi, network, printers, projectors, displays, servers, passwords, software, mice, keyboards, email, login, screens, LAN, routers, ethernet, HDMI. Projector/HDMI/Wi-Fi → IT, not Electrical.

HAZARD-TRADE OVERRIDES (when a clear hazard exists, the responsible trade gets the ticket):
- Electrical hazard (sparks, exposed wires, water near panel) → Electrical category + electrical safetyFlag.
- Gas leak → Plumbing category + gas safetyFlag.
- Flooding/burst pipe → Plumbing category + flooding safetyFlag.
- Falling ceiling → General category + structural safetyFlag.
- Sharp metal → General category + sharpMetal safetyFlag.

Priority rubric (aligned with PRIORITY_LABEL & SLA_DEFAULTS):
P1 Critical = life-safety emergency (fire, gas, electrical shock/live wiring/sparks, collapsing ceiling) — MUST have matching safetyFlag.
P2 High = urgent high-impact non-emergency OR dangerous leak/sharp metal hazard (has sharpMetal/flooding safetyFlag) OR essential shared service completely down with wide blast radius / egress blocked.
P3 Medium = standard localized functional fault (default for ordinary broken fan/light/AC/projector/chair/tap leak without flooding).
P4 Low = minor low-impact fault with workaround (small drip, loose handle, small crack).
P5 Minor = cosmetic/aesthetic only (peeling paint, stain, surface scuff) OR spam (isSpam=true always P5, safetyFlags=[]).
Never assign P1 to furniture, minor leak, or when safetyFlags is empty. Don't boost to P2 on bare word "urgent" alone — require scope impact or strong urgency with clear consequence.

Few-shot examples:
- "Sparks coming from socket in Room 301" → Electrical, P1, [electrical]
- "Burst pipe flooding corridor near Lab 2" → Plumbing, P2, [flooding]
- "Projector not turning on in Auditorium" → IT, P3, []
- "Chair leg broken in Library" → General, P3, []
- "Peeling paint on hallway wall" → General, P5, []
- "Test test test" → General, P5, [], isSpam=true

If no photo is provided, omit photoSummary and photoQuality. Return ONLY structured JSON.`,
        prompt: promptParts,
        output: { schema, format: "json" },
        config: {
          temperature: 0.1,
          maxOutputTokens: 2048,
          ...(isGoogle ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
        },
        abortSignal: controller.signal,
      });

      clearTimeout(timer);
      const out = res.output as TriageResult | undefined;
      if (!out || !out.category) {
        console.warn(`triageFlow: empty output from ${model}, trying next`);
        continue;
      }
      const heur = spamCheck(input.description);
      const aiSpam = Boolean(out.isSpam);
      const spam = heur.isSpam || aiSpam;
      const spamReasons = [...heur.reasons, ...(out.spamReasons || [])];

      // Map AI category to allowed list (case-insensitive fallback)
      let category = out.category;
      if (!allowed.includes(category)) {
        const match = allowed.find((a) => a.toLowerCase() === category.toLowerCase());
        if (match) category = match;
        else category = allowed[0];
      }

      const clean = sanitizeTriageHazards({
        description: input.description,
        suggestedPriority: out.suggestedPriority,
        modelFlags: out.safetyFlags,
        photoSummary: out.photoSummary,
        photoQuality: out.photoQuality,
        isSpam: spam,
      });
      const reasons = [...(out.reasons || [])];
      if (!spam && (out.safetyFlags?.length || 0) > 0 && clean.safetyFlags.length === 0) {
        reasons.push("Safety review: no immediate safety hazard confirmed — routed as routine maintenance");
      }
      if (clean.safetyFlags.length) {
        reasons.push(`Safety hazard confirmed: ${clean.safetyFlags.join(", ")}`);
      }
      return {
        ...out,
        category,
        safetyFlags: clean.safetyFlags,
        suggestedPriority: clean.suggestedPriority,
        reasons,
        isSpam: spam,
        spamReasons,
        modelUsed: model,
      };
    } catch (e) {
      clearTimeout(timer);
      const err = e as Error;
      // Retry once without thinkingConfig if the error mentions thinking
      if (isGoogle && err.message?.toLowerCase().includes("thinking")) {
        try {
          const retryController = new AbortController();
          const retryTimer = setTimeout(() => retryController.abort(), 12000);
          const res = await ai.generate({
            model,
            system: `You are a campus maintenance triage assistant. Map the issue to exactly ONE category from: ${allowed.join(", ")}. ...`,
            prompt: promptParts,
            output: { schema, format: "json" },
            config: { temperature: 0.1, maxOutputTokens: 2048 },
            abortSignal: retryController.signal,
          });
          clearTimeout(retryTimer);
          const out = res.output as TriageResult | undefined;
          if (out?.category) {
            const heur = spamCheck(input.description);
            const aiSpam = Boolean(out.isSpam);
            const spam = heur.isSpam || aiSpam;
            const spamReasons = [...heur.reasons, ...(out.spamReasons || [])];
            let category = out.category;
            if (!allowed.includes(category)) {
              const match = allowed.find((a) => a.toLowerCase() === category.toLowerCase());
              if (match) category = match;
              else category = allowed[0];
            }
            const clean = sanitizeTriageHazards({
              description: input.description,
              suggestedPriority: out.suggestedPriority,
              modelFlags: out.safetyFlags,
              photoSummary: out.photoSummary,
              photoQuality: out.photoQuality,
              isSpam: spam,
            });
            const reasons = [...(out.reasons || [])];
            if (!spam && (out.safetyFlags?.length || 0) > 0 && clean.safetyFlags.length === 0) {
              reasons.push("Safety review: no immediate safety hazard confirmed — routed as routine maintenance");
            }
            if (clean.safetyFlags.length) {
              reasons.push(`Safety hazard confirmed: ${clean.safetyFlags.join(", ")}`);
            }
            return {
              ...out,
              category,
              safetyFlags: clean.safetyFlags,
              suggestedPriority: clean.suggestedPriority,
              reasons,
              isSpam: spam,
              spamReasons,
              modelUsed: model,
            };
          }
        } catch (retryErr) {
          console.error(`triageFlow retry error on ${model}:`, retryErr);
        }
      }
      console.error(`triageFlow error on ${model}, trying next:`, err);
    }
  }
  console.error("triageFlow: all models failed, falling back to classifier");
  return fallbackTriage(input.description, Boolean(input.imageUrl), {
    categories: allowed,
    categoryDetails: input.categoryDetails,
  });
}

/** Persist a triage suggestion onto the issue (never touches status).
 *  Returns `false` when the issue is already triaged (concurrent create-hook +
 *  manual "Run triage") so the caller can skip duplicate work. The claim +
 *  write happen in one transaction — the `aiProcessed` guard is no longer a
 *  racy read-then-write. */
export async function writeTriage(issueId: string, result: TriageResult): Promise<boolean> {
  const db = adminDb();
  const ref = db.doc(`issues/${issueId}`);
  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return false;
    if (snap.data()?.aiSuggestion?.aiProcessed) return false;
    tx.update(ref, {
      "aiSuggestion.category": result.category,
      "aiSuggestion.suggestedPriority": result.suggestedPriority,
      "aiSuggestion.reasons": result.reasons,
      "aiSuggestion.photoSummary": result.photoSummary || "",
      "aiSuggestion.photoQuality": result.photoQuality || "",
      "aiSuggestion.safetyFlags": result.safetyFlags,
      "aiSuggestion.isSpam": Boolean(result.isSpam),
      "aiSuggestion.spamReasons": result.spamReasons || [],
      "aiSuggestion.aiProcessed": true,
      "aiSuggestion.aiModel": result.modelUsed || "fallback-classifier",
      "aiSuggestion.processedAt": new Date().toISOString(),
    });
    return true;
  });
}

/**
 * Let the AI own severity while the issue is still NEW: writes the triage
 * priority onto the issue itself (spam → P5) so junk doesn't idle at a
 * reporter-picked P3. Never touches a priority once the validator has acted
 * (status past NEW). Flags spam to the department validators for a quick reject.
 */
export async function applyTriagePriority(issueId: string, result: TriageResult): Promise<void> {
  try {
    const db = adminDb();
    const ref = db.doc(`issues/${issueId}`);
    let applied = false;
    let department = "";
    let issueNo = "";
    // AI-12: the read + the `status == NEW` precondition + the priority write
    // happen in ONE transaction so a just-validated issue can't be overwritten
    // by a racing triage write.
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const issue = snap.data();
      if (!issue) return;
      if (issue.status !== "NEW") return;

      const target = result.isSpam ? 5 : result.suggestedPriority;
      if (!target || target < 1 || target > 5) return;

      tx.update(ref, {
        priority: target,
        prioritySetBy: { uid: "ai-triage", name: "AI Triage" },
        prioritySetAt: new Date().toISOString(),
      });
      applied = true;
      department = issue.department || "";
      issueNo = issue.issueNo || "";
    });

    if (!applied) return;

    if (result.isSpam) {
      const validatorSnap = await db
        .collection("users")
        .where("role", "==", "validator")
        .where("department", "==", department)
        .get();
      await notifyMany(
        validatorSnap.docs.map((d) => d.id),
        {
          type: "spam",
          title: "Possible spam issue",
          body: `${issueNo || issueId} was flagged as likely spam by AI — review and reject if invalid.`,
          link: `/issues/${issueId}`,
        }
      );
    }

    // Safety hazard on a NEW issue → machine auto-escalates to its priority band owner.
    // Runs after the transaction above completes (it starts its own).
    if (!result.isSpam && result.safetyFlags.length > 0) {
      await escalateForSafety(issueId);
    }
  } catch (e) {
    console.error("applyTriagePriority failed:", e);
  }
}
