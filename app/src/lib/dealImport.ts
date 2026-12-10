import type { ClientListRow } from '../hooks/useClients';
import type { DealBrand, DealType, HardwareMode, Profile } from './db.types';
import { isActiveStaff } from './roles';

/**
 * What the QA booking task reads from a deal's paperwork and posts to deal_imports.extracted.
 * Every field is optional: handwriting and blank boxes happen, and the reviewer fills gaps.
 * Money is ex GST. Dates are YYYY-MM-DD. Never holds bank or card details.
 */
export type ExtractedDeal = {
  brand?: DealBrand;
  deal_type?: DealType;
  signed_date?: string;
  term_months?: number;
  /** The rep's name as written on the rate card, e.g. "Mark Smith". */
  sales_rep?: string;
  client?: { company?: string; trading_name?: string; abn?: string; phone?: string; email?: string };
  contact?: { name?: string; position?: string; phone?: string; mobile?: string; email?: string };
  site?: { name?: string; address?: string };
  hardware?: {
    mode?: HardwareMode;
    finance_company?: string;
    monthly_rental?: number;
    outright_price?: number;
    items?: string[];
  };
  voice?: { kind?: 'webex' | 'nec'; qty?: number; hunt_lines?: number; total?: number; discount?: number };
  calls?: { plan?: 'unlimited' | 'allowance'; allowance?: number };
  internet?: { plan?: string; total?: number };
  porting?: { numbers?: string[]; losing_carrier?: string; carrier_account?: string };
  /** For the install job's description: counted equipment rather than the spoken list. */
  equipment?: { model?: string; handsets?: number; cordless?: number; other?: string[] };
  pro_messages?: boolean;
  trunk_number?: string;
  apps?: string;
  /** FTTP, FTTC, FTTN, HFC… */
  nbn_type?: string;
  preferred_time?: string;
  /** File names the task wrote into the deal folder. */
  docs?: { booking?: string; notes?: string };
  notes?: string;
};

/** Something the task wants a person to look at, e.g. a surname spelt two ways. */
export type DealCheck = { label: string; detail: string };

export const asExtracted = (v: unknown): ExtractedDeal =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as ExtractedDeal) : {};

export const asChecks = (v: unknown): DealCheck[] =>
  Array.isArray(v)
    ? v
        .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
        .map((c) => ({ label: String(c.label ?? ''), detail: String(c.detail ?? '') }))
    : [];

export const BRAND_LABEL: Record<DealBrand, string> = { easytel: 'Easytel', budget: 'Budget' };
export const DEAL_TYPE_LABEL: Record<DealType, string> = { new: 'New', renewal: 'Renewal', airtime: 'Airtime' };
export const HARDWARE_LABEL: Record<HardwareMode, string> = { finance: 'Finance', outright: 'Outright', none: 'None' };

/** Every input is a string while editing; the payload turns them back into numbers and nulls. */
export type ReviewForm = {
  clientMode: 'new' | 'existing';
  clientId: string;
  series: DealBrand;
  company: string;
  trading_name: string;
  abn: string;
  phone: string;
  email: string;
  sales_rep: string;

  addContact: boolean;
  ct_name: string;
  ct_note: string;
  ct_phone: string;
  ct_mobile: string;
  ct_email: string;

  /** An existing site's id, or 'new' for the address below, or '' for none. */
  siteId: string;
  site_name: string;
  site_address: string;

  approval_date: string;
  due_date: string;
  assigned_to: string;
  svc_webex: boolean;
  svc_nec: boolean;
  svc_internet: boolean;
  job_description: string;

  addPorting: boolean;
  losing_carrier: string;
  port_notes: string;

  brand: DealBrand;
  deal_type: DealType;
  signed_date: string;
  term_months: string;
  hardware_mode: HardwareMode;
  finance_company: string;
  monthly_rental: string;
  outright_price: string;
  hardware: string;
  voice_kind: '' | 'webex' | 'nec';
  voice_qty: string;
  hunt_lines: string;
  voice_total: string;
  discount: string;
  calls: '' | 'unlimited' | 'allowance';
  call_allowance: string;
  nbn_plan: string;
  internet_total: string;
  deal_notes: string;
};

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
export const abnDigits = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '');

