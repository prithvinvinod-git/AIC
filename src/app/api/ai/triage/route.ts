import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { requireAuth } from "@/lib/auth";
import { json, handleError } from "@/lib/api";
import { isRateLimited } from "@/lib/rateLimit";
import { loadConfig } from "@/lib/issueMachine";
import { triageFlow, writeTriage, applyTriagePriority, getActiveCategoryInfo } from "@/lib/ai";

/** POST /api/ai/triage — run triage for an issue (async-safe, one-shot). */
export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const user = await requireAuth(req);
    if (isRateLimited(`ai:triage:${user.uid}`, { limit: 10, windowMs: 60_000 })) {
      return NextResponse.json(
        { error: "Too many AI requests. Please slow down." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }
    const body = (await req.json().catch(() => ({}))) as { issueId?: string };
    if (!body.issueId) return json({ error: "issueId is required." }, 400);

    const snap = await adminDb().doc(`issues/${body.issueId}`).get();
    if (!snap.exists) return json({ error: "Issue not found." }, 404);
    const issue = snap.data()!;

    const staffRole = ["validator", "hod", "principal", "admin"].includes(user.role);
    const isOwner = user.uid === issue.reporter?.uid;
    if (!staffRole && !isOwner) {
      return json({ error: "Not allowed." }, 403);
    }
    if (issue.aiSuggestion?.aiProcessed) {
      return json({ result: issue.aiSuggestion, cached: true });
    }

    const categoryInfo = await getActiveCategoryInfo();
    const categories = categoryInfo.map((c) => c.name);
    const config = await loadConfig(adminDb());
    const result = await triageFlow(
      {
        title: issue.title || "",
        description: issue.description,
        imageUrl: issue.images?.[0]?.url,
        department: issue.department,
        location: [issue.location?.building, issue.location?.floor ? `Floor ${issue.location.floor}` : "", issue.location?.name].filter(Boolean).join(", "),
        reporterCategory: issue.routing?.categoryName,
        reporterPriority: issue.priority,
        categories,
        categoryDetails: categoryInfo.map(({ name, description }) => ({ name, description })),
      },
      { triageModel: config.ai?.triageModel, enabled: config.ai?.enabled }
    );
    const claimed = await writeTriage(body.issueId, result);
    const cached = !claimed;
    if (claimed) {
      await applyTriagePriority(body.issueId, result);
    }
    return json({ result, cached });
  } catch (e) {
    return handleError(e);
  }
}
