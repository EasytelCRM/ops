import { isActiveStaff, isWallboard } from '../lib/roles';
import type { Profile } from '../lib/db.types';

/**
 * Everyone a ticket is on, as chips with a remove button, and a dropdown to add one more.
 * Like StaffOptions, deactivated staff and wallboard logins are never offered, but someone
 * deactivated who is already on the ticket stays as a chip, marked.
 */
export function AssigneePicker({
  profiles,
  value,
  onChange,
  disabled,
}: {
  profiles: Profile[];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const byId = (id: string) => profiles.find((u) => u.id === id);
  const offered = profiles.filter((u) => isActiveStaff(u) && !isWallboard(u) && !value.includes(u.id));

  return (
    <div className="assignee-pick">
      {value.length > 0 ? (
        <div className="assignee-chips">
          {value.map((id) => {
            const u = byId(id);
            const name = u?.full_name || 'Unknown';
            return (
              <span className="badge badge-blue assignee-chip" key={id}>
                {name}
                {u && !isActiveStaff(u) ? ' (deactivated)' : ''}
                {!disabled && (
                  <button
                    type="button"
                    aria-label={`Remove ${name}`}
                    title={`Remove ${name}`}
                    onClick={() => onChange(value.filter((x) => x !== id))}
                  >
                    <i className="ti ti-x" />
                  </button>
                )}
              </span>
            );
          })}
        </div>
      ) : (
        disabled && <div className="assignee-none">Unassigned</div>
      )}
      {!disabled && (
        <select
          className="fi"
          value=""
          aria-label="Add a person"
          onChange={(e) => e.target.value && onChange([...value, e.target.value])}
        >
          <option value="">{value.length ? '+ Add person' : '— Unassigned — add a person'}</option>
          {offered.map((u) => (
            <option key={u.id} value={u.id}>
              {u.full_name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
