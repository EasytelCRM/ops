import { useQuery } from '@tanstack/react-query';
import { sb } from '../lib/supabase';
import type { ClientContact, Deal, DealImport, QaInboxStatus, Site } from '../lib/db.types';

/**
 * QA booking imports: everything the task has posted, newest first. Admin and ops only
 * (RLS returns nothing to anyone else). A handful a week, so no paging.
 */
export function useDealImports(enabled = true) {
  return useQuery({
    queryKey: ['dealImports', 'list'],
    enabled,
    queryFn: async () => {
      const { data, error } = await sb.from('deal_imports').select('*').order('received_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as DealImport[];
    },
  });
}

/** When the QA booking task last scanned !NewDeals (null before its first scan). Admin and ops. */
export function useQaInboxStatus() {
  return useQuery({
    queryKey: ['qaInboxStatus'],
    queryFn: async () => {
      const { data, error } = await sb.from('qa_inbox_status').select('*').maybeSingle();
      if (error) throw error;
      return (data as QaInboxStatus | null)?.last_checked_at ?? null;
    },
  });
}

/** How many are waiting, for the sidebar. */
export function usePendingImportCount(enabled: boolean) {
  return useQuery({
    queryKey: ['dealImports', 'pending'],
    enabled,
    queryFn: async () => {
      const { count, error } = await sb
        .from('deal_imports')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending');
      if (error) throw error;
      return count ?? 0;
    },
  });
}

/** An existing client's sites and contacts, for choosing where a renewal's install goes. */
export function useClientSitesContacts(clientId: string) {
  return useQuery({
    // Under 'client', so a site or contact saved elsewhere refreshes it
    queryKey: ['client', clientId, 'sitesContacts'],
    enabled: !!clientId,
    queryFn: async () => {
      const [sites, contacts] = await Promise.all([
        sb.from('sites').select('*').eq('client_id', clientId).order('is_primary', { ascending: false }).order('created_at'),
        sb.from('client_contacts').select('*').eq('client_id', clientId).order('sort'),
      ]);
      if (sites.error) throw sites.error;
      if (contacts.error) throw contacts.error;
      return { sites: (sites.data ?? []) as Site[], contacts: (contacts.data ?? []) as ClientContact[] };
    },
  });
}

/** A client's signed deals, newest first. Admin and ops. */
export function useClientDeals(clientId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['deals', clientId],
    enabled: enabled && !!clientId,
    queryFn: async () => {
      const { data, error } = await sb
        .from('deals')
        .select('*')
        .eq('client_id', clientId!)
        .order('signed_date', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as Deal[];
    },
  });
}
