import type { InstallTrackerRow } from './db.types';

/**
 * The steps every new install goes through after approval, in order. Admin and ops tick
 * the manual ones; the database keeps the others (private.refresh_install) and completes
 * the install once every step that applies is done. Approval is not a step: it is always
 * done, and its date is where the clock starts.
 */
export type StepKey = 'qa_call' | 'booked' | 'provision' | 'porting' | 'nbn' | 'job_notes' | 'billing';
export type ManualStep = 'qa_call' | 'provision' | 'job_notes' | 'billing';

export interface StepDef {
  k: StepKey;
  label: string;
  /** Column heading on the tracker. */
  short: string;
  manual: boolean;
  /** What makes an automatic step tick, for its tooltip. */
  auto?: string;
}

export const INSTALL_STEPS: StepDef[] = [
  { k: 'qa_call', label: 'QA call', short: 'QA call', manual: true },
  { k: 'booked', label: 'Install date booked', short: 'Booked', manual: false, auto: 'Ticks itself when the install has a due date' },
  { k: 'provision', label: 'Provision phone services', short: 'Provision', manual: true },
  { k: 'porting', label: 'Porting', short: 'Porting', manual: false, auto: 'Ticks itself when every linked porting ticket is Complete' },
  { k: 'nbn', label: 'NBN', short: 'NBN', manual: false, auto: 'Ticks itself when router credentials are saved after the install was logged' },
  { k: 'job_notes', label: 'Job notes', short: 'Job notes', manual: true },
  { k: 'billing', label: 'Billing', short: 'Billing', manual: true },
];

export const isManualStep = (k: StepKey): k is ManualStep => !!INSTALL_STEPS.find((s) => s.k === k)?.manual;

/**
 * Whether admin/ops can click a step's dot: the manual steps that apply, and Porting
 * while it is not done (mark it not needed, or needed after all).
 */
export const stepClickable = (s: StepView) =>
  (isManualStep(s.k) && s.state !== 'skip') || (s.k === 'porting' && s.state !== 'done');

/** What clicking the dot does, for its tooltip. */
export function stepAction(s: StepView): string {
  if (s.k === 'porting')
    return s.state === 'skip' ? 'Click if porting is needed after all' : 'Click if no port is needed';
  return s.state === 'done' ? 'Click to untick' : 'Click to tick';
}

/** done; todo (still to do); skip (does not apply to this deal); missed (something that should exist does not). */
export type StepState = 'done' | 'todo' | 'skip' | 'missed';

export interface StepView extends StepDef {
  state: StepState;
  /** When it was done. */
  at: string | null;
  /** Who ticked it; null for the automatic steps. */
  by: string | null;
  /** A line of detail for the tooltip and the checklist. */
  hint?: string;
}

/** A row's steps, each with its state, in order. */
export function stepsOf(r: InstallTrackerRow): StepView[] {
  return INSTALL_STEPS.map((s): StepView => {
    if (s.k === 'provision' && !r.svc_webex && !r.svc_nec)
      return { ...s, state: 'skip', at: null, by: null, hint: 'No Webex or TIAB on this deal' };
    if (s.k === 'nbn' && !r.svc_internet)
      return { ...s, state: 'skip', at: null, by: null, hint: 'No Internet on this deal' };
    const done = r.steps?.[s.k];
    if (s.k === 'porting') return portingStep(s, r, done);
    if (done) return { ...s, state: 'done', at: done.at, by: done.by };
    return { ...s, state: 'todo', at: null, by: null, hint: s.auto };
  });
}

/**
 * Porting, from the tickets linked to the install: red until every open ticket has its
 * ticket link, then empty until they are all Complete. All cancelled: not needed.
 */
function portingStep(
  s: StepDef,
  r: InstallTrackerRow,
  done: InstallTrackerRow['steps'][StepKey],
): StepView {
  const n = r.ports_total;
  if (done)
    return { ...s, state: 'done', at: done.at, by: done.by, hint: n > 1 ? `${n} porting tickets complete` : undefined };
  if (n === 0)
    return r.ports_cancelled > 0
      ? { ...s, state: 'skip', at: null, by: null, hint: 'Not needed: the porting ticket was cancelled' }
      : { ...s, state: 'missed', at: null, by: null, hint: 'No porting ticket linked to this install' };
  if (r.ports_lodged < n)
    return {
      ...s,
      state: 'missed',
      at: null,
      by: null,
      hint: n > 1 ? `${r.ports_lodged} of ${n} porting tickets lodged` : 'Not lodged: the porting ticket has no ticket link',
    };
  return {
    ...s,
    state: 'todo',
    at: null,
    by: null,
    hint: n > 1 ? `Lodged: ${r.ports_complete} of ${n} complete` : 'Lodged: waiting for the port to be marked Complete',
  };
}

/** The first step still waiting, or null when everything that applies is done. */
export const currentStep = (steps: StepView[]) => steps.find((s) => s.state === 'todo' || s.state === 'missed') ?? null;

/** A date (YYYY-MM-DD, read as local midnight) or a timestamp, as a Date. */
const asDate = (d: string) => new Date(d.length === 10 ? `${d}T00:00:00` : d);

/** Whole days from a date or timestamp to today. */
export function daysSince(d: string | null | undefined): number {
  if (!d) return 0;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const then = asDate(d);
  then.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((start.getTime() - then.getTime()) / 86400000));
}

/** When the install last moved: the newest done step, or its approval when nothing is done yet. */
export function lastProgress(approvedOn: string, steps: StepView[]): string {
  let best = approvedOn;
  for (const s of steps) {
    if (s.state !== 'done' || !s.at) continue;
    if (asDate(s.at) > asDate(best)) best = s.at;
  }
  return best;
}

/** An install goes red after this many days without a step being done. */
export const STUCK_DAYS = 7;

export interface TrackerItem {
  row: InstallTrackerRow;
  steps: StepView[];
  current: StepView | null;
  /** Days since the last step was done. */
  idle: number;
  stuck: boolean;
  missedPorting: boolean;
}

export function trackerItem(row: InstallTrackerRow): TrackerItem {
  const steps = stepsOf(row);
  const idle = daysSince(lastProgress(row.approved_on, steps));
  return {
    row,
    steps,
    current: currentStep(steps),
    idle,
    stuck: idle >= STUCK_DAYS,
    missedPorting: steps.some((s) => s.k === 'porting' && s.state === 'missed'),
  };
}

/** Would ticking this step leave nothing else to do? Then the database completes the install. */
export const tickCompletes = (steps: StepView[], k: StepKey) =>
  steps.every((s) => s.k === k || s.state === 'done' || s.state === 'skip');
