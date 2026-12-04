# QA booking tools

Turns new deal paperwork into a QA booking call script and a CRM review entry. Runs on Ray's PC,
not in the CRM build (`deploy.yml` only builds `app/`).

**How it works.** Staff drop each new deal into its own folder in
`Operations - Documents\General\!NewDeals`. A Claude desktop scheduled task ("QA booking inbox", weekdays
9am–4pm, every 15 minutes; empty runs archive themselves) follows [TASK.md](TASK.md):

1. `inbox.js move`: deals saved in the CRM go to `!NewDeals\Done`.
2. `inbox.js scan`: lists only new folders, or folders whose paperwork changed since they were read
   (and not saved). Nothing else is ever opened.
3. Claude reads the paperwork into a reading (`extracted` + `checks`, the `ExtractedDeal` shape in
   `app/src/lib/dealImport.ts`), saved under `%USERPROFILE%\.easytel\qa-import\readings`.
4. `inbox.js finish`: refuses bank/card details, writes `QA booking - <Client>.docx` and
   `QA notes - <Client>.docx` into the folder (never overwriting), and posts the reading to the
   CRM through the `qa-import` Edge Function.

Admin or ops then check it on the CRM's QA Imports page and save it (client, contact, site, install
job, porting ticket, deal) or reject it.

**Files**

- `script.js`: the call script as rules. It mirrors the master script Claude Doc
  (https://claude.ai/artifact/1tU73dShWjJu9oBpuFvWaL) and the reference booking Ray edited on 4 Dec 2026.
  **When the master script's wording changes, change it here too.**
- `build-docs.js`: writes the two Word docs. `node build-docs.js <reading.json> <folder>`.
- `inbox.js`: scan / finish / move.
- `TASK.md`: what the scheduled task does each run, and the reading format.

**Setup on a PC:** `npm install` here. The Edge Function key is in
`%USERPROFILE%\.easytel\qa-import.key`, never in the repo; to replace it, see the header of
`supabase/functions/qa-import/index.ts`.
