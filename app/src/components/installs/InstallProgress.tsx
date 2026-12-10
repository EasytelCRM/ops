import { useInstallPortLinks, useInstallProgress, useInstallStepActions } from '../../hooks/useInstallTracker';
import { currentStep, stepsOf } from '../../lib/installSteps';
import { fmtDate } from '../../lib/format';
import { isAdminOrOps } from '../../lib/roles';
import { useAuth } from '../../state/AuthProvider';
import type { Profile } from '../../lib/db.types';
import { StepDot, stepText } from './StepDot';

const link = { color: 'var(--accent)', cursor: 'pointer' } as const;

/**
 * The install's steps as a checklist, in a column of its own at the right of the ticket
 * pane (beside the description box). Admin and ops tick the manual ones.
 */
export function InstallProgress({ jobId, profiles }: { jobId: string; profiles: Profile[] }) {
  const { profile } = useAuth();
  const { data: row } = useInstallProgress(jobId);
  const { click, logTicket } = useInstallStepActions();
  const { data: portLinks } = useInstallPortLinks();
  if (!row) return null;
  const links = portLinks?.get(row.id) ?? [];

  const steps = stepsOf(row);
  const open = row.status === 'Pending' || row.status === 'Incomplete';
  const current = open ? currentStep(steps) : null;
  const canTick = isAdminOrOps(profile) && open;

  return (
    <div
      className="form-group"
      style={{
        flex: 'none',
        width: 210,
        marginBottom: 0,
        paddingLeft: '1.25rem',
        borderLeft: '1px solid var(--border)',
        overflowY: 'auto',
        minHeight: 0,
      }}
    >
      <label className="lbl">Install progress</label>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 4 }}>
        {steps.map((s) => {
          const booked = s.k === 'booked';
          // Booked follows the install's due date, so it shows a calendar and the date, not a dot
          const text = booked
            ? row.due_date
              ? `Install date ${fmtDate(row.due_date)}`
              : 'Not booked: set the due date on this install'
            : stepText(s, profiles).slice(s.label.length + 2);
          return (
            <div key={s.k} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12 }}>
              {booked ? (
                <span
                  style={{
                    width: 22,
                    height: 22,
                    flexShrink: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 17,
                    color: row.due_date ? 'var(--green)' : current?.k === s.k ? 'var(--accent)' : 'var(--text3)',
                  }}
                >
                  <i className="ti ti-calendar" />
                </span>
              ) : (
                <StepDot
                  step={s}
                  current={current?.k === s.k}
                  canTick={canTick}
                  profiles={profiles}
                  onToggle={() => click(row, s.k, steps)}
                  links={links}
                />
              )}
              <div style={{ minWidth: 0, opacity: s.state === 'skip' ? 0.5 : 1 }}>
                <div style={{ fontWeight: current?.k === s.k ? 600 : 500, lineHeight: '22px' }}>{s.label}</div>
                <div
                  style={{ fontSize: 11, color: s.state === 'missed' ? 'var(--red)' : 'var(--text3)', lineHeight: 1.4 }}
                  title={text}
                >
                  {text}
                </div>
                {/* Each ticket lodged in Assist, by REQ number */}
                {s.k === 'porting' && links.length > 0 && s.state !== 'skip' && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 10px', fontSize: 11, marginTop: 2 }}>
                    {links.map((l) => (
                      <a
                        key={l.id}
                        href={l.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Open in Assist${l.phones ? ` · ${l.phones}` : ''}${l.status ? ` · ${l.status}` : ''}`}
                        style={{ ...link, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                      >
                        {l.req ?? l.phones ?? 'Assist ticket'}
                        <i className="ti ti-external-link" style={{ fontSize: 12 }} aria-hidden />
                      </a>
                    ))}
                  </div>
                )}
                {/* Not needed and Log ticket while nothing is lodged; Needed after all once cancelled */}
                {s.k === 'porting' && canTick && (s.state === 'missed' || s.state === 'skip' || (s.state === 'todo' && !links.length)) && (
                  <div style={{ display: 'flex', gap: 10, fontSize: 11, marginTop: 2 }}>
                    {s.state === 'skip' ? (
                      <span style={link} onClick={() => click(row, s.k, steps)}>
                        Needed after all
                      </span>
                    ) : (
                      <>
                        <span style={link} onClick={() => click(row, s.k, steps)}>
                          Not needed
                        </span>
                        {row.ports_total === 0 && (
                          <span style={link} onClick={() => logTicket(row)}>
                            Log ticket
                          </span>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
