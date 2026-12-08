import { useEffect, useRef } from 'react';
import { fmtNoteWhen, type NoteEdit, type NoteRow } from '../../lib/notes';
import { initials } from '../../lib/format';
import { NoteEditor } from './NoteEditor';
import type { Profile } from '../../lib/db.types';

/**
 * One note, opened from the history list, in full on the right: who and when, the whole
 * text, and Edit / Delete where allowed. Edit swaps the text for a full-size editor.
 * × or Escape closes it and brings the add-note box back.
 * `note` is null for the record's old notes box ('legacy'), which has `legacyText` instead.
 */
export function NoteViewer({
  note,
  legacyText = '',
  profiles,
  canEdit,
  canDelete,
  edit,
  onEditChange,
  onSaveEdit,
  onDelete,
  onClose,
}: {
  note: NoteRow | null;
  legacyText?: string;
  profiles: Profile[];
  canEdit: boolean;
  canDelete: boolean;
  edit: NoteEdit | null;
  onEditChange: (e: NoteEdit | null) => void;
  onSaveEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const id = note?.id ?? 'legacy';
  const text = note ? (note.text ?? '') : legacyText;
  const editing = edit?.id === id;
  const boxRef = useRef<HTMLDivElement>(null);

  // Focus the viewer when a note opens, so Escape closes it straight away
  useEffect(() => {
    if (!editing) boxRef.current?.focus({ preventScroll: true });
  }, [id, editing]);

  const editor = note?.updated_at
    ? (profiles.find((p) => p.id === note.updated_by)?.full_name ?? 'someone')
    : '';

  return (
    <div
      className="jn-view"
      ref={boxRef}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !editing) onClose();
      }}
    >
      <div className="jn-view-head">
        <div className="jn-av">{note ? initials(note.profiles?.full_name) : <i className="ti ti-history" />}</div>
        <div className="jn-meta">
          <span className="jn-author">{note ? note.profiles?.full_name || 'Unknown' : 'Earlier notes'}</span>
          <span className="jn-when">{note ? fmtNoteWhen(note.created_at) : 'from the old notes box'}</span>
          {note?.updated_at && (
            <span className="jn-edited" title={`Edited by ${editor}, ${fmtNoteWhen(note.updated_at)}`}>
              (edited)
            </span>
          )}
        </div>
        <div className="jn-view-acts">
          {!editing && canEdit && (
            <button
              className="btn btn-sm"
              onClick={() => onEditChange({ id, orig: text, value: text, origTitle: '', title: '' })}
            >
              <i className="ti ti-pencil" /> Edit
            </button>
          )}
          {!editing && canDelete && note && (
            <button className="btn btn-sm btn-danger" onClick={onDelete}>
              <i className="ti ti-trash" /> Delete
            </button>
          )}
          <button className="btn btn-sm" title="Close (Esc)" aria-label="Close note" onClick={onClose}>
            <i className="ti ti-x" />
          </button>
        </div>
      </div>
      {editing ? (
        <NoteEditor edit={edit} onChange={onEditChange} onSave={onSaveEdit} onCancel={() => onEditChange(null)} />
      ) : (
        <div className="jn-view-text">{text}</div>
      )}
    </div>
  );
}
