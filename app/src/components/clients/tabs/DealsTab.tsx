import { useProfiles } from '../../../hooks/useClients';
import { BRAND_LABEL, DEAL_TYPE_LABEL, fmtMoney, servicesTotal } from '../../../lib/dealImport';
import type { Deal } from '../../../lib/db.types';
import { fmtDate } from '../../../lib/format';

/**
 * The contracts this client has signed, newest first: what they pay and when it ends.
 * Deals arrive through QA imports; there is no hand entry yet. Admin and ops only.
 */
export function DealsTab({ deals }: { deals: Deal[] }) {
  const { data: profiles = [] } = useProfiles();
  const rep = (id: string | null) => profiles.find((p) => p.id === id)?.full_name;

  if (!deals.length)
    return (
      <div className="empty">
        <i className="ti ti-file-certificate" />
        <p>No deals yet. Deals saved from QA imports show here.</p>
      </div>
    );

  return (
    <div>
      {deals.map((d) => {
        const services = servicesTotal(d);
        const ended = !!d.contract_end && d.contract_end < new Date().toISOString().slice(0, 10);
        const voice =
          d.voice_kind &&
          [
            `${d.voice_qty ?? '?'} ${d.voice_kind === 'webex' ? 'Webex licence' : 'TIAB user'}${d.voice_qty === 1 ? '' : 's'}`,
            d.hunt_lines ? `${d.hunt_lines} hunt lines` : null,
            d.voice_total !== null ? `${fmtMoney(d.voice_total)}${d.discount ? ` less ${fmtMoney(d.discount)}` : ''}` : null,
            d.calls === 'unlimited' ? 'unlimited calls' : d.calls === 'allowance' ? `${fmtMoney(d.call_allowance)} call allowance` : null,
          ]
            .filter(Boolean)
            .join(' · ');
        const hardware =
          d.hardware_mode === 'finance'
            ? `Finance${d.finance_company ? ` with ${d.finance_company}` : ''}${d.monthly_rental !== null ? `, ${fmtMoney(d.monthly_rental)} a month` : ''}`
            : d.hardware_mode === 'outright'
              ? `Bought outright${d.outright_price !== null ? ` for ${fmtMoney(d.outright_price)}` : ''}`
              : null;
        return (
          <div className="job-card" key={d.id}>
            <span className={`badge ${d.brand === 'budget' ? 'badge-purple' : 'badge-blue'}`}>
              {BRAND_LABEL[d.brand]} · {DEAL_TYPE_LABEL[d.deal_type]}
            </span>
            <div className="job-body">
              <div style={{ fontWeight: 500, fontSize: 14, marginBottom: 4 }}>
                {services !== null ? `${fmtMoney(services)} a month ex GST` : 'No services on this deal'}
                {d.term_months ? ` · ${d.term_months} months` : ''}
              </div>
              <div className="job-meta" style={{ marginBottom: 4 }}>
                <span>
                  <i className="ti ti-signature" style={{ fontSize: 11 }} /> Signed {fmtDate(d.signed_date)}
                </span>
                {d.contract_end && (
                  <span style={ended ? { color: 'var(--amber)' } : undefined}>
                    <i className="ti ti-calendar-due" style={{ fontSize: 11 }} /> {ended ? 'Ended' : 'Ends'} {fmtDate(d.contract_end)}
                  </span>
                )}
                {rep(d.sales_rep) && (
                  <span>
                    <i className="ti ti-user-dollar" style={{ fontSize: 11 }} /> {rep(d.sales_rep)}
                  </span>
                )}
              </div>
              {voice && <div style={{ fontSize: 12, color: 'var(--text2)' }}>{voice}</div>}
              {(d.nbn_plan || d.internet_total !== null) && (
                <div style={{ fontSize: 12, color: 'var(--text2)' }}>
                  Internet: {d.nbn_plan || 'plan not recorded'}
                  {d.internet_total !== null ? ` · ${fmtMoney(d.internet_total)}` : ''}
                </div>
              )}
              {hardware && <div style={{ fontSize: 12, color: 'var(--text2)' }}>{hardware}</div>}
              {d.hardware && (
                <div style={{ fontSize: 12, color: 'var(--text3)', whiteSpace: 'pre-line' }}>{d.hardware}</div>
              )}
              {d.notes && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 4, whiteSpace: 'pre-line' }}>{d.notes}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
