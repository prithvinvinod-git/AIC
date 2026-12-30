import "server-only";

import type { Part } from "genkit";
import { adminDb } from "../firebaseAdmin";
import { escalateForSafety } from "../issueMachine";
import { notifyMany } from "../notifications";
import { aiEnabled, getGenkit, triageModelChain } from "./genkit";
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

export function fallbackTriage(description: string, hasImage = false): TriageResult {
  const spam = spamCheck(description);
  if (spam.isSpam) {
    return {
      category: "General",
      suggestedPriority: 5,
      reasons: [...spam.reasons, "Rated P5 — possible spam, flag for review"],
      safetyFlags: [],
      isSpam: true,
      spamReasons: spam.reasons,
      photoQuality: hasImage ? "irrelevant" : undefined,
    };
  }

  const text = description.toLowerCase();

  let category = "General";
  let priority = 3;
  let bestCategoryPriority = Infinity;
  const matched: string[] = [];

  for (const [cat, cfg] of Object.entries(KEYWORDS)) {
    const hit = cfg.words.find((w) => new RegExp(`\\b${escapeRegExp(w)}\\b`).test(text));
    if (!hit) continue;
    matched.push(hit);
    // Choose the most specific/urgent matching category: lower base priority
    // wins, and a specific category always beats the generic General bucket.
    if (
      cfg.priority < bestCategoryPriority ||
      (cfg.priority === bestCategoryPriority && cat !== "General" && category === "General")
    ) {
      bestCategoryPriority = cfg.priority;
      category = cat;
      priority = cfg.priority;
    }
  }

  const kinds = detectHazardsInText(description);
  // Hazard-specific routing overrides for clear hazard types so the right
  // trade (Electrical / Plumbing) gets the ticket even with unusual wording.
  if (kinds.includes("electrical")) {
    category = "Electrical";
    priority = 3;
  } else if (kinds.includes("gas") || kinds.includes("flooding")) {
    category = "Plumbing";
    priority = 3;
  }

  const safetyFlags = hazardLabels(kinds);
  if (kinds.length) {
    priority = 1; // sanitizeTriageHazards below assigns exact P1/P2 per hazard kind
  } else {
    if (/urgent|immediately|emergency|danger|critical|can't use|cannot use|completely/.test(text)) {
      priority = Math.min(priority, 2);
    }
    if (/minor|cosmetic|slight|small|little|aesthetic|stain/.test(text)) {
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

  // Try a chain of providers/models so a single quota/RateLimit error (429) on
  // one model doesn't silently drop us to the fallback classifier. The
  // admin-configured `config.ai.triageModel` leads the chain when set (AI-4).
  const configured = opts?.triageModel;
  const models = configured ? [configured, ...triageModelChain()] : triageModelChain();
  const promptParts: Part[] = [{ text: input.description }];
  if (image) {
    promptParts.push({ media: { url: `data:${image.mimeType};base64,${image.data}` } });
  }

  for (const model of models) {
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

Priority guidance:
- 1 = critical life-safety emergency: fire, gas leak, electrical shock/live wiring/sparks hazard, or collapsing/falling ceiling (must match a safetyFlag).
- 2 = urgent high-impact non-emergency or dangerous leak/sharp metal hazard (must match a safetyFlag for sharp-metal/flooding, otherwise non-hazard urgent repair).
- 3 = standard maintenance repair: broken chair, wobbly desk, non-working light/fan/AC, plumbing fault without flooding, minor leak/drip (use 4 if explicitly minor).
- 4 = minor / low-impact maintenance issue (minor drip, small crack, loose handle).
- 5 = cosmetic or spam (peeling paint, aesthetic stain, spam).
Never assign priority 1 to a broken chair, furniture fault, or minor leak; never assign priority 1 when safetyFlags is empty.

If no photo is provided, omit photoSummary and photoQuality. Return ONLY structured JSON.`,
        prompt: promptParts,
        output: { schema, format: "json" },
        config: { temperature: 0.2, maxOutputTokens: 1024 },
      });

      const out = res.output as TriageResult;
      const heur = spamCheck(input.description);
      const aiSpam = Boolean(out.isSpam);
      const spam = heur.isSpam || aiSpam;
      const spamReasons = [...heur.reasons, ...(out.spamReasons || [])];

      if (out.category) {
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
          safetyFlags: clean.safetyFlags,
          suggestedPriority: clean.suggestedPriority,
          reasons,
          isSpam: spam,
          spamReasons,
          modelUsed: model,
        };
      }
      return fallbackTriage(input.description, Boolean(input.imageUrl));
    } catch (e) {
      console.error(`triageFlow error on ${model}, trying next:`, e);
    }
  }
  console.error("triageFlow: all models failed, falling back to classifier");
  return fallbackTriage(input.description, Boolean(input.imageUrl));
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
