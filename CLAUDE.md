# Easytel CRM — Claude Rules

## ⚠️ HARD RULES — NEVER SKIP

1. **NEVER push to git without explicit user confirmation.** Always stop and ask before running any `git push`. Batch all pending changes together and wait for the user to say "push it" or equivalent before pushing.
2. **NEVER write any code until the user explicitly says to go ahead.** Always plan changes first, confirm the user understands and agrees, then write.
3. **Check for clashes/conflicts before applying changes** and warn the user if any are found.

## Project Overview

CRM for a small Australian Telco. Vite + React 19 + TypeScript app in `app/` (TanStack Query, React Router with hash routes). Supabase backend, GitHub Pages hosting at `/ops/`, GitHub Actions deploy (`.github/workflows/deploy.yml` builds `app/` and publishes `app/dist`).

`index.html` at the repo root is the **old single-file app, frozen as the rollback** — do not edit it. Nothing deploys it; to roll back, revert the commit that changed `deploy.yml`.

## How to Apply Changes

- Edit files under `app/src/`:
  - `pages/` — one per route
  - `components/` — feature pieces (clients, jobs, porting, complaints, notes, shell, split view, users)
  - `hooks/` — data loading (one per table/area)
  - `lib/` — helpers, Supabase client, `db.types.ts`
  - `state/` — React context (auth, modals, toasts, sync, topbar)
  - `nav.ts` — sidebar items, order, icons and topbar titles
- **Styling lives in `src/styles/app.css`, and it can be edited.** It began as a verbatim copy of the old app's stylesheet so the rebuild would look identical; that job is done (Dec 2026). Keep new styling consistent with it: use its CSS variables (`--accent`, `--border`, `--text3`, `--surface`…) so dark and light mode keep working, reuse existing classes and patterns before adding new ones (e.g. new multi-pickers follow the assignee picker), and keep inline styles for one-offs.
- **Credentials** come from `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON` — `app/.env.local` locally (copy from `.env.example`), GitHub secrets in the deploy. Never hard-code them.
- **Adding a field:** ALTER TABLE in Supabase → add to `lib/db.types.ts` → add modal input → add to the save payload → add to display. A new table also needs RLS policies (see the role model memory).
- **Version** lives in `app/package.json` and feeds the topbar, the build and the update bar (`version.json`). The `.githooks/pre-commit` hook bumps it on commits that touch `app/` — but only if `git config core.hooksPath .githooks` is set on that machine; otherwise bump it by hand.
- **Edge Functions** live in `supabase/functions/` and are deployed to Supabase separately (Supabase MCP or CLI). `deploy.yml` only builds `app/`, so pushing does not deploy them. `webex-call-event` receives Webex Calling webhooks: it runs with `verify_jwt` off and checks Webex's signature against the `WEBEX_WEBHOOK_SECRET` secret. `call-recording` (admins play Webex call recordings; audio is never stored) and `invite-user` (admin invites) run with `verify_jwt` on. `qa-import` is the QA booking task's only way in: `verify_jwt` off, it checks the `x-qa-import-key` header against a SHA-256 in `private.app_keys` (the key itself lives only on Ray's PC in `%USERPROFILE%\.easytel\qa-import.key`), and it can only add pending `deal_imports` rows and mark saved folders moved. Staff save them through the `import_deal()` RPC. `call-recording` uses the Easytel CRM Service App's token, renewed daily from `private.webex_token`, seeded by the `WEBEX_CLIENT_ID` / `WEBEX_CLIENT_SECRET` / `WEBEX_REFRESH_TOKEN` secrets. The refresh token's own expiry does not move on renewal (current one ends 8 Feb 2027): before then, regenerate tokens on developer.webex.com and paste the new refresh token into `WEBEX_REFRESH_TOKEN`.
- **QA booking tools** live in `tools/qa-import/` (see its README): a Claude desktop scheduled task ("QA booking inbox", Ray's PC, every 15 min 9am–4pm weekdays; each scan stamps `qa_inbox_status`, shown as "Inbox checked" on the QA Imports page) follows `tools/qa-import/TASK.md`, reads new deal folders in `Operations - Documents\General\!NewDeals`, writes the QA booking and notes Word docs, and queues the deal on the CRM's QA Imports page. `script.js` mirrors the master call script Claude Doc: change both together. The reading format is `ExtractedDeal` in `app/src/lib/dealImport.ts`.
- **Before committing** run `npm run typecheck` in `app/` — the deploy fails on type errors.
- **Running locally:** `cd app && npm install && npm run dev` → http://localhost:5173/ops/
- See `app/README.md` for the design decisions behind the port.
