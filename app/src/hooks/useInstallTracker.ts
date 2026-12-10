import { useQuery, useQueryClient } from '@tanstack/react-query';
import { sb } from '../lib/supabase';
import { fetchAll } from '../lib/fetchAll';
import { logAudit } from '../lib/audit';
import { localYmd } from '../lib/format';
import { useNavigate } from 'react-router-dom';
import { clientName } from '../lib/clientName';
import {
  INSTALL_STEPS,
  isManualStep,
  tickCompletes,
  type ManualStep,
  type StepKey,
  type StepView,
} from '../lib/installSteps';
import type { InstallTrackerRow } from '../lib/db.types';
import { useAuth } from '../state/AuthProvider';
import { useToast } from '../state/ToastProvider';

/** Every open install, oldest approval first. Refreshes on jobs, porting, clients and install_steps changes. */
export function useInstallTracker() {
  return useQuery({
    queryKey: ['installTracker', 'open'],
    queryFn: () =>
      fetchAll<InstallTrackerRow>(() =>
        sb
          .from('install_tracker')
          .select('*')
          .in('status', ['Pending', 'Incomplete'])
          .order('approved_on', { ascending: true })
          .order('id') as never,
      ),
  });
}

/** Installs completed in the last 90 days, for the average days to install. */
export function useRecentlyInstalled() {
  return useQuery({
    queryKey: ['installTracker', 'done'],
    queryFn: async () => {
      const since = new Date();
      since.setDate(since.getDate() - 90);
      const { data, error } = await sb
        .from('install_tracker')
        .select('id,approved_on,completed_date')
        .eq('status', 'Complete')
        .gte('completed_date', localYmd(since));
      if (error) throw error;
      return (data ?? []) as Pick<InstallTrackerRow, 'id' | 'approved_on' | 'completed_date'>[];
    },
  });
}

/** One install's progress, for its ticket pane. */
export function useInstallProgress(jobId: string | null) {
  return useQuery({
    queryKey: ['installTracker', 'job', jobId],
    enabled: !!jobId,
    queryFn: async () => {
      const { data, error } = await sb.from('install_tracker').select('*').eq('id', jobId!).maybeSingle();
      if (error) throw error;
      return (data ?? null) as InstallTrackerRow | null;
    },
  });
}

/** A porting ticket linked to an install that has its Assist link. */
export type PortLink = {
  id: string;
  url: string;
  /** "REQ0057872", read from the link; null if the link has none */
  req: string | null;
  status: string | null;
  phones: string | null;
  created_at: string;
};

/** The REQ number inside an Assist link, if there is one. */
export const reqNumber = (url: string) => url.match(/REQ\d+/i)?.[0].toUpperCase() ?? null;

/**
 * Every install's linked porting tickets that have an Assist link (cancelled ones left out),
 * by install id, newest ticket first. One small query serves the tracker and the pane.
 */
export function useInstallPortLinks() {
  return useQuery({
    queryKey: ['installTracker', 'portLinks'],
    queryFn: async () => {
      const { data, error } = await sb
        .from('porting_installs')
        .select('job_id,porting:porting_id!inner(id,ticket_url,status,phone_numbers,created_at)')
        .not('porting.ticket_url' as never, 'is', null)
        .neq('porting.status' as never, 'Cancelled' as never);
      if (error) throw error;
      type Row = {
        job_id: string;
        porting: { id: string; ticket_url: string | null; status: string | null; phone_numbers: string | null; created_at: string };
      };
      const byJob = new Map<string, PortLink[]>();
      for (const r of (data ?? []) as unknown as Row[]) {
        const url = r.porting.ticket_url?.trim();
        if (!url) continue;
        const list = byJob.get(r.job_id) ?? [];
        const req = reqNumber(url);
        const phones = r.porting.phone_numbers?.trim() || null;
        list.push({
          id: r.porting.id,
          url,
          req,
          status: r.porting.status,
          // Left out when someone typed the REQ number in as the phone numbers
          phones: phones && phones.toUpperCase() !== req ? phones : null,
          created_at: r.porting.created_at,
        });
        byJob.set(r.job_id, list);
      }
      for (const list of byJob.values()) list.sort((a, b) => b.created_at.localeCompare(a.created_at));      return byJob;
    },
  });
}

/**
 * Ticks and unticks the manual steps, and handles the Porting dot (admin and ops; RLS
 * enforces it).
 */
