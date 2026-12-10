/**
 * Hand-written from the columns index.html actually reads and writes.
 *
 * The Supabase MCP connection in use has no schema read permission, so these are not
 * generated. Once credentials allow it, replace this file with:
 *   npx supabase gen types typescript --project-id leppwkkzuscdobqehhts > src/lib/db.types.ts
 *
 * Tables are added as each page is ported, so this grows phase by phase rather than
 * guessing at columns no code touches yet. Every row type must stay a type alias, not an
 * interface: Supabase's generics require Record<string, unknown>, and only object-literal
 * types get an implicit index signature.
 */

/** `wallboard` is a TV login: it sees the call stats wallboard and nothing else. */
export type Role = 'admin' | 'ops' | 'technician' | 'wallboard';

export type JobStatus = 'Pending' | 'Incomplete' | 'Complete' | 'Cancelled';
export type JobType = 'New Install' | 'Service';
export type PortingStatus = 'Pending' | 'In Progress' | 'Complete' | 'Cancelled';
export type ComplaintStatus = 'Pending' | 'Closed';

/** The three service ticks, carried by both clients (legacy) and install jobs. */
export type ServiceFlags = {
  svc_internet?: boolean | null;
  svc_webex?: boolean | null;
  svc_nec?: boolean | null;
};

/** What ClientSvcBadges needs off a client's installs. */
export type JobServices = ServiceFlags & {
  type?: string | null;
  status?: string | null;
};

export type Profile = {
  id: string;
  full_name: string | null;
  email: string | null;
  role: Role | null;
  created_at: string | null;
  /** Added later than the rest of the table: older rows may not carry the key at all. */
  active?: boolean | null;
  deactivated_at?: string | null;
  /** Shows in the client's Sales rep list. Changed only through set_sales_rep(). */
  is_sales_rep?: boolean | null;
};

export type Client = ServiceFlags & {
  id: string;
  company: string;
  /** Name the business trades under, when it differs from the entity name. */
  trading_name: string | null;
  account_number: string | null;
  phone: string | null;
  email: string | null;
  /** Outright sale, no recurring billing â€” and so no account number. */
  hardware_only: boolean | null;
  cancelled_date: string | null;
  cred_router: string | null;
  cred_phone_system: string | null;
  cred_other: string | null;
  /** The sales rep (a profile with is_sales_rep) who signed the deal. */
  sales_rep?: string | null;
  /** 11 digits, no spaces. Not unique: one entity can hold several accounts. */
  abn?: string | null;
  created_at: string | null;
  created_by?: string | null;
};

export type Site = {
  id: string;
  client_id: string;
  name: string;
  address: string | null;
  /** One per client at most (sites_one_primary index); some clients have none. */
  is_primary: boolean;
  created_at: string | null;
};

export type ClientContact = {
  id: string;
  client_id: string;
  name: string | null;
  note: string | null;
  phone: string | null;
  mobile: string | null;
  email: string | null;
  is_primary: boolean | null;
  sort: number | null;
};

export type ClientNote = {
  id: string;
  client_id: string;
  title: string | null;
  text: string | null;
  created_at: string;
  created_by: string | null;
  updated_at: string | null;
  updated_by: string | null;
};

export type Job = ServiceFlags & {
  id: string;
  client_id: string;
  site_id: string | null;
  type: string | null;
  title: string | null;
  description: string | null;
  /** The old free-text notes box, superseded by job_notes but still shown as "Earlier notes". */
  job_notes: string | null;
  status: string | null;
  /** Everyone the ticket is on, in the order they were added. (assigned_to, the old single
   * assignee, is kept in step by a trigger for one release and is not read here.) */
  assignees: string[];
  cost: number | null;
  due_date: string | null;
  completed_date: string | null;
  /** Installs only: when the deal was approved. Drives the sales dashboard. */
  approval_date: string | null;
  /** Installs carried over from the old client services: never a deal. */
  legacy: boolean | null;
  ticket_url: string | null;
  created_at: string | null;
  created_by?: string | null;
};

/** One entry in a job's append-only note log. */
export type JobNote = {
  id: string;
  job_id: string;
  text: string | null;
  created_at: string;
  created_by: string | null;
  updated_at: string | null;
  updated_by: string | null;
};

