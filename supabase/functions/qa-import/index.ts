/**
 * The QA booking task's one way into the CRM.
 *
 * An hourly Claude task on Ray's PC reads new deal folders in !NewDeals, writes the QA booking
 * docs, and posts what it read here. Nothing it sends goes live: each deal lands in
 * deal_imports as "pending" until admin or ops review it in the CRM and save it (import_deal,
 * under their own permissions) or reject it.
 *
 * What the task can do, and nothing else:
 *   known    folders already read, with their file signatures (so unchanged folders are skipped)
 *   submit   add a deal, or replace the reading of one still waiting / rejected
 *   to_move  saved deals whose folder is still in the inbox
 *   moved    record that a folder was moved to !NewDeals\Done
 * It cannot read clients, save deals, or change anything staff have saved.
 *
 * Deployed with verify_jwt off: the task has no Supabase login. Instead it sends its key in the
 * x-qa-import-key header, checked against a SHA-256 in private.app_keys (the key itself is not
 * stored anywhere in Supabase; the task keeps it on Ray's PC, outside the repo).
 * To replace the key: update private.app_keys set sha256 = encode(sha256(convert_to('<new key>', 'UTF8')), 'hex')
 * where name = 'qa-import'.
 * SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
 */
import { createClient } from 'jsr:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const MAX_BODY = 256 * 1024; // one deal's reading is a few KB

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });

  const key = req.headers.get('x-qa-import-key') ?? '';
  if (!key) return reply(401, { error: 'Missing key' });
  const { data: ok, error: keyErr } = await db.rpc('qa_import_key_ok', { p_key: key });
  if (keyErr) return reply(500, { error: 'Key check failed' });
  if (ok !== true) return reply(401, { error: 'Wrong key' });

  const raw = await req.text();
  if (raw.length > MAX_BODY) return reply(413, { error: 'Too large' });
  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!isObj(parsed)) throw new Error();
    body = parsed;
  } catch {
    return reply(400, { error: 'Send a JSON object' });
  }

  switch (body.action) {
    case 'known': {
      const { data, error } = await db.rpc('qa_import_known');
      return error ? reply(500, { error: error.message }) : reply(200, { folders: data });
    }

    case 'submit': {
      const folder = typeof body.folder === 'string' ? body.folder.trim() : '';
      const signature = typeof body.signature === 'string' ? body.signature.trim() : '';
      if (!folder || folder.length > 200 || /[\\/]/.test(folder)) return reply(400, { error: 'folder: the deal folder name' });
      if (!signature || signature.length > 4000) return reply(400, { error: 'signature required' });
      if (!isObj(body.extracted)) return reply(400, { error: 'extracted must be an object' });
      if (body.checks !== undefined && !Array.isArray(body.checks)) return reply(400, { error: 'checks must be a list' });
      const { data, error } = await db.rpc('qa_import_submit', {
        p_folder: folder,
        p_signature: signature,
        p_extracted: body.extracted,
        p_checks: body.checks ?? [],
      });
      return error ? reply(400, { error: error.message }) : reply(200, { result: data });
    }

    case 'to_move': {
      const { data, error } = await db.rpc('qa_import_to_move');
      return error ? reply(500, { error: error.message }) : reply(200, { folders: data });
    }

    case 'moved': {
      const id = typeof body.id === 'string' ? body.id : '';
      if (!/^[0-9a-f-]{36}$/i.test(id)) return reply(400, { error: 'id required' });
      const { error } = await db.rpc('qa_import_mark_moved', { p_id: id });
      return error ? reply(500, { error: error.message }) : reply(200, { result: 'moved' });
    }

    default:
      return reply(400, { error: 'action must be known, submit, to_move or moved' });
  }
});
