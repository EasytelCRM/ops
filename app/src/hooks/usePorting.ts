import { byClientName } from '../lib/clientName';
import { useQuery } from '@tanstack/react-query';
import { sb } from '../lib/supabase';
import { fetchAll } from '../lib/fetchAll';
import { PORTING_SELECT, sortPorting, type PortingRow } from '../lib/porting';
import type { ClientLite } from '../lib/jobs';

export interface PortingData {
  ports: PortingRow[];
  clients: ClientLite[];
}

export interface ClientInstall {
  id: string;
  status: string | null;
  created_at: string;
  due_date: string | null;
  /** The site, which tells a multi-site install's jobs apart. */
  sites: { name: string | null } | null;
}

/** A client's installs, newest first, for linking a porting ticket to one. */
export function useClientInstalls(clientId: string | null | undefined) {
  return useQuery({
    queryKey: ['porting', 'installs', clientId],
    enabled: !!clientId,
    queryFn: async () => {
      const { data, error } = await sb
        .from('jobs')
        .select('id,status,created_at,due_date,sites(name)')
        .eq('client_id', clientId!)
        .eq('type', 'New Install')
        .eq('legacy', false)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as ClientInstall[];
    },
  });
}

/** The Porting page's two requests, fired together as loadPorting did. */
export function usePortingData() {
  return useQuery({
    queryKey: ['porting'],
    queryFn: async (): Promise<PortingData> => {
      const [ports, clients] = await Promise.all([
        fetchAll<PortingRow>(() =>
          sb
            .from('porting')
            .select(PORTING_SELECT)
            .order('port_date', { ascending: true, nullsFirst: false })
            .order('port_time', { ascending: true, nullsFirst: false }) as never,
        ),
        fetchAll<ClientLite>(() => sb.from('clients').select('id,company,trading_name') as never).then((rows) => rows.sort(byClientName)),
      ]);
      // The fetch orders by date; TBC tickets still need lifting to the top
      return { ports: sortPorting(ports), clients };
    },
  });
}