export type Porting = {
  id: string;
  client_id: string;
  /** The Assist Portal ticket number; 'TBC' until it is known. */
  phone_numbers: string | null;
  losing_carrier: string | null;
  port_date: string | null;
  port_time: string | null;
  status: string | null;
  notes: string | null;
  ticket_url: string | null;
  created_at: string | null;
  created_by?: string | null;
};

/**
 * Which installs a porting ticket belongs to: optional, and several for a multi-site
 * install sharing one port. Drives the Install Tracker's Porting step.
 */
export type PortingInstall = {
  porting_id: string;
  job_id: string;
  created_at: string;
  created_by: string | null;
};

export type Complaint = {
  id: string;
  client_id: string;
  complainant: string | null;
  tio_ref: string | null;
  open_date: string | null;
  closed_date: string | null;
  status: string | null;
  /** Everyone the ticket is on, in the order they were added. (assigned_to, the old single
   * assignee, is kept in step by a trigger for one release and is not read here.) */
  assignees: string[];
  description: string | null;
  created_at: string | null;
  created_by?: string | null;
};

/** One entry in a complaint's append-only note log. */
export type ComplaintNote = {
  id: string;
  complaint_id: string;
  text: string | null;
  created_at: string;
  created_by: string | null;
  updated_at: string | null;
  updated_by: string | null;
};

export type AuditLog = {
  id: string;
  user_id: string | null;
  user_email: string | null;
  action: string;
  table_name: string;
  record_id: string | null;
  old_data: unknown;
  new_data: unknown;
  created_at: string;
};

/**
 * A Webex Calling user, and the CRM user they are (if any). Admin-only.
 * `pop` switches their screen pops on; `sales` puts them on the call stats wallboard.
 */
export type WebexUser = {
  webex_person_id: string;
  profile_id: string | null;
  pop: boolean;
  sales: boolean;
  /** Their Webex display name. */
  label: string | null;
  created_at: string;
};

/** One person's side of one external call, for the call stats. Admins and the wallboard read it. */
export type CallLeg = {
  webex_call_id: string;
  webex_session_id: string | null;
  webex_person_id: string;
  direction: 'in' | 'out';
  park_pickup: boolean;
  remote_number: string | null;
  started_at: string;
  answered_at: string | null;
  ended_at: string | null;
  /** The Webex call queue that rang this person (e.g. Easytel After Hours); null for direct calls. */
  queue_name: string | null;
  /** That queue's number, 0XXXXXXXXX. Queue stats match on this. */
  queue_number: string | null;
};

export type QueueCallOutcome = 'answered' | 'missed' | 'ringing';

/** One call a queue offered, from queue_calls(). Times in seconds. Admin-only. */
export type QueueCall = {
  session_id: string;
  started_at: string;
  /** 0XXXXXXXXX; null when withheld. */
  caller_number: string | null;
  /** Clients whose numbers match the caller (cancelled ones included). */
  clients: { id: string; company: string; trading_name: string | null }[];
  outcome: QueueCallOutcome;
  answered_by: string | null;
  answered_at: string | null;
  ended_at: string | null;
  /** Until answered, or until the caller gave up; null if Webex never said. */
  wait_s: number | null;
  /** Answer to hang-up; null if not answered. */
  talk_s: number | null;
  /** How many people it rang. */
  rang: number;
};

export type CallStatus = 'on_call' | 'ringing' | 'dialling' | 'idle';

/** A sales-team member's totals for a period, from call_stats(). Talk times are seconds. */
export type CallStatsRow = {
  webex_person_id: string;
  name: string;
  out_calls: number;
  out_talk_s: number;
  in_calls: number;
  in_talk_s: number;
  park_pickups: number;
  total_talk_s: number;
  status: CallStatus;
  status_since: string | null;
};

/**
 * "You just answered a call from â€¦", written by the webex-call-event Edge Function.
 * Each user can read only their own; the app never writes them.
 */
export type ScreenPop = {
  id: string;
  profile_id: string;
  webex_call_id: string;
  /** 0XXXXXXXXX; null when the caller withheld their number. */
  number: string | null;
  caller_name: string | null;
  /** Every client the number matched (cancelled clients included); empty when unknown. */
  client_ids: string[];
  created_at: string;
};

