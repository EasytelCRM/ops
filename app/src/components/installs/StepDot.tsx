import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { PortLink } from '../../hooks/useInstallTracker';
import { fmtDate } from '../../lib/format';
import { stepAction, stepClickable, type StepView } from '../../lib/installSteps';
import type { InstallTrackerRow, Profile } from '../../lib/db.types';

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
  links,
}: {
  step: StepView;
  current: boolean;
  canTick: boolean;
  onToggle: () => void;
  profiles: Profile[];
  /** Porting only: the install's tickets with an Assist link. Lodged or done, the dot opens them. */
  links?: PortLink[];
}) {
  if (step.k === 'porting' && links?.length && (step.state === 'todo' || step.state === 'done'))
    return <PortingLinkDot step={step} current={current} links={links} profiles={profiles} />;
  const clickable = canTick && stepClickable(step);
  const { style, icon } = dotLook(step, current, clickable);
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
      style={style}
    >
      {icon && <i className={`ti ${icon}`} />}
    </button>
  );
}

/** "REQ0057872", or the phone numbers when the link has no REQ number. */
const ticketName = (l: PortLink) => l.req ?? l.phones ?? 'Porting ticket';

/**
 * Opens an install's porting tickets in Assist: one ticket is a plain link, two or three
 * open a short list of them by REQ number. `children` is what is shown to click.
 */
function PortLinks({
  links,
  title,
  style,
  className,
  children,
}: {
  links: PortLink[];
  title: string;
  style?: CSSProperties;
  className?: string;
  children: ReactNode;
}) {
  const [menu, setMenu] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLAnchorElement & HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // The list closes on a click elsewhere, Esc, scrolling or resizing
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !triggerRef.current?.contains(t)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [menu]);

  if (links.length === 1)
    return (
      <a
        ref={triggerRef}
        href={links[0].url}
        target="_blank"
        rel="noopener noreferrer"
        title={title}
        aria-label={title}
        className={className}
        onClick={(e) => e.stopPropagation()}
        style={{ textDecoration: 'none', ...style }}
      >
        {children}
      </a>
    );

  // Fixed to the window so a table's scroll box can't clip it; above the trigger near the bottom
  const toggle = () => {
    if (menu) return setMenu(null);
    const r = triggerRef.current!.getBoundingClientRect();
    const height = links.length * 46 + 10;
    const width = 210;
    const below = r.bottom + 6 + height <= window.innerHeight;
    setMenu({
      top: below ? r.bottom + 6 : Math.max(8, r.top - 6 - height),
      left: Math.min(Math.max(8, r.left + r.width / 2 - width / 2), window.innerWidth - width - 8),
    });
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        title={title}
        aria-label={title}
        aria-haspopup="menu"
        aria-expanded={!!menu}
        className={className}
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        style={style}
      >
        {children}
      </button>
      {menu &&
        createPortal(
          <div ref={menuRef} className="port-link-menu" role="menu" style={{ top: menu.top, left: menu.left }}>
            {links.map((l) => (
              <a
                key={l.id}
                role="menuitem"
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMenu(null)}
              >
                <div>
                  <b>{ticketName(l)}</b>
                  {l.status && <span className="sub"> · {l.status}</span>}
                  <i className="ti ti-external-link" aria-hidden />
                </div>
                {l.req && l.phones && <div className="sub">{l.phones}</div>}
              </a>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

/** The install pane's Porting dot once its tickets are lodged in Assist: it opens them. */
function PortingLinkDot({
  step,
  current,
  links,
  profiles,
}: {
  step: StepView;
  current: boolean;
  links: PortLink[];
  profiles: Profile[];
}) {
  const look = dotLook(step, current, true).style;
  // Lodged: the link icon in the accent colour, so it reads as something to open
  const style = step.state === 'done' ? look : { ...look, color: 'var(--accent)' };
  const state = stepText(step, profiles);
  const title =
    links.length === 1
      ? `Open ${links[0].req ?? 'the porting ticket'} in Assist · ${state}`
      : `${links.length} porting tickets in Assist: click to pick one · ${state}`;
  return (
    <PortLinks links={links} title={title} style={{ ...style, position: 'relative' }}>
      <i className={`ti ${step.state === 'done' ? 'ti-check' : 'ti-external-link'}`} />
      {links.length > 1 && <span className="dot-count">{links.length}</span>}
    </PortLinks>
  );
}

/**
 * The tracker's Porting column: the porting tickets' own status rather than a dot. No
 * ticket or not lodged in Assist shows red; lodged ones open their Assist ticket.
 */
export function PortingStatus({ row, step, links }: { row: InstallTrackerRow; step: StepView; links: PortLink[] }) {
  const text = (label: string, color: string, title: string) => (
    <span style={{ fontSize: 11, fontWeight: 500, whiteSpace: 'nowrap', color }} title={title}>
      {label}
    </span>
  );
  if (step.state === 'skip') return text('Not needed', 'var(--text3)', 'Porting not needed: its tickets are cancelled');
  if (step.state === 'missed')
    return row.ports_total === 0
      ? text('No ticket', 'var(--red)', 'No porting ticket linked to this install')
      : text(
          'Not lodged',
          'var(--red)',
          row.ports_total > 1
            ? `${row.ports_lodged} of ${row.ports_total} porting tickets lodged in Assist`
            : 'The porting ticket has no Assist link yet',
        );

  // Lodged: Complete once every ticket is, otherwise Pending
  const done = step.state === 'done';
  const label = done ? 'Complete' : 'Pending';
  const badge = `badge badge-sm ${done ? 'badge-green' : 'badge-amber'}`;
  if (!links.length) return <span className={badge}>{label}</span>;
  const many = links.length > 1;
  const title = many
    ? `${links.length} porting tickets in Assist: click to pick one`
    : `Open ${links[0].req ?? 'the porting ticket'} in Assist`;
  return (
    <PortLinks
      links={links}
      title={title}
      className={`${badge} port-status-link`}
      style={many ? { border: 'none', cursor: 'pointer', font: 'inherit' } : undefined}
    >
      {many ? `${links.length} tickets · ${label}` : label}
      <i className="ti ti-external-link" aria-hidden />
    </PortLinks>
  );
}

/** A step dot's look: green tick, red mark, faded dash, accent ring or grey ring. */
function dotLook(step: StepView, current: boolean, clickable: boolean) {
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
  return { style: { ...base, ...look }, icon };
}
