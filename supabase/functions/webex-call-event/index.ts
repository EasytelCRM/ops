/**
 * Webex call events → CRM screen pop + call log.
 *
 * Webex Calling sends every telephony_calls event in the org here (an org-owned webhook,
 * registered by the Easytel CRM Service App). Two kinds matter:
 *
 *  - An agent ANSWERS an external call (eventType "answered", personality "terminator"):
 *      → a call_log row (admin-only history), and
 *      → a screen_pops row for that agent if webex_users.pop is on; their open CRM tab
 *        picks it up over Realtime and opens the caller's client.
 *    Picking a call up from park counts: Webex sends the colleague their own "answered"
 *    event carrying the original caller's number.
 *  - An agent's OUTBOUND call to an outside number is answered (personality "originator",
 *    `answered` set) → a call_log row with direction "out" (no screen pop).
 *  - That leg ENDS (eventType "disconnected") → the call_log row gets ended_at.
 *
 * It also nudges call-recording to renew the Service App's Webex token once a day.
 *
 * We trigger on eventType "answered", not state "connected": "connected" repeats when
 * recording starts and when a held call resumes.
 *
 * Separately, every event on a call — inbound or outbound, from ringing to hang-up — updates
 * that person's leg in call_legs, which feeds the sales call stats wallboard. A leg that starts
 * with the park retrieve code (*88…) is a park pickup. Calls with a colleague are kept as
 * internal legs: the wallboard shows the person on a call, but the stats never count them.
 * Any other hang-up still ends a leg already being tracked.
 * An inbound leg also records the call queue that rang it, for the queue stats (After Hours).
 *
 * Deployed with verify_jwt off, because Webex cannot send a Supabase token. Instead Webex
 * signs each request with the webhook's secret (X-Spark-Signature = hex HMAC-SHA1 of the
 * raw body), and anything unsigned or wrongly signed is refused.
 *
 * Secrets: WEBEX_WEBHOOK_SECRET (Supabase → Edge Functions → Secrets).
 * SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
 */
import { createClient } from 'jsr:@supabase/supabase-js@2';

const SECRET = Deno.env.get('WEBEX_WEBHOOK_SECRET') ?? '';
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});
const enc = new TextEncoder();

type RemoteParty = { name?: string; number?: string; privacyEnabled?: boolean; callType?: string };
type Redirection = { reason?: string; redirectingParty?: RemoteParty };
type CallEvent = {
  resource?: string;
  actorId?: string;
  data?: {
    eventType?: string;
    personality?: string;
    callId?: string;
    callSessionId?: string;
    remoteParty?: RemoteParty;
    created?: string;
    answered?: string;
    disconnected?: string;
    redirections?: Redirection[];
  };
};

async function hmacSha1Hex(key: string, body: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-1' }, false, [
    'sign',
  ]);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(body)));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time compare, so the check does not leak how much of a guess was right. */
function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** +61412969818 → 0412969818. Anything else is kept as its digits. Null when withheld. */
function nationalNumber(p: RemoteParty | undefined): string | null {
  if (!p || p.privacyEnabled || !p.number) return null;
  const d = p.number.replace(/\D/g, '');
  if (!d) return null;
  return d.length === 11 && d.startsWith('61') ? '0' + d.slice(2) : d;
}