/** One answered call leg (a parked call picked up by a colleague is a second row). Admin-only. */
export type CallLog = {
  id: string;
  webex_call_id: string;
  webex_session_id: string | null;
  webex_person_id: string | null;
  profile_id: string | null;
  number: string | null;
  caller_name: string | null;
  client_ids: string[];
  answered_at: string;
  ended_at: string | null;
  duration_s: number | null;
  /** in = answered inbound call, out = answered outbound call */
  direction: 'in' | 'out';
  /** Webex recording id, saved once found; the audio stays on Webex */
  recording_id: string | null;
  created_at: string;
};

export type DealBrand = 'easytel' | 'budget';
export type DealType = 'new' | 'renewal' | 'airtime';
export type HardwareMode = 'finance' | 'outright' | 'none';

/** One signed contract; a renewal adds a row. Admin and ops only. Money is ex GST and monthly unless named otherwise. */
export type Deal = {
  id: string;
  client_id: string;
  /** The install job the deal created, while it exists. */
  job_id: string | null;
  brand: DealBrand;
  deal_type: DealType;
  signed_date: string | null;
  term_months: number | null;
  /** Worked out by the database: signed_date + term. */
  contract_end: string | null;
  /** Two FKs point at profiles, so embeds must name deals_sales_rep_fkey or deals_created_by_fkey. */
  sales_rep: string | null;
  hardware_mode: HardwareMode;
  finance_company: string | null;
  monthly_rental: number | null;
  /** One-off. */
  outright_price: number | null;
  /** One item per line. */
  hardware: string | null;
  voice_kind: 'webex' | 'nec' | null;
  voice_qty: number | null;
  hunt_lines: number | null;
  /** Before the discount. */
  voice_total: number | null;
  discount: number | null;
  calls: 'unlimited' | 'allowance' | null;
  call_allowance: number | null;
  nbn_plan: string | null;
  internet_total: number | null;
  notes: string | null;
  created_at: string;
  created_by: string | null;
};

export type DealImportStatus = 'pending' | 'saved' | 'rejected';

/**
 * A deal the QA booking task read from a !NewDeals folder. Rows arrive only through the
 * qa-import Edge Function; staff change them only with import_deal() / reject_deal_import().
 * `extracted` is an ExtractedDeal and `checks` a DealCheck[] (lib/dealImport.ts).
 */
export type DealImport = {
  id: string;
  folder: string;
  files_signature: string;
  brand: string | null;
  client_name: string | null;
  extracted: unknown;
  checks: unknown;
  status: DealImportStatus;
  reject_reason: string | null;
  client_id: string | null;
  deal_id: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  /** When the task moved the folder to !NewDeals\Done. */
  moved_at: string | null;
  received_at: string;
  updated_at: string;
};

/** One row (id 1): when the QA booking task last scanned !NewDeals. Written by the scan only. */
export type QaInboxStatus = {
  id: number;
  last_checked_at: string;
};

/**
 * A done step of an install. Admin and ops add and remove the manual ones (qa_call,
 * provision, job_notes, billing); the database keeps booked, porting and nbn (auto).
 */
export type InstallStep = {
  job_id: string;
  step: 'qa_call' | 'booked' | 'provision' | 'porting' | 'nbn' | 'job_notes' | 'billing';
  done_at: string;
  done_by: string | null;
  auto: boolean;
};

/**
 * One saved value of a client's credential card: the current one and the 2 before it.
 * Written only by a trigger on clients. saved_at is null for values saved before
 * history was kept.
 */
export type ClientCredHistory = {
  id: string;
  client_id: string;
  field: 'router' | 'phone' | 'other';
  value: string;
  saved_at: string | null;
  saved_by: string | null;
};

/** A non-legacy install with what the Install Tracker shows (view install_tracker). */
export type InstallTrackerRow = ServiceFlags & {
  id: string;
  client_id: string;
  site_id: string | null;
  status: string | null;
  assignees: string[];
  created_at: string;
  approval_date: string | null;
  due_date: string | null;
  completed_date: string | null;
  company: string;
  trading_name: string | null;
  /** The day the paperwork reached QA triage, else the approval date (YYYY-MM-DD). */
  approved_on: string;
  /**
   * Porting tickets linked to this install: how many are not cancelled, how many of those
   * are lodged (have a ticket link, or are Complete), how many are cancelled and how many
   * are Complete. All cancelled means no port is needed.
   */
  ports_total: number;
  ports_lodged: number;
  ports_cancelled: number;
  ports_complete: number;
  /** Done steps by key. Approved is not stored. */
  steps: Partial<Record<InstallStep['step'], { at: string; by: string | null; auto: boolean }>>;
};

