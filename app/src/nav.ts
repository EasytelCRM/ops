import type { Profile } from './lib/db.types';
import { isAdmin, isAdminOrOps } from './lib/roles';

export interface NavItem {
  /** Router path. */
  path: string;
  /** Sidebar label. */
  label: string;
  /** Tabler icon class, e.g. "ti-users". */
  icon: string;
  /** Topbar heading — not always the same as the sidebar label. */
  title: string;
  /** Sidebar heading this item sits under. The heading shows above the first item of its group the user can see. */
  group: string;
  /** Hidden from the sidebar when this returns false. */
  visible?: (p: Profile | null) => boolean;
  /** A count shown beside the label while it is above zero. */
  badge?: 'qaImports';
}

/** Sidebar order, grouped under headings in the order work flows. */
export const NAV: NavItem[] = [
  { path: '/', label: 'Dashboard', icon: 'ti-layout-dashboard', title: 'Dashboard', group: 'Main' },
  { path: '/clients', label: 'Clients', icon: 'ti-users', title: 'Clients', group: 'Main' },
  {
    path: '/qa-imports',
    label: 'QA Imports',
    icon: 'ti-file-import',
    title: 'QA booking imports',
    group: 'Installs',
    visible: isAdminOrOps,
    badge: 'qaImports',
  },
  {
    path: '/install-tracker',
    label: 'Install Tracker',
    icon: 'ti-list-check',
    title: 'Install tracker',
    group: 'Installs',
    visible: isAdminOrOps,
  },
  { path: '/installs', label: 'New Installs', icon: 'ti-tool', title: 'New Installs', group: 'Installs' },
  { path: '/service', label: 'Service Tickets', icon: 'ti-headset', title: 'Service Tickets', group: 'Support' },
  { path: '/porting', label: 'Porting', icon: 'ti-phone-outgoing', title: 'Porting', group: 'Support' },
  {
    path: '/complaints',
    label: 'Complaints',
    icon: 'ti-message-report',
    title: 'Complaints',
    group: 'Support',
    visible: isAdminOrOps,
  },
  {
    path: '/call-stats',
    label: 'Call Stats',
    icon: 'ti-chart-bar',
    title: 'Sales call stats',
    group: 'Calls',
    visible: isAdmin,
  },
  {
    path: '/after-hours',
    label: 'After Hours',
    icon: 'ti-moon',
    title: 'After hours calls',
    group: 'Calls',
    visible: isAdmin,
  },
  {
    path: '/users',
    label: 'Users',
    icon: 'ti-shield-lock',
    title: 'Team members',
    group: 'Admin',
    visible: isAdmin,
  },
  { path: '/audit', label: 'Audit Log', icon: 'ti-history', title: 'Audit log', group: 'Admin', visible: isAdmin },
];

/** Topbar heading for a path, including the routes that have no sidebar entry. */
export function titleFor(pathname: string): string {
  if (pathname.startsWith('/client/')) return 'Client profile';
  if (pathname.startsWith('/qa-imports/')) return 'Review QA import';
  return NAV.find((n) => n.path === pathname)?.title ?? 'Dashboard';
}
