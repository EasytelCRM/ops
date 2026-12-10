import { Fragment, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SvcBadges } from '../components/Badges';
import { BookedDate, PortingStatus, StepDot } from '../components/installs/StepDot';
import { useProfiles } from '../hooks/useClients';
import {
  useInstallPortLinks,
  useInstallStepActions,
  useInstallTracker,
  useRecentlyInstalled,
} from '../hooks/useInstallTracker';
import { clientName } from '../lib/clientName';
import { fmtDate } from '../lib/format';
import { INSTALL_STEPS, STUCK_DAYS, daysSince, trackerItem, type TrackerItem } from '../lib/installSteps';
import { isAdminOrOps } from '../lib/roles';
import { useAuth } from '../state/AuthProvider';

type Filter = 'all' | 'stuck' | 'missed';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Pending: not attended yet. Incomplete: attended, with work outstanding (NBN, a port...). */
const SECTIONS = [
  ['Pending', 'Pending'],
  ['Incomplete', 'Incomplete: attended, work outstanding'],
] as const;

/**
 * Where every open install is up to, one row each: Pending then Incomplete, each with the
 * unbooked ones first, then soonest install date. Admin and ops.
 */
export function InstallTrackerPage() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const canTick = isAdminOrOps(profile);
  const { data: rows = [], isLoading, error } = useInstallTracker();
  const { data: done = [] } = useRecentlyInstalled();
  const { data: profiles = [] } = useProfiles();
  const { click } = useInstallStepActions();
  const { data: portLinks } = useInstallPortLinks();
  const [filter, setFilter] = useState<Filter>('all');

  // Unbooked first (they need a date), then soonest install date. The rows arrive oldest
  // approval first and the sort is stable, so that settles ties.
  const items = useMemo(
    () =>
      [...rows]
        .sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? ''))
        .map(trackerItem),
    [rows],
  );
  const stuck = items.filter((i) => i.stuck);
  const missed = items.filter((i) => i.missedPorting);
  const shown = filter === 'stuck' ? stuck : filter === 'missed' ? missed : items;

  // Approved to Complete, over installs finished in the last 90 days. The median, so the odd
  // install logged long after it was approved doesn't drag the figure out; a completion
  // before approval can only be a mistyped date, so it is left out.
  const spans = done
    .filter((d) => d.completed_date && d.approved_on)
    .map((d) => daysSince(d.approved_on) - daysSince(d.completed_date))
    .filter((n) => n >= 0)
    .sort((a, b) => a - b);
  const mid = spans.length >> 1;
  const avgDays = spans.length
    ? Math.round(spans.length % 2 ? spans[mid] : (spans[mid - 1] + spans[mid]) / 2)
    : null;

  const openInstall = (i: TrackerItem) => navigate(`/installs?id=${i.row.id}`);

  const renderRow = (i: TrackerItem) => {
    const red = i.stuck || i.missedPorting;
    const cur = i.current;
    return (
      <tr key={i.row.id} style={red ? { boxShadow: 'inset 3px 0 0 var(--red)' } : undefined}>
        {/* Only the client cell opens the install: a near miss on a dot does nothing */}
        <td style={{ minWidth: 200, cursor: 'pointer' }} title="Open the install" onClick={() => openInstall(i)}>
          <div style={{ fontWeight: 500, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {clientName(i.row)}
            <span style={{ display: 'flex', gap: 4 }}>
              <SvcBadges services={i.row} sm />
            </span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>
            Approved {fmtDate(i.row.approved_on)} · {plural(daysSince(i.row.approved_on), 'day')} ago
          </div>
        </td>
        {i.steps.map((s) => (
          <td key={s.k} style={{ textAlign: 'center', padding: '10px 4px' }}>
            {s.k === 'booked' ? (
              <BookedDate due={i.row.due_date} current={cur?.k === s.k} />
            ) : s.k === 'porting' ? (
              // The porting tickets' own status; changes only with the tickets themselves
              <PortingStatus row={i.row} step={s} links={portLinks?.get(i.row.id) ?? []} />
            ) : (
              <StepDot
                step={s}
                current={cur?.k === s.k}
                canTick={canTick}
                profiles={profiles}
                onToggle={() => click(i.row, s.k, i.steps)}
              />
            )}
          </td>
        ))}
        <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
          {cur ? (
            <>
              <div style={{ color: cur.state === 'missed' ? 'var(--red)' : undefined, fontWeight: 500 }}>
                {cur.state !== 'missed'
                  ? cur.label
                  : i.row.ports_total === 0
                    ? 'Porting ticket missing'
                    : 'Porting not lodged'}
              </div>
              <div style={{ color: i.stuck ? 'var(--red)' : 'var(--text3)' }}>
                {i.idle ? `Nothing done for ${plural(i.idle, 'day')}` : 'Moved today'}
              </div>
            </>
          ) : (
            <span style={{ color: 'var(--text3)' }}>—</span>
          )}
        </td>
      </tr>
    );
  };

  return (
    <div className="page active" id="page-install-tracker">
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">In progress</div>
          <div className="stat-value">{isLoading ? '—' : items.length}</div>
          <div className="stat-sub">
            {isLoading
              ? 'Open installs'
              : `${items.filter((i) => i.row.status === 'Pending').length} pending · ${items.filter((i) => i.row.status === 'Incomplete').length} incomplete`}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Stuck</div>
          <div className="stat-value" style={stuck.length ? { color: 'var(--red)' } : undefined}>
            {isLoading ? '—' : stuck.length}
          </div>
          <div className="stat-sub">No step done in {STUCK_DAYS}+ days</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Missed porting</div>
          <div className="stat-value" style={missed.length ? { color: 'var(--red)' } : undefined}>
            {isLoading ? '—' : missed.length}
          </div>
          <div className="stat-sub">No ticket, or not lodged yet</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Days to install</div>
          <div className="stat-value">{avgDays ?? '—'}</div>
          <div className="stat-sub">
            {spans.length ? `Typical (median) of ${plural(spans.length, 'install')}, last 90 days` : 'None finished in the last 90 days'}
          </div>
        </div>
      </div>

      <div className="filter-bar">
        {(
          [
            ['all', `All (${items.length})`],
            ['stuck', `Stuck (${stuck.length})`],
            ['missed', `Missed porting (${missed.length})`],
          ] as const
        ).map(([k, label]) => (
          <button key={k} className={`filter-btn${filter === k ? ' active' : ''}`} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Client</th>
                {INSTALL_STEPS.map((s) => (
                  <th key={s.k} style={{ textAlign: 'center' }} title={s.label}>
                    {s.short}
                  </th>
                ))}
                <th>Waiting on</th>
              </tr>
            </thead>
            <tbody>
              {isLoading || error ? (
                <tr>
                  <td colSpan={INSTALL_STEPS.length + 2}>
                    <div className="empty">
                      <i className={`ti ${error ? 'ti-alert-circle' : 'ti-refresh'}`} />
                      <p>{error ? `Error loading installs: ${(error as Error).message}` : 'Loading...'}</p>
                    </div>
                  </td>
                </tr>
              ) : shown.length ? (
                // Pending (not attended yet) first, then Incomplete (attended, work outstanding)
                SECTIONS.map(([status, label], n) => {
                  const group = shown.filter((i) => i.row.status === status);
                  if (!group.length) return null;
                  // A gap above a section that follows another, so the split stands out
                  const gap = SECTIONS.slice(0, n).some(([s]) => shown.some((i) => i.row.status === s));
                  return (
                    <Fragment key={status}>
                      {gap && (
                        <tr aria-hidden>
                          <td
                            colSpan={INSTALL_STEPS.length + 2}
                            style={{ height: 18, padding: 0, border: 'none', background: 'var(--bg)' }}
                          />
                        </tr>
                      )}
                      <tr>
                        <td
                          colSpan={INSTALL_STEPS.length + 2}
                          style={{
                            background: 'var(--surface2)',
                            fontSize: 11,
                            fontWeight: 600,
                            letterSpacing: '.04em',
                            textTransform: 'uppercase',
                            color: 'var(--text3)',
                            padding: '6px 12px',
                          }}
                        >
                          {label} ({group.length})
                        </td>
                      </tr>
                      {group.map(renderRow)}
                    </Fragment>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={INSTALL_STEPS.length + 2}>
                    <div className="empty">
                      <i className="ti ti-list-check" />
                      <p>{filter === 'all' ? 'No installs in progress.' : 'Nothing here.'}</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
