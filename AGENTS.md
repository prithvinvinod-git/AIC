<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Error / Bug Tracking (`ERRORS.md`)

Keep `ERRORS.md` at the repo root updated whenever debugging an error or fixing a bug:
- **New, never-listed bug:** add a new entry (`E-0xx` open/partial or `E-1xx` fixed) with `Repeats: [1]`, add it to the Index table, and record `#### Fix [1]` with root cause, fix, files, and commit hash.
- **Repeat or regression of an already-listed error:** do NOT create a duplicate entry. Increment `Repeats: [n]` → `Repeats: [n+1]` in **both** the entry and the Index table, update `Status` and `Last seen`, and append **`#### Fix [n+1]`** **below** the previous fix blocks (never delete older `[k]` fix logs). Explain what happened on this repeat, why earlier fix(es) didn't hold, and what fixed it now.
