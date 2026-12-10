import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { sb } from '../lib/supabase';
import { useClients, useProfiles } from '../hooks/useClients';
import { useClientSitesContacts, useDealImports } from '../hooks/useDealImports';
import { ServiceChip } from '../components/ServiceChip';
import { StaffOptions } from '../components/StaffOptions';
import { ImportStatusBadge } from './QaImportsPage';
import {
  asChecks,
  asExtracted,
  BRAND_LABEL,
  buildPayload,
  DEAL_TYPE_LABEL,
  findMatches,
  fmtMoney,
  formFromExtracted,
  jobDescription,
  HARDWARE_LABEL,
  money,
  nameKey,
  servicesTotal,
  validate,
  type ReviewForm,
} from '../lib/dealImport';
import { clientName, clientNameMatches } from '../lib/clientName';
import { fmtDateTime, localYmd } from '../lib/format';
import { isActiveStaff } from '../lib/roles';
import { useToast } from '../state/ToastProvider';
import type { DealBrand, DealType, HardwareMode } from '../lib/db.types';

function Section({ title, icon, children, action }: { title: string; icon: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="card">
      <div className="card-head">
        <h3>
          <i className={`ti ${icon}`} style={{ marginRight: 6 }} />
          {title}
        </h3>
        {action}
      </div>
      <div className="card-body">{children}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="form-group">
      <label className="lbl">{label}</label>
      {children}
    </div>
  );
}

const sameAddress = (a: string | null | undefined, b: string | null | undefined) =>
  nameKey(a).replace(/\b(st|street|rd|road|ave|avenue)\b/g, '') === nameKey(b).replace(/\b(st|street|rd|road|ave|avenue)\b/g, '');

/**
 * Checking one QA import against the paperwork, then saving it to the CRM in one go with
 * import_deal(): client (new or existing), contact, site, install job, porting ticket, deal.
 */
