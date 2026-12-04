import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDealImports, useQaInboxStatus } from '../hooks/useDealImports';
import { useProfiles } from '../hooks/useClients';
import { asChecks, asExtracted, BRAND_LABEL, DEAL_TYPE_LABEL } from '../lib/dealImport';
import type { DealImport, DealImportStatus } from '../lib/db.types';
import { fmtDate, fmtDateTime } from '../lib/format';

const FILTERS: { k: DealImportStatus | 'all'; label: string }[] = [
  { k: 'pending', label: 'Waiting' },
  { k: 'rejected', label: 'Rejected' },
  { k: 'saved', label: 'Saved' },
  { k: 'all', label: 'All' },
];

export function ImportStatusBadge({ imp }: { imp: Pick<DealImport, 'status' | 'moved_at'> }) {
  if (imp.status === 'pending') return <span className="badge badge-amber">Waiting</span>;
  if (imp.status === 'rejected') return <span className="badge badge-red">Rejected</span>;
  return (
    <span className="badge badge-green" title={imp.moved_at ? 'Folder moved to Done' : 'Folder not moved yet'}>
      Saved{imp.moved_at ? '' : ' · to move'}
    </span>
  );
}

/**
 * The task scans every 15 minutes, 9am–4pm on weekdays, but only while the PC that runs it is
 * on and awake. During those hours, a scan more than 35 minutes old means it has stopped.
 */
function inboxStale(lastChecked: string | null, now: Date) {
  const day = now.getDay();
  const mins = now.getHours() * 60 + now.getMinutes();
  if (day === 0 || day === 6 || mins < 9 * 60 + 35 || mins > 16 * 60 + 30) return false;
  return !lastChecked || now.getTime() - new Date(lastChecked).getTime() > 35 * 60_000;
}

function InboxChecked() {
  const { data: lastChecked, isLoading } = useQaInboxStatus();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  if (isLoading) return null;
  const when = lastChecked ? fmtDateTime(lastChecked) : 'never';
  if (inboxStale(lastChecked ?? null, now))
    return (
      <span
        className="badge badge-amber"
        title="The QA task checks !NewDeals every 15 minutes, 9am–4pm on weekdays. It runs on one PC, which may be off or asleep. New deals will come through once it's back."
      >
        <i className="ti ti-alert-triangle" /> Inbox not checked since {when}
      </span>
    );
  return (
    <span style={{ fontSize: 12, color: 'var(--text3)' }} title="Checked every 15 minutes, 9am–4pm on weekdays">
      Inbox checked {when}
    </span>
  );
}

/**
 * Deals the QA booking task read from !NewDeals. Each one waits here until admin or
 * ops check it against the paperwork and save it to the CRM, or reject it.
 */
export function QaImportsPage() {
  const navigate = useNavigate();
  const { data = [], isLoading, error } = useDealImports();
  const { data: profiles = [] } = useProfiles();
  const [filter, setFilter] = useState<DealImportStatus | 'all'>('pending');
  const [search, setSearch] = useState('');

  const q = search.trim().toLowerCase();
  const rows = data.filter(
    (r) =>
      (filter === 'all' || r.status === filter) &&
      (!q || [r.client_name, r.folder].some((v) => (v ?? '').toLowerCase().includes(q))),
  );
  const count = (k: DealImportStatus | 'all') => (k === 'all' ? data.length : data.filter((r) => r.status === k).length);
  const who = (id: string | null) => profiles.find((p) => p.id === id)?.full_name ?? '';

  return (
    <div className="page active" id="page-qa-imports">
      <div className="search-bar">
        <i className="ti ti-search" />
        <input
          type="text"
          placeholder="Search client or folder..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="filter-bar">
        {FILTERS.map((f) => (
          <button
            key={f.k}
            className={`filter-btn${filter === f.k ? ' active' : ''}`}
            onClick={() => setFilter(f.k)}
          >
            {f.label} ({count(f.k)})
          </button>
        ))}
      </div>
      <div className="card">
        <div className="card-head">
          <h3>QA booking imports ({rows.length})</h3>
          <InboxChecked />
        </div>
        {rows.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Deal</th>
                  <th>Signed</th>
                  <th>Issues</th>
                  <th>Received</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const x = asExtracted(r.extracted);
                  const issues = asChecks(r.checks).length;
                  return (
                    <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/qa-imports/${r.id}`)}>
                      <td>
                        <div style={{ fontWeight: 500 }}>{r.client_name || '(no name read)'}</div>
                        <div style={{ fontSize: 11, color: 'var(--text3)' }}>
                          <i className="ti ti-folder" /> {r.folder}
                        </div>
                      </td>
                      <td>
                        {x.brand ? BRAND_LABEL[x.brand] : '—'} · {x.deal_type ? DEAL_TYPE_LABEL[x.deal_type] : '—'}
                        {x.sales_rep && <div style={{ fontSize: 11, color: 'var(--text3)' }}>{x.sales_rep}</div>}
                      </td>
                      <td>{fmtDate(x.signed_date)}</td>
                      <td>
                        {issues ? (
                          <span className="badge badge-amber">
                            <i className="ti ti-alert-triangle" /> {issues}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text3)' }}>None</span>
                        )}
                      </td>
                      <td>{fmtDateTime(r.received_at)}</td>
                      <td>
                        <ImportStatusBadge imp={r} />
                        {r.status !== 'pending' && r.reviewed_by && (
                          <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>{who(r.reviewed_by)}</div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            <i className={`ti ${error ? 'ti-alert-circle' : isLoading ? 'ti-refresh' : 'ti-file-import'}`} />
            <p>
              {error
                ? `Could not load imports: ${(error as Error).message}`
                : isLoading
                  ? 'Loading...'
                  : filter === 'pending'
                    ? 'Nothing waiting. New deals in !NewDeals are read every 15 minutes, 9am–4pm on weekdays.'
                    : 'Nothing here.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