/** The rep the paperwork names, by first name, among active sales reps ("Mark Smith" → Mark). */
export function matchRep(written: string | undefined, profiles: Profile[]): string {
  const first = (written ?? '').trim().split(/\s+/)[0]?.toLowerCase();
  if (!first) return '';
  const reps = profiles.filter((p) => p.is_sales_rep && isActiveStaff(p));
  const hit = reps.filter((p) => (p.full_name ?? '').trim().split(/\s+/)[0]?.toLowerCase() === first);
  return hit.length === 1 ? hit[0].id : '';
}

/** "Numbers porting:" then one per line, as staff write it, then the losing carrier's account. */
export function portingNotes(x: ExtractedDeal): string {
  const nums = (x.porting?.numbers ?? []).map((n) => n.trim()).filter(Boolean);
  const lines: string[] = [];
  if (nums.length) lines.push(nums.length > 1 ? 'Numbers porting:' : 'Number porting:', ...nums);
  if (x.porting?.carrier_account)
    lines.push(`${x.porting.losing_carrier || 'Carrier'} account: ${x.porting.carrier_account}`);
  return lines.join('\n');
}

export const BRAND_NAME: Record<DealBrand, string> = { easytel: 'Easytel Australia', budget: 'Budget Communications' };

/** A plain phone number with its spaces taken out; anything else (a range "0290585430 – 9") as written. */
const compactNumber = (n: string) => (/^[\d\s()+]+$/.test(n) ? n.replace(/[\s()]/g, '') : n.trim());

/**
 * The install job's description, in the layout the team uses. Blanks the technician or
 * ops fill in later stay as underscores; what the paperwork does not say is N/A.
 */
export function jobDescription(x: ExtractedDeal, existingClient: boolean): string {
  const brand = BRAND_NAME[x.brand === 'budget' ? 'budget' : 'easytel'];
  const firstName = (x.contact?.name ?? '').trim().split(/\s+/)[0] || '______';
  const phones = [x.contact?.phone || x.client?.phone, x.contact?.mobile]
    .filter((p): p is string => !!p && !!p.trim())
    .map(compactNumber)
    .filter((p, i, all) => all.indexOf(p) === i);
  const eq = x.equipment ?? {};
  const na = (v: string | number | undefined | null) => (v === undefined || v === null || v === '' ? 'N/A' : String(v));
  const numbers = (x.porting?.numbers ?? []).map(compactNumber).filter(Boolean);
  const hasInternet = !!x.internet?.plan || !!x.internet?.total;

  const lines = [
    `This is ${existingClient ? 'an existing' : 'a new'} ${brand} installation`,
    `Best Site Contact: ${firstName}`,
    `Phone Number: ${phones.join(' or ') || '______'}`,
    `Customer preferred time: ${na(x.preferred_time)}`,
    '',
    'Job Description: ',
    `System brand & model: ${na(eq.model)}`,
    `No. of handsets: ${na(eq.handsets)}`,
    `No. of cordless phones: ${na(eq.cordless)}`,
    `Other equipment 1: ${na(eq.other?.[0])}`,
    `Other equipment 2: ${na(eq.other?.[1])}`,
    `Pro Messages included: ${x.pro_messages ? 'Yes' : 'No'} `,
  ];
  if (x.voice?.kind) {
    lines.push(
      '',
      `${x.voice.kind === 'nec' ? 'TIAB' : 'Cisco'} Trunk Details: `,
      `${x.voice.qty ?? '______'} ${x.voice.kind === 'nec' ? 'Lines' : 'Licenses'}`,
      `Trunk number: ${x.trunk_number ? compactNumber(x.trunk_number) : '______'}`,
      `Apps Included: ${na(x.apps)} `,
    );
  }
  lines.push('', 'Porting Numbers: ', ...(numbers.length ? numbers : ['N/A']), '', 'NBN Installation: ');
  if (hasInternet)
    lines.push(
      'NBN to be installed on ______',
      'Service Transfer to be done on ______',
      `NBN Speed: ${x.internet?.plan || '_______'}`,
      'WAN IP: ______',
      `NBN Type: ${x.nbn_type || '______'}`,
      'NTD UNI-D Port: ___',
    );
  else lines.push('N/A');
  lines.push(
    '',
    `Losing carrier: ${na(x.porting?.losing_carrier)} `,
    `Account Number: ${x.porting?.carrier_account || (x.porting?.losing_carrier ? '______' : 'N/A')}`,
  );
  return lines.join('\n');
}