async function onAnswered(ev: CallEvent) {
  const d = ev.data!;
  const callId = d.callId;
  const personId = ev.actorId;
  if (!callId || !personId) return;

  const number = nationalNumber(d.remoteParty);
  const callerName = d.remoteParty?.name?.trim() || null;

  const [match, who] = await Promise.all([
    number ? db.rpc('match_caller', { num: number }) : Promise.resolve({ data: [] as string[], error: null }),
    db.from('webex_users').select('profile_id, pop').eq('webex_person_id', personId).maybeSingle(),
  ]);
  if (match.error) console.error('match_caller failed', match.error.message);
  if (who.error) console.error('webex_users lookup failed', who.error.message);
  const clientIds: string[] = (match.data as string[] | null) ?? [];
  const profileId: string | null = who.data?.profile_id ?? null;

  const log = await db.from('call_log').upsert(
    {
      webex_call_id: callId,
      webex_session_id: d.callSessionId ?? null,
      webex_person_id: personId,
      profile_id: profileId,
      number,
      caller_name: callerName,
      client_ids: clientIds,
      answered_at: d.answered ?? new Date().toISOString(),
    },
    { onConflict: 'webex_call_id', ignoreDuplicates: true },
  );
  if (log.error) console.error('call_log insert failed', log.error.message);

  if (profileId && who.data?.pop) {
    const pop = await db.from('screen_pops').upsert(
      { profile_id: profileId, webex_call_id: callId, number, caller_name: callerName, client_ids: clientIds },
      { onConflict: 'webex_call_id,profile_id', ignoreDuplicates: true },
    );
    if (pop.error) console.error('screen_pops insert failed', pop.error.message);
  }

  console.log(
    JSON.stringify({
      did: 'answered',
      mapped: !!profileId,
      pop: !!(profileId && who.data?.pop),
      withheld: !number,
      matches: clientIds.length,
    }),
  );

  // Screen pops are only needed for the moment of the call; keep the table small.
  const old = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const clean = await db.from('screen_pops').delete().lt('created_at', old);
  if (clean.error) console.error('screen_pops cleanup failed', clean.error.message);
}

/**
 * An outbound call to an outside number, once the far end picks up: a call_log row (direction
 * "out", client matched by the number dialled) so it shows on the client's Calls tab with its
 * recording. No screen pop: the agent chose who to call. Every event on the leg carries
 * `answered` once connected, so whichever arrives first logs it and the rest are ignored.
 */
async function onOutboundAnswered(ev: CallEvent) {
  const d = ev.data!;
  if (!d.callId || !ev.actorId || !d.answered) return;
  const number = nationalNumber(d.remoteParty);
  const [match, who] = await Promise.all([
    number ? db.rpc('match_caller', { num: number }) : Promise.resolve({ data: [] as string[], error: null }),
    db.from('webex_users').select('profile_id').eq('webex_person_id', ev.actorId).maybeSingle(),
  ]);
  if (match.error) console.error('match_caller failed', match.error.message);
  const log = await db.from('call_log').upsert(
    {
      webex_call_id: d.callId,
      webex_session_id: d.callSessionId ?? null,
      webex_person_id: ev.actorId,
      profile_id: who.data?.profile_id ?? null,
      number,
      caller_name: d.remoteParty?.name?.trim() || null,
      client_ids: (match.data as string[] | null) ?? [],
      answered_at: d.answered,
      direction: 'out',
    },
    { onConflict: 'webex_call_id', ignoreDuplicates: true },
  );
  if (log.error) console.error('call_log outbound insert failed', log.error.message);
}

/**
 * Once a day, asks call-recording to renew the Service App's Webex token, so recordings keep
 * playing without anyone generating tokens by hand. webex_token_due() says yes at most once
 * every 20 hours; calls arrive every business day, which is plenty for a 14-day token.
 */