export function QaImportReviewPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data: imports, isLoading, error } = useDealImports();
  const { data: profiles = [], isSuccess: profilesReady } = useProfiles();
  const { data: clients = [], isSuccess: clientsReady } = useClients();
  const imp = imports?.find((r) => r.id === id);
  const x = useMemo(() => asExtracted(imp?.extracted), [imp?.extracted]);
  const checks = asChecks(imp?.checks);
  const matches = useMemo(() => (imp ? findMatches(x, clients) : []), [imp, x, clients]);

  const [form, setForm] = useState<ReviewForm | null>(null);
  /** The import as it was when the form was filled, to notice the task re-reading the folder. */
  const [loadedAt, setLoadedAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [clientSearch, setClientSearch] = useState('');

  const fill = () => {
    if (!imp) return;
    const f = formFromExtracted(x, profiles);
    // Approval is the day the paperwork reached QA triage, not the signed date on it
    f.approval_date = localYmd(new Date(imp.received_at));
    // A renewal whose paperwork clearly matches one client starts on that client
    const top = matches[0];
    if (x.deal_type === 'renewal' && top && top.score >= 6) {
      f.clientMode = 'existing';
      f.clientId = top.client.id;
    }
    f.job_description = jobDescription(x, f.clientMode === 'existing');
    setForm(f);
    setLoadedAt(imp.updated_at);
    setErrors([]);
  };

  useEffect(() => {
    if (!form && imp && profilesReady && clientsReady) fill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imp, profilesReady, clientsReady]);

  const set = <K extends keyof ReviewForm>(k: K, v: ReviewForm[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const patch = (p: Partial<ReviewForm>) => setForm((f) => (f ? { ...f, ...p } : f));

  // "a new" / "an existing installation" follows the client choice, until someone edits the text
  const setClientMode = (m: ReviewForm['clientMode']) =>
    setForm((f) => {
      if (!f) return f;
      const untouched = f.job_description === jobDescription(x, f.clientMode === 'existing');
      return { ...f, clientMode: m, job_description: untouched ? jobDescription(x, m === 'existing') : f.job_description };
    });

  // An existing client: point the install at its matching (or primary) site, and skip
  // adding a contact it already has. Once per chosen client, so later edits stick.
  const chosen = form?.clientMode === 'existing' ? form.clientId : '';
  const { data: existing } = useClientSitesContacts(chosen);
  const defaultsFor = useRef('');
  useEffect(() => {
    if (!existing || !chosen || defaultsFor.current === chosen) return;
    defaultsFor.current = chosen;
    const site =
      existing.sites.find((s) => x.site?.address && sameAddress(s.address, x.site.address)) ??
      (x.site?.address ? undefined : existing.sites.find((s) => s.is_primary));
    const hasContact = existing.contacts.some(
      (c) =>
        (x.contact?.name && nameKey(c.name) === nameKey(x.contact.name)) ||
        (x.contact?.email && (c.email ?? '').toLowerCase() === x.contact.email.toLowerCase()),
    );
    patch({ siteId: site ? site.id : x.site?.address ? 'new' : '', addContact: !!x.contact?.name && !hasContact });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing, chosen]);

  if (isLoading || !profilesReady || (imp && !form))
    return (
      <div className="page active">
        <div className="empty">
          <i className="ti ti-refresh" />
          <p>Loading...</p>
        </div>
      </div>
    );
  if (error || !imp || !form)
    return (
      <div className="page active">
        <div className="empty">
          <i className="ti ti-alert-circle" />
          <p>{error ? `Could not load: ${(error as Error).message}` : 'This import no longer exists.'}</p>
          <button className="btn btn-sm" style={{ marginTop: 12 }} onClick={() => navigate('/qa-imports')}>
            Back to QA imports
          </button>
        </div>
      </div>
    );

  const pending = imp.status === 'pending';
  const changedSince = pending && loadedAt && imp.updated_at !== loadedAt;
  const reps = profiles.filter((p) => (p.is_sales_rep && isActiveStaff(p)) || p.id === form.sales_rep);
  const chosenClient = clients.find((c) => c.id === form.clientId);
  const who = (pid: string | null) => profiles.find((p) => p.id === pid)?.full_name ?? 'someone';
  const services = servicesTotal({
    voice_total: form.voice_kind ? money(form.voice_total) : null,
    discount: form.voice_kind ? money(form.discount) : null,
    internet_total: money(form.internet_total),
  });
  const searchHits =
    clientSearch.trim().length >= 2
      ? clients
          .filter(
            (c) =>
              clientNameMatches(c, clientSearch.trim().toLowerCase()) ||
              (c.account_number ?? '').includes(clientSearch.trim()),
          )
          .slice(0, 8)
      : [];

  const pickClient = (cid: string) => {
    setClientMode('existing');
    set('clientId', cid);
    setClientSearch('');
  };

  const save = async () => {
    const errs = validate(form);
    setErrors(errs);
    if (errs.length) return toast(errs[0], 'warn');
    setBusy(true);
    try {
      const { data, error: err } = await sb.rpc('import_deal', { p_import: imp.id, p: buildPayload(form) });
      if (err) throw err;
      void queryClient.invalidateQueries();
      toast(
        form.clientMode === 'new' ? `Saved: ${form.trading_name || form.company} is ${data.account_number ?? 'added'}` : 'Deal saved to the client',
      );
      navigate(`/client/${data.client_id}`);
    } catch (e) {
      toast(`Save failed: ${(e as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  const reject = async () => {
    const reason = prompt(
      'Why is this being rejected?\n\nIt comes back here only if the paperwork in its folder changes.',
    );
    if (reason === null) return;
    if (!reason.trim()) return toast('Say why it is being rejected', 'warn');
    setBusy(true);
    try {
      const { error: err } = await sb.rpc('reject_deal_import', { p_import: imp.id, p_reason: reason.trim() });
      if (err) throw err;
      void queryClient.invalidateQueries({ queryKey: ['dealImports'] });
      toast('Rejected');
      navigate('/qa-imports');
    } catch (e) {
      toast(`Reject failed: ${(e as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  const text = (k: keyof ReviewForm, placeholder = '', type = 'text') => (
    <input
      className="fi"
      type={type}
      value={form[k] as string}
      placeholder={placeholder}
      onChange={(e) => set(k, e.target.value as never)}
    />
  );
  const check = (k: keyof ReviewForm, label: string) => (
    <label className="checkbox-label">
      <input type="checkbox" checked={form[k] as boolean} onChange={(e) => set(k, e.target.checked as never)} /> {label}
    </label>
  );

  return (
    <div className="page active" id="page-qa-review">
      <div style={{ marginBottom: 12 }}>
        <button className="btn btn-sm" onClick={() => navigate('/qa-imports')}>
          <i className="ti ti-arrow-left" /> QA imports
        </button>
      </div>
      <div className="profile-layout">
        {/* ---- What the task read, and what needs a person ---- */}
        <div>
          <div className="profile-card" style={{ textAlign: 'left' }}>
            <div className="profile-name" style={{ textAlign: 'left' }}>
              {imp.client_name || '(no name read)'}
            </div>
            <div className="profile-sub" style={{ textAlign: 'left' }}>
              <i className="ti ti-folder" /> !NewDeals\{imp.folder}
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 12 }}>
              <ImportStatusBadge imp={imp} />
              {x.brand && <span className="badge badge-blue">{BRAND_LABEL[x.brand]}</span>}
              {x.deal_type && <span className="badge badge-gray">{DEAL_TYPE_LABEL[x.deal_type]}</span>}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.6 }}>
              <div>Read {fmtDateTime(imp.received_at)}</div>
              {imp.reviewed_at && (
                <div>
                  {imp.status === 'saved' ? 'Saved' : 'Rejected'} by {who(imp.reviewed_by)}, {fmtDateTime(imp.reviewed_at)}
                </div>
              )}
              {imp.reject_reason && <div>Reason: {imp.reject_reason}</div>}
              {x.docs?.booking && (
                <div style={{ marginTop: 6 }}>
                  <i className="ti ti-file-text" /> {x.docs.booking}
                </div>
              )}
              {x.docs?.notes && (
                <div>
                  <i className="ti ti-file-text" /> {x.docs.notes}
                </div>
              )}
            </div>
            {imp.status === 'saved' && imp.client_id && (
              <button className="btn btn-sm btn-primary" style={{ marginTop: 12 }} onClick={() => navigate(`/client/${imp.client_id}`)}>
                <i className="ti ti-user" /> Open client
              </button>
            )}
          </div>

          <div className="card">
            <div className="card-head">
              <h3>
                <i className="ti ti-alert-triangle" style={{ marginRight: 6 }} />
                Check against the paperwork ({checks.length})
              </h3>
            </div>
            <div className="card-body" style={{ fontSize: 13 }}>
              {checks.length ? (
                checks.map((c, i) => (
                  <div key={i} style={{ marginBottom: 10 }}>
                    <strong>{c.label}</strong> {c.detail}
                  </div>
                ))
              ) : (
                <span style={{ color: 'var(--text3)' }}>Nothing flagged. Still compare it with the paperwork.</span>
              )}
            </div>
          </div>

          {pending && (
            <div className="card">
              <div className="card-head">
                <h3>
                  <i className="ti ti-users" style={{ marginRight: 6 }} />
                  Already a client?
                </h3>
              </div>
              <div className="card-body" style={{ fontSize: 13 }}>
                {matches.length ? (
                  matches.map((m) => (
                    <div
                      key={m.client.id}
                      style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', display: 'flex', gap: 8, alignItems: 'center' }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 500 }}>{clientName(m.client)}</div>
                        <div style={{ fontSize: 11, color: 'var(--text3)' }}>
                          {m.client.account_number || 'No account'} · {m.reasons.join(', ')}
                        </div>
                      </div>
                      {form.clientId === m.client.id && form.clientMode === 'existing' ? (
                        <span className="badge badge-green">Chosen</span>
                      ) : (
                        <button className="btn btn-sm" onClick={() => pickClient(m.client.id)}>
                          Use
                        </button>
                      )}
                    </div>
                  ))
                ) : (
                  <span style={{ color: 'var(--text3)' }}>No client in the CRM matches the ABN, name, phone or email.</span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ---- The record to save ---- */}
        <div>
          {changedSince && (
            <div className="card" style={{ borderColor: 'var(--amber)' }}>
              <div className="card-body" style={{ display: 'flex', gap: 12, alignItems: 'center', fontSize: 13 }}>
                <i className="ti ti-alert-triangle" style={{ color: 'var(--amber)', fontSize: 18 }} />
                <span style={{ flex: 1 }}>The paperwork changed and was read again since you opened this.</span>
                <button className="btn btn-sm" onClick={fill}>
                  Load the new reading
                </button>
              </div>
            </div>
          )}
          {!pending && (
            <div className="card">
              <div className="card-body" style={{ fontSize: 13, color: 'var(--text2)' }}>
                <i className="ti ti-info-circle" /> {imp.status === 'saved' ? 'Saved.' : 'Rejected.'} Below is what was read from
                the paperwork; {imp.status === 'saved' ? 'the client profile has what was saved.' : 'nothing was saved.'}
              </div>
            </div>
          )}

          <fieldset disabled={!pending || busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <Section
              title="Client"
              icon="ti-building"
              action={
                <div style={{ display: 'flex', gap: 4 }}>
                  {(['new', 'existing'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`filter-btn${form.clientMode === m ? ' active' : ''}`}
                      onClick={() => setClientMode(m)}
                    >
                      {m === 'new' ? 'New client' : 'Existing client'}
                    </button>
                  ))}
                </div>
              }
            >
              {form.clientMode === 'existing' ? (
                <>
                  {chosenClient ? (
                    <div className="job-card" style={{ alignItems: 'center' }}>
                      <div className="job-body">
                        <div style={{ fontWeight: 500 }}>{clientName(chosenClient)}</div>
                        <div className="job-meta">
                          <span>{chosenClient.account_number || 'No account number'}</span>
                          {chosenClient.trading_name && <span>{chosenClient.company}</span>}
                          {chosenClient.abn && <span>ABN {chosenClient.abn}</span>}
                        </div>
                      </div>
                      <button type="button" className="btn btn-sm" onClick={() => set('clientId', '')}>
                        Change
                      </button>
                    </div>
                  ) : (
                    <div className="form-group" style={{ position: 'relative' }}>
                      <input
                        className="fi"
                        value={clientSearch}
                        placeholder="Search clients by name or account number..."
                        onChange={(e) => setClientSearch(e.target.value)}
                      />
                      {searchHits.map((c) => (
                        <div
                          key={c.id}
                          style={{ padding: '8px 4px', borderBottom: '1px solid var(--border)', cursor: 'pointer', fontSize: 13 }}
                          onClick={() => pickClient(c.id)}
                        >
                          {clientName(c)}{' '}
                          <span style={{ color: 'var(--text3)', fontSize: 12 }}>{c.account_number}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <Field label="ABN (saved only if the client has none)">{text('abn', '11 digits')}</Field>
                </>
              ) : (
                <>
                  <div className="form-row">
                    <Field label="Entity name *">{text('company', 'Acme Pty Ltd')}</Field>
                    <Field label="Trading name">{text('trading_name', 'If different')}</Field>
                  </div>
                  <div className="form-row">
                    <Field label="ABN">{text('abn', '11 digits')}</Field>
                    <Field label="Account number">
                      <div style={{ display: 'flex', gap: 4 }}>
                        {(['easytel', 'budget'] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            className={`filter-btn${form.series === s ? ' active' : ''}`}
                            onClick={() => set('series', s)}
                          >
                            {BRAND_LABEL[s]} {s === 'easytel' ? '30xxxx' : '60xxxx'}
                          </button>
                        ))}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 4 }}>Next free number, given on save</div>
                    </Field>
                  </div>
                  <div className="form-row">
                    <Field label="Phone">{text('phone', '02 9000 0000')}</Field>
                    <Field label="Email">{text('email', 'info@company.com.au')}</Field>
                  </div>
                </>
              )}
              <Field label={`Sales rep${x.sales_rep ? ` (paperwork: ${x.sales_rep})` : ''}`}>
                <select className="fi" value={form.sales_rep} onChange={(e) => set('sales_rep', e.target.value)}>
                  <option value="">—</option>
                  {reps.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name || p.email}
                    </option>
                  ))}
                </select>
                {form.clientMode === 'existing' && (
                  <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 4 }}>
                    Recorded on the deal; the client's own sales rep is not changed.
                  </div>
                )}
              </Field>
            </Section>

            <Section title="Contact" icon="ti-user" action={check('addContact', form.clientMode === 'new' ? 'Add as primary contact' : 'Add to the client')}>
              {form.addContact ? (
                <>
                  <div className="form-row">
                    <Field label="Name">{text('ct_name')}</Field>
                    <Field label="Note">{text('ct_note', 'e.g. Director')}</Field>
                  </div>
                  <div className="form-row">
                    <Field label="Phone">{text('ct_phone')}</Field>
                    <Field label="Mobile">{text('ct_mobile')}</Field>
                  </div>
                  <Field label="Email">{text('ct_email')}</Field>
                </>
              ) : (
                <span style={{ fontSize: 13, color: 'var(--text3)' }}>No contact added.</span>
              )}
            </Section>

            <Section title="Installation site" icon="ti-map-pin">
              <Field label="Site">
                <select className="fi" value={form.siteId} onChange={(e) => set('siteId', e.target.value)}>
                  {form.clientMode === 'existing' &&
                    (existing?.sites ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                        {s.is_primary ? ' (primary)' : ''} – {s.address}
                      </option>
                    ))}
                  <option value="new">New address</option>
                  <option value="">No site</option>
                </select>
              </Field>
              {form.siteId === 'new' && (
                <div className="form-row">
                  <Field label="Site name">{text('site_name', 'Main Site')}</Field>
                  <Field label="Address">{text('site_address', '123 Main St, Sydney NSW 2000')}</Field>
                </div>
              )}
            </Section>

            <Section title="New install job" icon="ti-tool">
              <div className="form-row">
                <Field label="Approval date">{text('approval_date', '', 'date')}</Field>
                <Field label="Install date (blank until booked)">{text('due_date', '', 'date')}</Field>
              </div>
              <Field label="Technician">
                <select className="fi" value={form.assigned_to} onChange={(e) => set('assigned_to', e.target.value)}>
                  <StaffOptions profiles={profiles} selectedId={form.assigned_to} />
                </select>
              </Field>
              <div className="svc-chips" style={{ marginBottom: 14 }}>
                {(['svc_webex', 'svc_nec', 'svc_internet'] as const).map((k) => (
                  <ServiceChip key={k} svc={k} checked={form[k] as boolean} onChange={(on) => set(k, on as never)} />
                ))}
              </div>
              <div className="form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <label className="lbl">Description</label>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ marginBottom: 4 }}
                    title="Replace the description with a fresh one from the paperwork"
                    onClick={() => set('job_description', jobDescription(x, form.clientMode === 'existing'))}
                  >
                    <i className="ti ti-refresh" /> Rebuild from paperwork
                  </button>
                </div>
                <textarea
                  className="fi"
                  rows={18}
                  style={{ fontFamily: 'inherit' }}
                  value={form.job_description}
                  onChange={(e) => set('job_description', e.target.value)}
                />
              </div>
            </Section>

            <Section title="Porting ticket" icon="ti-phone-outgoing" action={check('addPorting', 'Log a porting ticket')}>
              {form.addPorting ? (
                <>
                  <Field label="Losing carrier">{text('losing_carrier', 'e.g. Telstra')}</Field>
                  <Field label="Notes">
                    <textarea className="fi" rows={4} value={form.port_notes} onChange={(e) => set('port_notes', e.target.value)} />
                  </Field>
                  <div style={{ fontSize: 11, color: 'var(--text3)' }}>Ticket number starts as TBC, as for every new install.</div>
                </>
              ) : (
                <span style={{ fontSize: 13, color: 'var(--text3)' }}>No porting ticket.</span>
              )}
            </Section>

            <Section title="Deal" icon="ti-file-certificate">
              <div className="form-row">
                <Field label="Brand">
                  <select className="fi" value={form.brand} onChange={(e) => set('brand', e.target.value as DealBrand)}>
                    {(['easytel', 'budget'] as const).map((b) => (
                      <option key={b} value={b}>
                        {BRAND_LABEL[b]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Type">
                  <select className="fi" value={form.deal_type} onChange={(e) => set('deal_type', e.target.value as DealType)}>
                    {(['new', 'renewal', 'airtime'] as const).map((t) => (
                      <option key={t} value={t}>
                        {DEAL_TYPE_LABEL[t]}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="form-row">
                <Field label="Signed date *">{text('signed_date', '', 'date')}</Field>
                <Field label="Term (months)">{text('term_months', 'e.g. 60')}</Field>
              </div>

              <Field label="Hardware">
                <div style={{ display: 'flex', gap: 4 }}>
                  {(['finance', 'outright', 'none'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`filter-btn${form.hardware_mode === m ? ' active' : ''}`}
                      onClick={() => set('hardware_mode', m as HardwareMode)}
                    >
                      {HARDWARE_LABEL[m]}
                    </button>
                  ))}
                </div>
              </Field>
              {form.hardware_mode === 'finance' && (
                <div className="form-row">
                  <Field label="Finance company">{text('finance_company')}</Field>
                  <Field label="Monthly rental (ex GST)">{text('monthly_rental', '$')}</Field>
                </div>
              )}
              {form.hardware_mode === 'outright' && <Field label="Outright price (ex GST)">{text('outright_price', '$')}</Field>}
              {form.hardware_mode !== 'none' && (
                <Field label="Items (one per line)">
                  <textarea className="fi" rows={3} value={form.hardware} onChange={(e) => set('hardware', e.target.value)} />
                </Field>
              )}

              <Field label="Voice">
                <div style={{ display: 'flex', gap: 4 }}>
                  {(['webex', 'nec', ''] as const).map((k) => (
                    <button
                      key={k || 'none'}
                      type="button"
                      className={`filter-btn${form.voice_kind === k ? ' active' : ''}`}
                      onClick={() => set('voice_kind', k)}
                    >
                      {k === 'webex' ? 'Webex' : k === 'nec' ? 'TIAB' : 'None'}
                    </button>
                  ))}
                </div>
              </Field>
              {form.voice_kind && (
                <>
                  <div className="form-row">
                    <Field label={form.voice_kind === 'webex' ? 'Licences' : 'Users'}>{text('voice_qty')}</Field>
                    {form.voice_kind === 'nec' ? <Field label="Hunt lines">{text('hunt_lines')}</Field> : <div />}
                  </div>
                  <div className="form-row">
                    <Field label="Voice total a month (ex GST)">{text('voice_total', '$')}</Field>
                    <Field label="Discount a month">{text('discount', '$')}</Field>
                  </div>
                  <div className="form-row">
                    <Field label="Calls">
                      <select className="fi" value={form.calls} onChange={(e) => set('calls', e.target.value as ReviewForm['calls'])}>
                        <option value="">—</option>
                        <option value="unlimited">Unlimited</option>
                        <option value="allowance">Allowance</option>
                      </select>
                    </Field>
                    {form.calls === 'allowance' ? <Field label="Call allowance">{text('call_allowance', '$')}</Field> : <div />}
                  </div>
                </>
              )}

              <div className="form-row">
                <Field label="NBN plan">{text('nbn_plan', 'Blank if none')}</Field>
                <Field label="Internet a month (ex GST)">{text('internet_total', '$')}</Field>
              </div>
              <Field label="Notes">
                <textarea className="fi" rows={2} value={form.deal_notes} onChange={(e) => set('deal_notes', e.target.value)} />
              </Field>
              <div style={{ fontSize: 13, color: 'var(--text2)' }}>
                Services a month: <strong>{fmtMoney(services)}</strong> ex GST
                {services !== null && <> · {fmtMoney(Math.round(services * 110) / 100)} inc GST</>}
              </div>
            </Section>
          </fieldset>

          {pending && (
            <div className="card">
              <div className="card-body">
                {errors.length > 0 && (
                  <div style={{ color: 'var(--red)', fontSize: 13, marginBottom: 12 }}>
                    {errors.map((e) => (
                      <div key={e}>
                        <i className="ti ti-alert-circle" /> {e}
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <button className="btn btn-danger" disabled={busy} onClick={() => void reject()}>
                    <i className="ti ti-x" /> Reject
                  </button>
                  <button className="btn btn-primary" disabled={busy} onClick={() => void save()}>
                    <i className="ti ti-check" /> {busy ? 'Saving…' : 'Save to CRM'}
                  </button>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 8, textAlign: 'right' }}>
                  Creates {form.clientMode === 'new' ? 'the client, ' : ''}
                  {form.addContact ? 'the contact, ' : ''}
                  {form.siteId === 'new' ? 'the site, ' : ''}the install job, {form.addPorting ? 'the porting ticket, ' : ''}and the
                  deal, all at once.
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
