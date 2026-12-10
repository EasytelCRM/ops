import { fmtDate } from '../../lib/format';
import { stepAction, stepClickable, type StepView } from '../../lib/installSteps';
import type { Profile } from '../../lib/db.types';

/** "QA call: done 3 Dec 2026 by Ray", for tooltips and the checklist. */
export function stepText(s: StepView, profiles: Profile[]): string {
  if (s.state === 'skip') return `${s.label}: not needed${s.hint ? ` (${s.hint})` : ''}`;
  if (s.state === 'missed') return `${s.label}: missed. ${s.hint ?? ''}`.trim();
  if (s.state === 'todo') return `${s.label}: to do${s.hint ? `. ${s.hint}` : ''}`;
  const who = s.by ? profiles.find((p) => p.id === s.by)?.full_name : null;
  return `${s.label}: done ${fmtDate(s.at)}${who ? ` by ${who}` : ''}${s.hint ? ` (${s.hint})` : ''}`;
}

/** "12 Dec", or "12 Dec 2027" outside this year. */
export function shortDate(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00`);
  return d.toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  });
}

/**
 * The Booked step as the install date itself: it ticks itself from the install's due date,
 * so it is shown as plain text rather than something that looks clickable.
 */
export function BookedDate({ due, current }: { due: string | null; current: boolean }) {
  return due ? (
    <span style={{ fontSize: 12, fontWeight: 500, whiteSpace: 'nowrap' }} title={`Install date ${fmtDate(due)}`}>
      {shortDate(due)}
    </span>
  ) : (
    <span
      style={{ fontSize: 11, whiteSpace: 'nowrap', color: current ? 'var(--accent)' : 'var(--text3)' }}
      title="No install date yet: set the due date on the install"
    >
      Not booked
    </span>
  );
}

/**
 * One step as a round marker: green tick when done, accent ring for the step it is waiting
 * on, grey ring still to come, faded dash when it does not apply, red when missed.
 * Manual steps are buttons for those who can tick them.
 */
export function StepDot({
  step,
  current,
  canTick,
  onToggle,
  profiles,
}: {
  step: StepView;
  current: boolean;
  canTick: boolean;
  onToggle: () => void;
  profiles: Profile[];
}) {
  const clickable = canTick && stepClickable(step);
  const base = {
    width: 22,
    height: 22,
    borderRadius: '50%',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 13,
    flexShrink: 0,
    cursor: clickable ? 'pointer' : 'default',
    padding: 0,
    background: 'var(--surface)',
    border: '2px solid var(--border2)',
    color: 'var(--text3)',
  } as const;
  const look =
    step.state === 'done'
      ? { background: 'var(--green)', borderColor: 'var(--green)', color: '#fff' }
      : step.state === 'missed'
        ? { background: 'var(--red)', borderColor: 'var(--red)', color: '#fff' }
        : step.state === 'skip'
          ? { borderStyle: 'dashed', opacity: 0.45 }
          : current
            ? { borderColor: 'var(--accent)', color: 'var(--accent)' }
            : {};
  const icon =
    step.state === 'done' ? 'ti-check' : step.state === 'missed' ? 'ti-exclamation-mark' : step.state === 'skip' ? 'ti-minus' : '';
  const title = stepText(step, profiles) + (clickable ? ` · ${stepAction(step)}` : '');

  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      // Not `disabled`: a disabled button shows no tooltip in some browsers
      aria-disabled={!clickable}
      tabIndex={clickable ? 0 : -1}
      onClick={(e) => {
        e.stopPropagation();
        if (clickable) onToggle();
      }}
      style={{ ...base, ...look }}
    >
      {icon && <i className={`ti ${icon}`} />}
    </button>
  );
}