export function formFromExtracted(x: ExtractedDeal, profiles: Profile[]): ReviewForm {
  const brand: DealBrand = x.brand === 'budget' ? 'budget' : 'easytel';
  const hw = x.hardware ?? {};
  return {
    clientMode: 'new',
    clientId: '',
    series: brand,
    company: str(x.client?.company),
    trading_name: str(x.client?.trading_name),
    abn: abnDigits(x.client?.abn),
    phone: str(x.client?.phone),
    email: str(x.client?.email),
    sales_rep: matchRep(x.sales_rep, profiles),

    addContact: !!x.contact?.name,
    ct_name: str(x.contact?.name),
    ct_note: str(x.contact?.position),
    ct_phone: str(x.contact?.phone),
    ct_mobile: str(x.contact?.mobile),
    ct_email: str(x.contact?.email),

    siteId: x.site?.address ? 'new' : '',
    site_name: str(x.site?.name) || 'Main Site',
    site_address: str(x.site?.address),

    // The sales dashboard counts installs by approval date. The review page replaces this
    // with the day the paperwork reached QA triage; the signed date is only the fallback.
    approval_date: str(x.signed_date),
    due_date: '',
    assigned_to: '',
    svc_webex: x.voice?.kind === 'webex',
    svc_nec: x.voice?.kind === 'nec',
    svc_internet: !!x.internet?.plan || !!x.internet?.total,
    job_description: jobDescription(x, false),

    // Every new install gets a porting ticket, as the New Installs form does
    addPorting: x.deal_type !== 'renewal' || !!x.porting?.numbers?.length,
    losing_carrier: str(x.porting?.losing_carrier),
    port_notes: portingNotes(x),

    brand,
    deal_type: x.deal_type ?? 'new',
    signed_date: str(x.signed_date),
    term_months: str(x.term_months),
    hardware_mode: hw.mode ?? 'none',
    finance_company: str(hw.finance_company),
    monthly_rental: str(hw.monthly_rental),
    outright_price: str(hw.outright_price),
    hardware: (hw.items ?? []).join('\n'),
    voice_kind: x.voice?.kind ?? '',
    voice_qty: str(x.voice?.qty),
    hunt_lines: str(x.voice?.hunt_lines),
    voice_total: str(x.voice?.total),
    discount: str(x.voice?.discount),
    calls: x.calls?.plan ?? '',
    call_allowance: str(x.calls?.allowance),
    nbn_plan: str(x.internet?.plan),
    internet_total: str(x.internet?.total),
    deal_notes: str(x.notes),
  };
}

// ---- Matching the paperwork to clients already in the CRM ----------------------------------

/** 0X XXXX XXXX digits, so +61 2 …, (02) … and 61… all compare equal. */
export function phoneKey(v: string | null | undefined): string {
  let d = (v ?? '').replace(/\D/g, '');
  if (d.startsWith('61') && d.length === 11) d = `0${d.slice(2)}`;
  return d.length >= 8 ? d : '';
}