export function useInstallStepActions() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['installTracker'] });
    void queryClient.invalidateQueries({ queryKey: ['jobs'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const toggle = async (jobId: string, step: ManualStep, steps: StepView[]) => {
    const def = INSTALL_STEPS.find((s) => s.k === step)!;
    const done = steps.find((s) => s.k === step)?.state === 'done';
    try {
      if (done) {
        if (!confirm(`Untick "${def.label}"?`)) return;
        const { data, error } = await sb
          .from('install_steps')
          .delete()
          .eq('job_id', jobId)
          .eq('step', step)
          .select('job_id');
        if (error) throw error;
        if (!data?.length) throw new Error('Nothing was unticked: you may not have permission.');
        await logAudit('deleted', 'install_steps', jobId, { step }, {});
        toast(`${def.label} unticked`);
      } else {
        const completes = tickCompletes(steps, step);
        if (completes && !confirm(`Ticking "${def.label}" finishes every step, so the install will be marked Complete. Go ahead?`))
          return;
        const { error } = await sb.from('install_steps').insert({ job_id: jobId, step });
        if (error) throw error;
        await logAudit('created', 'install_steps', jobId, {}, { step });
        toast(completes ? 'All steps done: install marked Complete' : `${def.label} ticked`);
      }
    } catch (e) {
      toast(`Save failed: ${(e as Error).message}`, 'error');
    } finally {
      refresh();
    }
  };

  /**
   * The Porting dot, on the tickets linked to the install. Not done: no port needed, so
   * cancel the open ones (with none linked, log a cancelled one as the record). All
   * cancelled: needed after all, so reopen them.
   */
  const porting = async (row: InstallTrackerRow, steps: StepView[]) => {
    const s = steps.find((x) => x.k === 'porting');
    if (!s || s.state === 'done') return;
    const reopen = s.state === 'skip';
    try {
      // The install's linked tickets, and which of them other installs share
      const { data: links, error } = await sb
        .from('porting_installs')
        .select('porting:porting_id!inner(id,status,porting_installs(job_id))')
        .eq('job_id', row.id);
      if (error) throw error;
      type Linked = { porting: { id: string; status: string | null; porting_installs: { job_id: string }[] } };
      const tickets = ((links ?? []) as unknown as Linked[])
        .map((l) => l.porting)
        .filter((t) => (reopen ? t.status === 'Cancelled' : t.status !== 'Cancelled' && t.status !== 'Complete'));
      const n = !tickets.length
        ? null
        : tickets.length === 1
          ? 'its porting ticket'
          : `its ${tickets.length} porting tickets`;
      if (reopen && !n) {
        toast('No cancelled porting ticket found: log one from the Porting page', 'warn');
        return;
      }
      const shared = tickets.some((t) => t.porting_installs.some((l) => l.job_id !== row.id));
      const completes = !reopen && tickPorting(steps);
      const ask = reopen
        ? `Porting needed after all for ${clientName(row)}? This reopens ${n} as Pending.`
        : `No port needed for ${clientName(row)}? ` +
          (n ? `This cancels ${n}.` : 'This logs a cancelled porting ticket as the record.') +
          (completes ? ' Every other step is done, so the install will be marked Complete.' : '');
      const sharedNote = shared
        ? `\n\nThe porting ticket is shared with another install of this client (another site), which will show this too.`
        : '';
      if (!confirm(ask + sharedNote)) return;
      if (!reopen && !n) {
        const payload = {
          phone_numbers: 'N/A',
          losing_carrier: '',
          status: 'Cancelled',
          notes: 'No port needed: marked from the Install Tracker',
        };
        const { data: made, error: e } = await sb
          .from('porting')
          .insert({ ...payload, client_id: row.client_id, created_by: user?.id })
          .select('id')
          .single();
        if (e) throw e;
        await logAudit('created', 'porting', made.id, {}, { ...payload, client_id: row.client_id });
        const { error: le } = await sb.from('porting_installs').insert({ porting_id: made.id, job_id: row.id });
        if (le) throw le;
        await logAudit('created', 'porting_installs', made.id, {}, { job_id: row.id });
      } else {
        const to = reopen ? 'Pending' : 'Cancelled';
        for (const t of tickets) {
          const { error: e } = await sb.from('porting').update({ status: to }).eq('id', t.id);
          if (e) throw e;
          await logAudit('updated', 'porting', t.id, { status: t.status }, { status: to });
        }
      }
      void queryClient.invalidateQueries({ queryKey: ['porting'] });
      toast(
        reopen
          ? 'Porting reopened'
          : completes
            ? 'No port needed: install marked Complete'
            : 'Porting marked not needed',
      );
    } catch (e) {
      toast(`Save failed: ${(e as Error).message}`, 'error');
    } finally {
      refresh();
    }
  };

  /** A dot was clicked: Porting has its own handling, the manual steps tick and untick. */
  const click = (row: InstallTrackerRow, k: StepKey, steps: StepView[]) => {
    if (k === 'porting') void porting(row, steps);
    else if (isManualStep(k)) void toggle(row.id, k, steps);
  };

  /** Opens a new porting ticket for the install, already linked to it. */
  const logTicket = (row: InstallTrackerRow) => navigate(`/porting?new=${row.client_id}&job=${row.id}`);

  return { click, logTicket };
}

/** Porting going "not needed" counts like a tick for finishing the install. */
const tickPorting = (steps: StepView[]) => tickCompletes(steps, 'porting');
