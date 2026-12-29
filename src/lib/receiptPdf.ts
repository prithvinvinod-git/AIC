import type { Content, TDocumentDefinitions } from "pdfmake/interfaces";
import { PRIORITY_LABEL, STATUS_LABEL } from "./constants";
import type { Issue, TimelineEntry } from "./types";

const ACCENT = "#D97757";
const ACCENT_DARK = "#B4552F";
const INK = "#3D382E";
const MUTED = "#8A8478";
const FAINT = "#A79E8F";
const LINE = "#E8E0D5";
const CREAM = "#FAF7F2";
const PEACH = "#FCEFE7";
const SOFT = "#FBF0EA";
const SUCCESS = "#2F7D4F";
const SUCCESS_BG = "#E7F3EC";
const DANGER = "#B23B2E";
const DANGER_BG = "#FBEAE7";
const AMBER = "#B45309";
const AMBER_BG = "#FBF0DC";

function fmt(iso?: string): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(
      new Date(iso)
    );
  } catch {
    return iso;
  }
}

function fmtDate(iso?: string): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function dur(fromIso?: string, toIso?: string): string {
  if (!fromIso || !toIso) return "—";
  const ms = new Date(toIso).getTime() - new Date(fromIso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${mins}m`;
  const h = Math.round(ms / 3600000);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

function inr(value: number): string {
  return `₹${value.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function statusTone(status: Issue["status"]): { fg: string; bg: string } {
  if (status === "CLOSED" || status === "VERIFIED" || status === "INSPECTED")
    return { fg: SUCCESS, bg: SUCCESS_BG };
  if (status === "REJECTED") return { fg: DANGER, bg: DANGER_BG };
  if (status === "ESCALATED" || status === "PENDING") return { fg: AMBER, bg: AMBER_BG };
  return { fg: ACCENT_DARK, bg: SOFT };
}

/** Section heading: terracotta bar + letterspaced title + hairline rule. */
function sectionTitle(text: string): Content {
  return {
    columns: [
      {
        width: 10,
        // "|" renders as a clean terracotta bar in Roboto; fancy block/star/
        // arrow glyphs are missing from pdfmake's bundled Roboto (tofu boxes).
        text: "|",
        fontSize: 15,
        bold: true,
        color: ACCENT,
        lineHeight: 0.8,
      },
      {
        width: "*",
        text: text.toUpperCase(),
        fontSize: 10,
        bold: true,
        color: INK,
        characterSpacing: 1.2,
      },
    ],
    margin: [0, 18, 0, 8] as [number, number, number, number],
  };
}

function labelCell(text: string): Content {
  return {
    text: text.toUpperCase(),
    color: FAINT,
    fontSize: 7,
    bold: true,
    characterSpacing: 0.6,
  };
}

function valueCell(text: string, bold = false): Content {
  return { text: text || "—", color: INK, fontSize: 9, bold };
}

/** Two-pair-per-row meta grid with hairline row separators. */
function metaGrid(fields: [string, string][]): Content {
  const body: Content[][] = [];
  for (let i = 0; i < fields.length; i += 2) {
    const a = fields[i];
    const b = fields[i + 1];
    body.push([
      labelCell(a[0]),
      valueCell(a[1]),
      ...(b ? [labelCell(b[0]), valueCell(b[1])] : [labelCell(""), valueCell("")]),
    ]);
  }
  return {
    table: { widths: [92, "*", 92, "*"], body },
    layout: {
      hLineWidth: (row: number) => (row === 0 ? 0 : 0.5),
      vLineWidth: () => 0,
      hLineColor: () => LINE,
      paddingLeft: () => 0,
      paddingRight: (col: number) => (col % 2 === 0 ? 10 : 0),
      paddingTop: () => 5,
      paddingBottom: () => 5,
    },
  } as Content;
}

function noteBox(heading: string, bodyText: string, fill = CREAM): Content {
  return {
    table: {
      widths: ["*"],
      body: [
        [
          {
            stack: [
              {
                text: heading.toUpperCase(),
                fontSize: 7,
                bold: true,
                color: ACCENT_DARK,
                characterSpacing: 0.8,
                margin: [0, 0, 0, 4],
              },
              { text: bodyText, fontSize: 9.5, color: INK, lineHeight: 1.45 },
            ],
          },
        ],
      ],
    },
    layout: {
      fillColor: () => fill,
      hLineWidth: () => 0.75,
      vLineWidth: () => 0.75,
      hLineColor: () => LINE,
      vLineColor: () => LINE,
      paddingLeft: () => 12,
      paddingRight: () => 12,
      paddingTop: () => 10,
      paddingBottom: () => 10,
    },
    margin: [0, 0, 0, 4] as [number, number, number, number],
  } as Content;
}

function ratingDots(rating: number): { text: { text: string; color: string; fontSize: number }[] } {
  // Text dots instead of canvas ellipses — pdfmake 0.3.x fails on ellipse
  // vectors inside columns/tables with "unsupported number: NaN", and its
  // bundled Roboto lacks ★/☆/→ glyphs.
  return {
    text: Array.from({ length: 5 }, (_, i) => ({
      text: i < rating ? "●" : "○",
      color: i < rating ? ACCENT : FAINT,
      fontSize: 11,
    })),
  };
}

export function buildDefinition(issue: Issue, timeline: TimelineEntry[]): TDocumentDefinitions {
  const location = [
    issue.location?.name || "—",
    issue.location?.building,
    issue.location?.floor ? `Floor ${issue.location.floor}` : "",
  ]
    .filter(Boolean)
    .join(", ");

  const isClosed = issue.status === "CLOSED";
  const closedAt = isClosed ? issue.feedback?.givenAt || issue.updatedAt : undefined;
  const resolutionEnd = closedAt || (isClosed ? issue.updatedAt : undefined);
  const tone = statusTone(issue.status);
  const staffNames = (issue.routing?.staff ?? []).map((s) => s.name).filter(Boolean);
  const isHazard = Boolean(issue.escalation?.safetyHazard);

  const content: Content[] = [
    // ── Masthead ──────────────────────────────────────────────────────────
    {
      columns: [
        {
          width: "*",
          stack: [
            {
              text: [
                { text: "servox", fontSize: 24, bold: true, color: INK },
                { text: ".", fontSize: 24, bold: true, color: ACCENT },
              ],
            },
            {
              text: "CAMPUS MAINTENANCE MANAGEMENT",
              fontSize: 7.5,
              color: MUTED,
              characterSpacing: 1.6,
              margin: [0, 3, 0, 0],
            },
          ],
        },
        {
          width: "auto",
          alignment: "right",
          stack: [
            {
              text: "MAINTENANCE RECEIPT",
              fontSize: 12,
              bold: true,
              color: ACCENT_DARK,
              characterSpacing: 1.4,
              alignment: "right",
            },
            {
              text: issue.issueNo || "—",
              fontSize: 11,
              bold: true,
              color: INK,
              alignment: "right",
              margin: [0, 4, 0, 0],
            },
            {
              text: `Generated ${fmtDate(new Date().toISOString())}`,
              fontSize: 8,
              color: MUTED,
              alignment: "right",
              margin: [0, 2, 0, 0],
            },
          ],
        },
      ],
    },
    {
      canvas: [{ type: "line", x1: 0, y1: 0, x2: 523, y2: 0, lineWidth: 2.5, lineColor: ACCENT }],
      margin: [0, 12, 0, 16] as [number, number, number, number],
    },

    // ── Status strip ──────────────────────────────────────────────────────
    {
      table: {
        widths: ["*", "*", "*", "*"],
        body: [
          [
            {
              stack: [
                labelCell("Current status"),
                {
                  text: (STATUS_LABEL[issue.status] || issue.status).toUpperCase(),
                  fontSize: 11,
                  bold: true,
                  color: tone.fg,
                  margin: [0, 4, 0, 0],
                },
              ],
            },
            {
              stack: [
                labelCell("Priority"),
                {
                  text: issue.priority
                    ? `P${issue.priority} · ${PRIORITY_LABEL[issue.priority] || ""}`
                    : "—",
                  fontSize: 11,
                  bold: true,
                  color: INK,
                  margin: [0, 4, 0, 0],
                },
              ],
            },
            {
              stack: [
                labelCell("Reported on"),
                { text: fmtDate(issue.createdAt), fontSize: 11, bold: true, color: INK, margin: [0, 4, 0, 0] },
              ],
            },
            {
              stack: [
                labelCell(isClosed ? "Resolution time" : "Elapsed time"),
                {
                  text: dur(issue.createdAt, resolutionEnd || issue.updatedAt),
                  fontSize: 11,
                  bold: true,
                  color: INK,
                  margin: [0, 4, 0, 0],
                },
              ],
            },
          ],
        ],
      },
      layout: {
        fillColor: () => SOFT,
        hLineWidth: () => 0.75,
        vLineWidth: () => 0.75,
        hLineColor: () => LINE,
        vLineColor: () => LINE,
        paddingLeft: () => 12,
        paddingRight: () => 12,
        paddingTop: () => 10,
        paddingBottom: () => 10,
      },
    },

    // ── Title & description ───────────────────────────────────────────────
    {
      text: issue.title || "Untitled issue",
      fontSize: 17,
      bold: true,
      color: INK,
      lineHeight: 1.25,
      margin: [0, 18, 0, 6] as [number, number, number, number],
    },
    {
      text: issue.description || "—",
      fontSize: 10,
      color: "#5C554A",
      lineHeight: 1.5,
      margin: [0, 0, 0, 2] as [number, number, number, number],
    },
  ];

  if (isHazard) {
    content.push({
      table: {
        widths: ["*"],
        body: [
          [
            {
              text: "!  SAFETY HAZARD — this issue was auto-escalated to leadership on detection.",
              fontSize: 8.5,
              bold: true,
              color: AMBER,
            },
          ],
        ],
      },
      layout: {
        fillColor: () => AMBER_BG,
        hLineWidth: () => 0.75,
        vLineWidth: () => 0.75,
        hLineColor: () => "#EAD9B8",
        vLineColor: () => "#EAD9B8",
        paddingLeft: () => 12,
        paddingRight: () => 12,
        paddingTop: () => 8,
        paddingBottom: () => 8,
      },
      margin: [0, 10, 0, 0] as [number, number, number, number],
    } as Content);
  }

  // ── Issue details ───────────────────────────────────────────────────────
  content.push(sectionTitle("Issue details"));
  const metaFields: [string, string][] = [
    ["Issue number", issue.issueNo || "—"],
    ["Category", issue.routing?.categoryName || "—"],
    ["Department", issue.department || "—"],
    ["College", issue.college || "—"],
    ["Location", location],
    ["Reported by", `${issue.reporter?.name || "—"} (${issue.reporter?.department || "—"})`],
    ["Reported on", fmt(issue.createdAt)],
    [isClosed ? "Closed on" : "Last updated", fmt(closedAt || issue.updatedAt)],
  ];
  content.push(metaGrid(metaFields));

  // ── Assignment ──────────────────────────────────────────────────────────
  if (issue.routing?.categoryName || staffNames.length > 0) {
    content.push(sectionTitle("Work assignment"));
    const assignFields: [string, string][] = [
      ["Category", issue.routing?.categoryName || "—"],
      ["Assigned team", staffNames.length ? `${staffNames.length} worker${staffNames.length > 1 ? "s" : ""}` : "—"],
    ];
    if (staffNames.length > 0) assignFields.push(["Workers", staffNames.join(", ")]);
    if (issue.routing?.note) assignFields.push(["Handoff note", issue.routing.note]);
    content.push(metaGrid(assignFields));
  }

  // ── Priority & SLA ──────────────────────────────────────────────────────
  const slaFields: [string, string][] = [
    [
      "Priority",
      issue.priority ? `P${issue.priority} — ${PRIORITY_LABEL[issue.priority] || ""}` : "—",
    ],
    [
      "Priority set by",
      issue.prioritySetBy?.name
        ? `${issue.prioritySetBy.name}${issue.prioritySetAt ? ` · ${fmt(issue.prioritySetAt)}` : ""}`
        : "—",
    ],
  ];
  if (issue.sla?.responseDeadline) slaFields.push(["Respond by (SLA)", fmt(issue.sla.responseDeadline)]);
  if (issue.sla?.resolutionDeadline) slaFields.push(["Resolve by (SLA)", fmt(issue.sla.resolutionDeadline)]);
  const slaBreached = [
    issue.sla?.breachedFlags?.response ? "Response" : null,
    issue.sla?.breachedFlags?.resolution ? "Resolution" : null,
  ].filter(Boolean) as string[];
  if (slaBreached.length) slaFields.push(["SLA breaches", slaBreached.join(", ")]);
  if (issue.sla?.explanation) slaFields.push(["SLA note", issue.sla.explanation]);

  content.push(sectionTitle("Priority & SLA"));
  content.push(metaGrid(slaFields));

  if (issue.rejection) {
    content.push(sectionTitle("Rejection"));
    content.push(
      noteBox(
        `Rejected by ${issue.rejection.by?.name || "—"} · ${fmt(issue.rejection.at)}`,
        issue.rejection.reason || "—",
        DANGER_BG
      )
    );
  }

  // ── Requirements & costs ────────────────────────────────────────────────
  const requirements = Array.isArray(issue.requirements) ? issue.requirements : [];
  if (requirements.length > 0) {
    content.push(sectionTitle("Requirements & costs"));
    const headerCell = (text: string, alignment: "left" | "center" | "right" = "left"): Content => ({
      text: text.toUpperCase(),
      color: "white",
      bold: true,
      fontSize: 7.5,
      characterSpacing: 0.8,
      alignment,
    });
    const reqBody: Content[][] = [
      [headerCell("Item"), headerCell("Qty", "center"), headerCell("Status"), headerCell("Amount", "right")],
    ];
    let approvedTotal = 0;
    for (const r of requirements) {
      const approved = r.approvalStatus === "approved";
      const amount = approved && typeof r.price === "number" ? r.price * r.qty : null;
      if (amount != null) approvedTotal += amount;
      const statusText = approved
        ? `Approved · ${inr(r.price ?? 0)} each`
        : r.approvalStatus === "rejected"
          ? "Rejected"
          : r.resolved
            ? "Resolved"
            : r.needsApproval
              ? r.seniorApprovalRequired
                ? "Awaiting senior approval"
                : "Awaiting approval"
              : "Pending";
      reqBody.push([
        { text: r.item, fontSize: 9, color: INK },
        { text: String(r.qty), fontSize: 9, color: INK, alignment: "center" },
        {
          text: statusText,
          fontSize: 8.5,
          color: approved ? SUCCESS : r.approvalStatus === "rejected" ? DANGER : MUTED,
          bold: approved,
        },
        {
          text: amount != null ? inr(amount) : "—",
          fontSize: 9,
          color: INK,
          alignment: "right",
        },
      ]);
    }
    if (approvedTotal > 0) {
      reqBody.push([
        { text: "", fontSize: 9 },
        { text: "", fontSize: 9 },
        {
          text: "TOTAL (APPROVED)",
          fontSize: 8.5,
          bold: true,
          color: ACCENT_DARK,
          characterSpacing: 0.5,
        },
        { text: inr(approvedTotal), fontSize: 10, bold: true, color: INK, alignment: "right" },
      ]);
    }
    content.push({
      table: { headerRows: 1, widths: ["*", 44, 150, 84], body: reqBody },
      layout: {
        fillColor: (row: number) => {
          if (row === 0) return INK;
          if (row === reqBody.length - 1 && approvedTotal > 0) return PEACH;
          return row % 2 === 0 ? CREAM : null;
        },
        hLineWidth: (row: number, rows: number) =>
          row === 0 ? 0 : row === rows - 1 && approvedTotal > 0 ? 1.25 : 0.5,
        vLineWidth: () => 0,
        hLineColor: (row: number, rows: number) =>
          row === rows - 1 && approvedTotal > 0 ? ACCENT : LINE,
        paddingLeft: () => 8,
        paddingRight: () => 8,
        paddingTop: () => 6,
        paddingBottom: () => 6,
      },
    } as unknown as Content);
  }

  // ── Completion ──────────────────────────────────────────────────────────
  if (issue.completion) {
    content.push(sectionTitle("Completion report"));
    content.push(noteBox(`Completed · ${fmt(issue.completion.completedAt)}`, issue.completion.report || "—", PEACH));
  }

  // ── Inspection & verification ───────────────────────────────────────────
  const qualityFields: [string, string][] = [];
  if (issue.inspection) {
    qualityFields.push(
      ["Inspected by", issue.inspection.inspectedBy?.name || "—"],
      ["Inspected on", fmt(issue.inspection.inspectedAt)],
      ["Inspection verdict", issue.inspection.verdict || "—"]
    );
    if (issue.inspection.note) qualityFields.push(["Inspection note", issue.inspection.note]);
  }
  if (issue.verification) {
    qualityFields.push(
      ["Verified by", issue.verification.verifiedBy?.name || "—"],
      ["Verified on", fmt(issue.verification.verifiedAt)],
      ["Verification verdict", issue.verification.verdict || "—"]
    );
    if (issue.verification.note) qualityFields.push(["Verification note", issue.verification.note]);
  }
  if (qualityFields.length > 0) {
    content.push(sectionTitle("Inspection & verification"));
    content.push(metaGrid(qualityFields));
  }

  // ── Reporter feedback ───────────────────────────────────────────────────
  if (issue.feedback) {
    content.push(sectionTitle("Reporter feedback"));
    content.push({
      columns: [
        {
          width: 150,
          stack: [
            labelCell("Rating"),
            {
              columns: [
                { width: "auto", ...ratingDots(issue.feedback.rating) },
                {
                  width: "auto",
                  text: `${issue.feedback.rating} / 5`,
                  fontSize: 10,
                  bold: true,
                  color: INK,
                  margin: [8, 1, 0, 0],
                },
              ],
              margin: [0, 5, 0, 0],
            },
          ],
        },
        {
          width: "*",
          stack: [
            labelCell(issue.feedback.autoClosed ? "Auto-closed" : "Comment"),
            {
              text: issue.feedback.autoClosed
                ? `Closed automatically on ${fmt(issue.feedback.givenAt)} (no reporter review).`
                : issue.feedback.comment || "—",
              fontSize: 9.5,
              color: INK,
              lineHeight: 1.4,
              margin: [0, 4, 0, 0],
            },
          ],
        },
      ],
    });
  }

  // ── Timeline ────────────────────────────────────────────────────────────
  if (timeline.length > 0) {
    content.push(sectionTitle("Timeline"));
    const tlBody = timeline.map((t, idx) => {
      const isLast = idx === timeline.length - 1;
      return [
        {
          // Filled dot for the latest entry, hollow dot otherwise (text
          // glyphs — canvas ellipses break pdfmake 0.3.x layout, see above;
          // ⬤ is also missing from bundled Roboto, so use ● at larger size).
          text: "●",
          fontSize: isLast ? 11 : 8,
          color: isLast ? ACCENT_DARK : ACCENT,
          alignment: "center",
        },
        {
          stack: [
            {
              text: [
                ...(t.from
                  ? [{ text: `${STATUS_LABEL[t.from]} > `, bold: true, color: INK }]
                  : []),
                { text: STATUS_LABEL[t.to] || t.to, bold: true, color: ACCENT_DARK },
                ...(t.isAuto ? [{ text: "  (auto)", color: FAINT, fontSize: 8 }] : []),
              ],
              fontSize: 9.5,
            },
            ...(t.note
              ? [{ text: t.note, fontSize: 8.5, color: MUTED, margin: [0, 2, 0, 0] }]
              : []),
          ],
        },
        {
          stack: [
            { text: fmt(t.at), fontSize: 8.5, color: INK, alignment: "right" },
            {
              text: t.by?.name || "System",
              fontSize: 8,
              color: MUTED,
              alignment: "right",
              margin: [0, 2, 0, 0],
            },
          ],
        },
      ];
    });
    content.push({
      table: { widths: [18, "*", 150], body: tlBody },
      layout: {
        fillColor: (row: number) => (row === tlBody.length - 1 ? SOFT : row % 2 === 1 ? CREAM : null),
        hLineWidth: (row: number) => (row === 0 ? 0 : 0.5),
        vLineWidth: () => 0,
        hLineColor: () => LINE,
        paddingLeft: (col: number) => (col === 0 ? 8 : 4),
        paddingRight: () => 8,
        paddingTop: () => 6,
        paddingBottom: () => 6,
      },
    } as Content);
  }

  // ── Sign-off ────────────────────────────────────────────────────────────
  content.push({
    canvas: [{ type: "line", x1: 0, y1: 0, x2: 523, y2: 0, lineWidth: 0.75, lineColor: LINE }],
    margin: [0, 22, 0, 10] as [number, number, number, number],
  });
  content.push({
    text: "This is a computer-generated maintenance receipt issued by Servox. It records the full handling history of the issue above and needs no signature. To follow this issue, keep your tracking token from the confirmation screen and use Track issue on the Servox home page.",
    fontSize: 8,
    color: MUTED,
    lineHeight: 1.45,
  });

  return {
    pageMargins: [36, 34, 36, 54],
    background: () => ({
      canvas: [
        { type: "rect", x: 0, y: 0, w: 595.28, h: 5, color: ACCENT },
        { type: "rect", x: 0, y: 5, w: 595.28, h: 1.5, color: PEACH },
      ],
    }),
    header: (currentPage: number) =>
      currentPage === 1
        ? { text: "", fontSize: 1 }
        : {
            margin: [36, 14, 36, 0],
            columns: [
              {
                text: [{ text: "servox", bold: true, color: INK }, { text: ".", bold: true, color: ACCENT }],
                fontSize: 10,
              },
              {
                text: `${issue.issueNo || ""} · Maintenance receipt (continued)`,
                fontSize: 8,
                color: MUTED,
                alignment: "right",
              },
            ],
          },
    footer: (currentPage: number, pageCount: number) => ({
      margin: [36, 0, 36, 20],
      stack: [
        {
          canvas: [{ type: "line", x1: 0, y1: 0, x2: 523, y2: 0, lineWidth: 0.75, lineColor: LINE }],
          margin: [0, 0, 0, 8] as [number, number, number, number],
        },
        {
          columns: [
            {
              text: `Generated ${fmt(new Date().toISOString())} · Servox (servox-phi.vercel.app)`,
              fontSize: 7.5,
              color: MUTED,
            },
            {
              text: `Page ${currentPage} of ${pageCount}`,
              alignment: "right",
              fontSize: 7.5,
              color: MUTED,
            },
          ],
        },
      ],
    }),
    info: { title: `Maintenance receipt — ${issue.issueNo || ""}`, author: "Servox" },
    defaultStyle: { font: "Roboto", fontSize: 9, color: INK, lineHeight: 1.35 },
    content,
  };
}

export async function downloadIssueReceipt(issue: Issue, timeline: TimelineEntry[]): Promise<void> {
  const [{ default: pdfMake }, { default: pdfFonts }] = await Promise.all([
    import("pdfmake/build/pdfmake"),
    import("pdfmake/build/vfs_fonts"),
  ]);
  const pm = pdfMake as unknown as { addVirtualFileSystem: (vfs: Record<string, string>) => void };
  // pdfmake 0.3.x `vfs_fonts.js` exports the raw virtual file system map
  // (`module.exports = vfs`); it must be registered via addVirtualFileSystem
  // so the browser virtual file system can resolve the Roboto font files.
  pm.addVirtualFileSystem(pdfFonts as unknown as Record<string, string>);
  const safeNo = (issue.issueNo || "issue").replace(/[^A-Za-z0-9-]/g, "");
  pdfMake.createPdf(buildDefinition(issue, timeline)).download(`receipt-${safeNo}.pdf`);
}