type Table<Row, Ins = Partial<Row>, Upd = Partial<Row>> = {
  Row: Row;
  Insert: Ins;
  Update: Upd;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<Profile, Partial<Profile> & { id: string }>;
      clients: Table<Client, Partial<Client> & { company: string }>;
      sites: Table<Site, Partial<Site> & { client_id: string; name: string }>;
      client_contacts: Table<ClientContact, Partial<ClientContact> & { client_id: string }>;
      client_notes: Table<ClientNote, Partial<ClientNote> & { client_id: string }>;
      jobs: Table<Job, Partial<Job> & { client_id: string }>;
      job_notes: Table<JobNote, Partial<JobNote> & { job_id: string }>;
      porting: Table<Porting, Partial<Porting> & { client_id: string }>;
      complaints: Table<Complaint, Partial<Complaint> & { client_id: string }>;
      complaint_notes: Table<ComplaintNote, Partial<ComplaintNote> & { complaint_id: string }>;
      audit_log: Table<AuditLog, Partial<AuditLog> & { action: string; table_name: string }>;
      webex_users: Table<WebexUser, Partial<WebexUser> & { webex_person_id: string }>;
      call_legs: Table<CallLeg>;
      screen_pops: Table<ScreenPop>;
      call_log: Table<CallLog>;
      deals: Table<Deal, Partial<Deal> & { client_id: string; brand: DealBrand; deal_type: DealType }>;
      deal_imports: Table<DealImport>;
      qa_inbox_status: Table<QaInboxStatus>;
      install_steps: Table<InstallStep, Pick<InstallStep, 'job_id' | 'step'> & Partial<InstallStep>>;
      porting_installs: Table<PortingInstall, Pick<PortingInstall, 'porting_id' | 'job_id'> & Partial<PortingInstall>>;
      client_cred_history: Table<ClientCredHistory>;
    };
    Views: {
      install_tracker: { Row: InstallTrackerRow; Relationships: [] };
    };
    Functions: {
      /** Sales team totals for calls answered in [p_from, p_to), plus live status. Admin + wallboard. */
      call_stats: {
        Args: { p_from: string; p_to: string };
        Returns: CallStatsRow[];
      };
      /** Calls a Webex queue offered in [p_from, p_to), newest first. Admins only. */
      queue_calls: {
        Args: { p_queue_number: string; p_from: string; p_to: string };
        Returns: QueueCall[];
      };
      /** A client's calls, matched on its current numbers. Admins + ops. */
      client_calls: {
        Args: { p_client: string };
        Returns: CallLog[];
      };
      /**
       * Saves a reviewed QA import in one transaction (client, contact, site, install job,
       * porting ticket, deal) under the caller's own permissions. Admin and ops.
       */
      import_deal: {
        Args: { p_import: string; p: Record<string, unknown> };
        Returns: {
          client_id: string;
          account_number: string | null;
          job_id: string;
          porting_id: string | null;
          deal_id: string;
        };
      };
      /** Admin and ops; a reason is required. */
      reject_deal_import: {
        Args: { p_import: string; p_reason: string };
        Returns: null;
      };
      next_account_number: {
        Args: { series: string };
        Returns: string;
      };
      /** Changes nothing but a profile's display name; admins only. */
      set_display_name: {
        Args: { target: string; new_name: string };
        Returns: null;
      };
      /** Ticks or unticks a profile as a sales rep; admins only, themselves included. */
      set_sales_rep: {
        Args: { target: string; make_rep: boolean };
        Returns: null;
      };
      /**
       * Activates, reactivates or deactivates an account. Deactivating also blocks
       * sign-in, signs the user out everywhere, unassigns their open work and writes
       * its own audit entry, and reports how much work it freed.
       */
      set_user_active: {
        Args: { target: string; make_active: boolean };
        Returns: { jobs_unassigned?: number; complaints_unassigned?: number } | null;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