/** "Acme Plumbing Pty. Ltd." → "acme plumbing" */
export function nameKey(v: string | null | undefined): string {
  return (v ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\b(pty|ltd|limited|proprietary|the|trust|trustee|for|atf|as|co|company)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Mail providers whose domain says nothing about who the client is. */
const PUBLIC_MAIL = /^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|bigpond|optusnet|tpg|iinet|internode|westnet|dodo|aapt|people\.net|ozemail)\./;
const mailDomain = (v: string | null | undefined) => {
  const d = (v ?? '').trim().toLowerCase().split('@')[1] ?? '';
  return d && !PUBLIC_MAIL.test(d) ? d : '';
};

export type ClientMatch = { client: ClientListRow; score: number; reasons: string[] };

/**
 * Clients the paperwork may belong to, best first. ABN is near-certain; a matching name,
 * phone number or email is likely; the same company email domain is a hint.
 */
export function findMatches(x: ExtractedDeal, clients: ClientListRow[]): ClientMatch[] {
  const abn = abnDigits(x.client?.abn);
  const names = [x.client?.company, x.client?.trading_name].map(nameKey).filter((n) => n.length >= 3);
  const phones = new Set(
    [x.client?.phone, x.contact?.phone, x.contact?.mobile, ...(x.porting?.numbers ?? [])].map(phoneKey).filter(Boolean),
  );
  const emails = new Set([x.client?.email, x.contact?.email].map((e) => (e ?? '').trim().toLowerCase()).filter(Boolean));
  const domains = new Set([x.client?.email, x.contact?.email].map(mailDomain).filter(Boolean));

  const out: ClientMatch[] = [];
  for (const c of clients) {
    const reasons: string[] = [];
    let score = 0;
    if (abn.length === 11 && abnDigits(c.abn) === abn) {
      score += 10;
      reasons.push('Same ABN');
    }
    const cNames = [c.company, c.trading_name].map(nameKey).filter((n) => n.length >= 3);
    if (names.some((n) => cNames.includes(n))) {
      score += 6;
      reasons.push('Same name');
    } else if (names.some((n) => n.length >= 5 && cNames.some((cn) => cn.length >= 5 && (cn.includes(n) || n.includes(cn))))) {
      score += 3;
      reasons.push('Similar name');
    }
    const cContacts = c.client_contacts ?? [];
    const cPhones = [c.phone, ...cContacts.flatMap((ct) => [ct.phone, ct.mobile])].map(phoneKey).filter(Boolean);
    if (cPhones.some((p) => phones.has(p))) {
      score += 5;
      reasons.push('Same phone number');
    }
    const cEmails = [c.email, ...cContacts.map((ct) => ct.email)].map((e) => (e ?? '').trim().toLowerCase()).filter(Boolean);
    if (cEmails.some((e) => emails.has(e))) {
      score += 5;
      reasons.push('Same email');
    } else if (cEmails.some((e) => domains.has(mailDomain(e)))) {
      score += 2;
      reasons.push('Same email domain');
    }
    if (score >= 3) out.push({ client: c, score, reasons });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 5);
}

// ---- Building import_deal()'s payload --------------------------------------------------------

/** "$1,234.50" → 1234.5; blank → null; anything else → NaN (caught by validate). */
export function money(v: string): number | null {
  const t = v.replace(/[$,\s]/g, '');
  return t ? Number(t) : null;
}
const int = (v: string): number | null => (v.trim() ? Number(v.trim()) : null);

/** What stops a save, in the order the form shows it. Empty when it can be saved. */
export function validate(f: ReviewForm): string[] {
  const errs: string[] = [];
  if (f.clientMode === 'existing' && !f.clientId) errs.push('Choose the existing client, or switch to New client');
  if (f.clientMode === 'new' && !f.company.trim()) errs.push('Entity name is required');
  const abn = abnDigits(f.abn);
  if (abn && abn.length !== 11) errs.push('An ABN has 11 digits');
  if (f.siteId === 'new' && !f.site_address.trim()) errs.push('Enter the site address, or pick No site');
  if (!f.signed_date) errs.push('Signed date is required');
  const term = int(f.term_months);
  if (term !== null && !(Number.isInteger(term) && term >= 1 && term <= 120)) errs.push('Term is 1 to 120 months');
  const nums: [string, string][] = [
    ['Monthly rental', f.monthly_rental],
    ['Outright price', f.outright_price],
    ['Voice total', f.voice_total],
    ['Discount', f.discount],
    ['Call allowance', f.call_allowance],
    ['Internet total', f.internet_total],
  ];
  for (const [label, v] of nums) {
    const n = money(v);
    if (n !== null && !(Number.isFinite(n) && n >= 0)) errs.push(`${label} must be a dollar amount`);
  }
  for (const [label, v] of [
    ['Licences', f.voice_qty],
    ['Hunt lines', f.hunt_lines],
  ] as const) {
    const n = int(v);
    if (n !== null && !(Number.isInteger(n) && n >= 0)) errs.push(`${label} must be a whole number`);
  }
  return errs;
}

export function buildPayload(f: ReviewForm): Record<string, unknown> {
  const client =
    f.clientMode === 'existing'
      ? { id: f.clientId, abn: abnDigits(f.abn) || null }
      : {
          company: f.company.trim(),
          trading_name: f.trading_name.trim(),
          abn: abnDigits(f.abn) || null,
          phone: f.phone.trim(),
          email: f.email.trim(),
          sales_rep: f.sales_rep || null,
          series: f.series,
        };
  return {
    client,
    contact: f.addContact
      ? { name: f.ct_name, note: f.ct_note, phone: f.ct_phone, mobile: f.ct_mobile, email: f.ct_email }
      : null,
    site:
      f.siteId === 'new'
        ? { name: f.site_name, address: f.site_address }
        : f.siteId
          ? { id: f.siteId }
          : null,
    job: {
      approval_date: f.approval_date || null,
      due_date: f.due_date || null,
      assigned_to: f.assigned_to || null,
      svc_webex: f.svc_webex,
      svc_nec: f.svc_nec,
      svc_internet: f.svc_internet,
      description: f.job_description,
    },
    porting: f.addPorting ? { losing_carrier: f.losing_carrier, notes: f.port_notes } : null,
    deal: {
      brand: f.brand,
      deal_type: f.deal_type,
      signed_date: f.signed_date || null,
      term_months: int(f.term_months),
      sales_rep: f.sales_rep || null,
      hardware_mode: f.hardware_mode,
      finance_company: f.hardware_mode === 'finance' ? f.finance_company : null,
      monthly_rental: f.hardware_mode === 'finance' ? money(f.monthly_rental) : null,
      outright_price: f.hardware_mode === 'outright' ? money(f.outright_price) : null,
      hardware: f.hardware_mode === 'none' ? null : f.hardware,
      voice_kind: f.voice_kind || null,
      voice_qty: f.voice_kind ? int(f.voice_qty) : null,
      hunt_lines: f.voice_kind === 'nec' ? int(f.hunt_lines) : null,
      voice_total: f.voice_kind ? money(f.voice_total) : null,
      discount: f.voice_kind ? money(f.discount) : null,
      calls: f.calls || null,
      call_allowance: f.calls === 'allowance' ? money(f.call_allowance) : null,
      nbn_plan: f.nbn_plan,
      internet_total: money(f.internet_total),
      notes: f.deal_notes,
    },
  };
}

/** A deal's monthly services, ex GST: voice less its discount, plus internet. */
export function servicesTotal(d: {
  voice_total: number | null;
  discount: number | null;
  internet_total: number | null;
}): number | null {
  if (d.voice_total === null && d.internet_total === null) return null;
  return Math.max(0, (d.voice_total ?? 0) - (d.discount ?? 0)) + (d.internet_total ?? 0);
}

export const fmtMoney = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `$${n.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
