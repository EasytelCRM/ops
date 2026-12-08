import type { Profile } from './db.types';

/**
 * Who a job or complaint is on, as list rows show it: "Sam", "Sam, Alex", or
 * "Sam +2" once there are more than two. Empty string when nobody is.
 */
export function assigneeNames(
  ids: string[] | null | undefined,
  profiles: Pick<Profile, 'id' | 'full_name'>[],
): string {
  const names = (ids ?? []).map((id) => profiles.find((p) => p.id === id)?.full_name || 'Unknown');
  if (names.length <= 2) return names.join(', ');
  return `${names[0]} +${names.length - 1}`;
}

/** People on `next` who were not on `prev`: the ones to tell about it. */
export const newlyAssigned = (prev: string[] | null | undefined, next: string[]) =>
  next.filter((id) => !(prev ?? []).includes(id));