async function renewWebexTokenDaily() {
  const due = await db.rpc('webex_token_due');
  if (due.error || !due.data) return;
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/call-recording`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'refresh' }),
  });
  console.log(JSON.stringify({ did: 'token-renew', status: res.status }));
}

async function onDisconnected(ev: CallEvent) {
  const d = ev.data!;
  if (!d.callId || !d.answered) return; // never answered on this leg: nothing was logged
  const r = await db
    .from('call_log')
    .update({ ended_at: d.disconnected ?? new Date().toISOString() })
    .eq('webex_call_id', d.callId)
    .is('ended_at', null);
  if (r.error) console.error('call_log end failed', r.error.message);
}

/**
 * Keeps call_legs up to date for the call stats. Events for a leg can arrive in any order;
 * record_call_leg() only ever fills gaps, so a late "received" never undoes an "answered".
 */
async function recordLeg(ev: CallEvent) {
  const d = ev.data!;
  if (!d.callId || !ev.actorId) return;
  // clickToDial is the desk phone ringing to start a click-to-dial; the same leg turns
  // into the originator once it dials out, and that is when it is recorded.
  const direction = d.personality === 'originator' ? 'out' : d.personality === 'terminator' ? 'in' : null;
  if (!direction) return;
  const rp = d.remoteParty;
  const external = rp?.callType === 'external';
  // Picking a call up from park: the leg opens dialling the retrieve code, then connects
  // to the original (external) caller.
  const park = direction === 'in' && /^\*88/.test(rp?.number ?? '');
  // A call with a colleague (same site: "location"; another site: "organization"). It shows on
  // the wallboard's live status but never in the stats, and no number is kept.
  const internal = !external && !park && (rp?.callType === 'location' || rp?.callType === 'organization');
  if (!external && !park && !internal) {
    // A hang-up showing none of those (e.g. a park pickup that found the call gone) still ends
    // a leg we are tracking, or it would sit on the wallboard as ringing. Only an existing open
    // leg is touched; nothing new is recorded.
    if (d.eventType === 'disconnected') await endTrackedLeg(d.callId, ev.actorId, d.disconnected);
    return;
  }
  const queue = direction === 'in' ? queueOf(d.redirections) : null;

  const r = await db.rpc('record_call_leg', {
    p_call_id: d.callId,
    p_session_id: d.callSessionId ?? null,
    p_person_id: ev.actorId,
    p_direction: direction,
    p_park: park,
    p_remote: external ? nationalNumber(rp) : null,
    p_created: d.created ?? null,
    p_answered: d.answered ?? null,
    p_ended: d.eventType === 'disconnected' ? (d.disconnected ?? new Date().toISOString()) : null,
    p_queue_name: queue?.name ?? null,
    p_queue_number: queue?.number ?? null,
    // record_call_leg() flips a leg to external for good once any event shows an outside party
    p_internal: internal,
  });
  if (r.error) console.error('record_call_leg failed', r.error.message);
}

/** Ends an open call_legs row for this person's leg, if there is one. */
async function endTrackedLeg(callId: string, personId: string, disconnected: string | undefined) {
  const r = await db
    .from('call_legs')
    .update({ ended_at: disconnected ?? new Date().toISOString() })
    .eq('webex_call_id', callId)
    .eq('webex_person_id', personId)
    .is('ended_at', null)
    .select('webex_call_id');
  if (r.error) console.error('call_legs end failed', r.error.message);
  else if (r.data?.length) console.log(JSON.stringify({ did: 'ended-tracked-leg' }));
}

/**
 * The call queue that rang this person (e.g. "Easytel After Hours", 0290584342), for the queue
 * stats. Webex sends it only on the ringing ("received") event, as a "callQueue" redirection;
 * later events leave redirections out, and record_call_leg() keeps the first value it got.
 * Webex lists the most recent redirection first, so a call passed from one queue to another
 * is credited to the queue that actually rang the person.
 */
function queueOf(redirections: Redirection[] | undefined): { name: string | null; number: string | null } | null {
  const q = redirections?.find((r) => r.reason === 'callQueue')?.redirectingParty;
  if (!q) return null;
  return { name: q.name?.trim() || null, number: nationalNumber({ ...q, privacyEnabled: false }) };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok');
  if (!SECRET) {
    console.error('WEBEX_WEBHOOK_SECRET is not set');
    return new Response('not configured', { status: 500 });
  }

  const body = await req.text();
  const sent = (req.headers.get('x-spark-signature') ?? '').toLowerCase();
  if (!sent || !sameHex(await hmacSha1Hex(SECRET, body), sent)) {
    console.warn('refused: bad signature');
    return new Response('bad signature', { status: 401 });
  }

  let ev: CallEvent;
  try {
    ev = JSON.parse(body);
  } catch {
    return new Response('ok');
  }

  const d = ev.data;
  const external = ev.resource === 'telephony_calls' && d?.remoteParty?.callType === 'external';
  const inbound = external && d!.personality === 'terminator';
  const outbound = external && d!.personality === 'originator';

  // Always answer 200 once the signature is good: Webex can disable a webhook that keeps failing,
  // and a lost pop is better than a dead webhook.
  const popAndLog = async () => {
    if (inbound && d!.eventType === 'answered') await onAnswered(ev);
    else if (outbound && d!.answered) await onOutboundAnswered(ev);
    if ((inbound || outbound) && d!.eventType === 'disconnected') await onDisconnected(ev);
  };
  const legs = async () => {
    if (ev.resource === 'telephony_calls' && d) await recordLeg(ev);
  };
  const results = await Promise.allSettled([popAndLog(), legs(), renewWebexTokenDaily()]);
  for (const r of results) {
    if (r.status === 'rejected') {
      console.error('handler failed', r.reason instanceof Error ? r.reason.message : String(r.reason));
    }
  }
  return new Response('ok');
});
