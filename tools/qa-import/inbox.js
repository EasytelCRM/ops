#!/usr/bin/env node
/**
 * The QA booking task's plumbing, so the scheduled Claude run only does the reading.
 *
 *   node inbox.js scan
 *       Deal folders in !NewDeals that need reading: new, or changed since they were read
 *       (and not saved yet). Prints JSON. Never looks inside !NewDeals\Done or anywhere else.
 *
 *   node inbox.js finish <folder name> <reading.json>
 *       Writes the two QA docs into the folder (build-docs.js), refuses anything that looks
 *       like bank or card details, then posts the reading to the CRM's waiting list.
 *
 *   node inbox.js move
 *       Moves every folder whose deal has been saved in the CRM to !NewDeals\Done.
 *
 * Talks to the CRM only through the qa-import Edge Function, with the key in
 * %USERPROFILE%\.easytel\qa-import.key (never in the repo). QA_INBOX overrides the inbox path.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { build } = require('./build-docs');

const INBOX = process.env.QA_INBOX || path.join(os.homedir(), 'Easytel', 'Operations - Documents', 'General', '!NewDeals');
const DONE = path.join(INBOX, 'Done');
const URL = 'https://leppwkkzuscdobqehhts.supabase.co/functions/v1/qa-import';
const KEY_FILE = path.join(os.homedir(), '.easytel', 'qa-import.key');

/** Our own output and system clutter: none of it is paperwork. */
const NOT_PAPERWORK = /^(QA (booking|notes) - .*\.docx|~\$.*|desktop\.ini|thumbs\.db|\..*)$/i;

function paperwork(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && !NOT_PAPERWORK.test(d.name))
    .map((d) => d.name)
    .sort();
}

/** Changes whenever a paperwork file is added, removed or replaced. */
function signature(dir) {
  return paperwork(dir)
    .map((f) => {
      const s = fs.statSync(path.join(dir, f));
      return `${f}|${s.size}|${Math.round(s.mtimeMs)}`;
    })
    .join(';');
}

async function call(action, body = {}) {
  const key = fs.readFileSync(KEY_FILE, 'utf8').trim();
  const res = await fetch(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-qa-import-key': key },
    body: JSON.stringify({ action, ...body }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${action}: ${json.error || res.status}`);
  return json;
}

async function scan() {
  if (!fs.existsSync(INBOX)) throw new Error(`Inbox not found: ${INBOX}`);
  const { folders: known } = await call('known');
  const byFolder = new Map(known.map((k) => [k.folder, k]));
  const todo = [];
  const skipped = [];
  for (const d of fs.readdirSync(INBOX, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.toLowerCase() === 'done') continue;
    const dir = path.join(INBOX, d.name);
    const files = paperwork(dir);
    if (!files.length) {
      skipped.push({ folder: d.name, why: 'no paperwork yet' });
      continue;
    }
    const sig = signature(dir);
    const k = byFolder.get(d.name);
    if (!k) todo.push({ folder: d.name, path: dir, reason: 'new', files });
    else if (k.status === 'saved') skipped.push({ folder: d.name, why: 'saved in the CRM; moves to Done on the next move' });
    else if (k.files_signature !== sig)
      todo.push({ folder: d.name, path: dir, reason: k.status === 'rejected' ? 'rejected, paperwork changed' : 'paperwork changed', files });
    else skipped.push({ folder: d.name, why: k.status === 'rejected' ? 'rejected, unchanged' : 'waiting for review, unchanged' });
  }
  return { inbox: INBOX, todo, skipped };
}

/** Field names and text that mean bank or card details have crept into a reading. */
function bankDetails(reading) {
  const found = [];
  const walk = (v, keyPath) => {
    if (v && typeof v === 'object') {
      for (const [k, child] of Object.entries(v)) {
        if (/bsb|bank|card|cvv|cvc|expiry|direct.?debit/i.test(k)) found.push(`field "${keyPath}${k}"`);
        walk(child, `${keyPath}${k}.`);
      }
    } else if (typeof v === 'string') {
      if (/\bBSB\b|\bbank account\b|\bcard number\b/i.test(v)) found.push(`text at ${keyPath.slice(0, -1)}`);
      for (const m of v.match(/\b(?:\d[ -]?){13,19}\b/g) || []) if (luhn(m.replace(/\D/g, ''))) found.push(`card-like number at ${keyPath.slice(0, -1)}`);
    }
  };
  walk(reading, '');
  return found;
}

function luhn(d) {
  if (d.length < 13 || d.length > 19) return false;
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let n = +d[d.length - 1 - i];
    if (i % 2) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
    sum += n;
  }
  return sum % 10 === 0;
}

async function finish(folder, readingPath) {
  const dir = path.join(INBOX, folder);
  if (!folder || /[\\/]/.test(folder) || folder.toLowerCase() === 'done' || !fs.existsSync(dir))
    throw new Error(`No deal folder called "${folder}" in ${INBOX}`);
  const reading = JSON.parse(fs.readFileSync(readingPath, 'utf8'));
  if (!reading.extracted || typeof reading.extracted !== 'object' || Array.isArray(reading.extracted))
    throw new Error('reading.extracted must be an object');
  if (reading.checks !== undefined && !Array.isArray(reading.checks)) throw new Error('reading.checks must be a list');
  const bad = bankDetails(reading);
  if (bad.length) throw new Error(`Refused: looks like bank or card details (${bad.join(', ')}). Remove them and run finish again.`);

  const sig = signature(dir); // before the docs go in (they are excluded anyway)
  const docs = await build(reading, dir);
  const extracted = { ...reading.extracted, docs };
  const { result } = await call('submit', { folder, signature: sig, extracted, checks: reading.checks || [] });
  return { folder, docs, crm: result };
}

async function move() {
  const { folders } = await call('to_move');
  const moved = [];
  const problems = [];
  for (const f of folders) {
    const src = path.join(INBOX, f.folder);
    try {
      if (!fs.existsSync(src)) {
        // Already moved by hand: just record it
        if (fs.existsSync(path.join(DONE, f.folder))) {
          await call('moved', { id: f.id });
          moved.push({ folder: f.folder, note: 'was already in Done' });
        } else problems.push({ folder: f.folder, problem: 'folder not found in the inbox or Done' });
        continue;
      }
      fs.mkdirSync(DONE, { recursive: true });
      let dest = path.join(DONE, f.folder);
      for (let i = 2; fs.existsSync(dest); i++) dest = path.join(DONE, `${f.folder} (${i})`);
      fs.renameSync(src, dest);
      await call('moved', { id: f.id });
      moved.push({ folder: f.folder, to: path.basename(dest) });
    } catch (e) {
      // Usually a doc still open in Word; the next run tries again
      problems.push({ folder: f.folder, problem: e.message });
    }
  }
  return { moved, problems };
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  let out;
  if (cmd === 'scan') out = await scan();
  else if (cmd === 'finish') out = await finish(args[0], args[1]);
  else if (cmd === 'move') out = await move();
  else {
    console.error('Usage: node inbox.js scan | finish <folder> <reading.json> | move');
    process.exit(2);
  }
  console.log(JSON.stringify(out, null, 2));
}

module.exports = { signature, paperwork, bankDetails };

if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
