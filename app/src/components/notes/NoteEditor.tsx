import { useEffect, useRef } from 'react';
import type { NoteEdit } from '../../lib/notes';

/**
 * Makes the box tall enough for its text, up to half the window, and inside a scrolling
 * notes list no taller than leaves Cancel / Save in view; past that it scrolls.
 * It only ever grows, so a size the user dragged it to sticks.
 */
function growToFit(ta: HTMLTextAreaElement) {
  let cap = Math.round(window.innerHeight * 0.5);
  const list = ta.closest<HTMLElement>('.jn-list');
  const editor = ta.closest<HTMLElement>('.jn-editor');
  if (list && editor && getComputedStyle(list).overflowY !== 'visible') {
    const rest = editor.offsetHeight - ta.offsetHeight; // the button bar under the box
    cap = Math.min(cap, Math.max(120, list.clientHeight - rest - 8));
  }
  const border = ta.offsetHeight - ta.clientHeight;
  const want = Math.min(ta.scrollHeight + border, cap);
  if (want > ta.offsetHeight) ta.style.height = `${want}px`;
}

/**
 * In-place editor for one note. Ctrl/Cmd+Enter saves, Escape cancels; on the client
 * profile, Enter in the heading jumps to the body rather than submitting.
 */
export function NoteEditor({
  edit,
  withTitle = false,
  onChange,
  onSave,
  onCancel,
}: {
  edit: NoteEdit;
  withTitle?: boolean;
  onChange: (next: NoteEdit) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // Open with the caret at the end, as the old startNoteEdit did, and the box tall enough
  // for the note, so a long one doesn't collapse into a few scrolling lines
  useEffect(() => {
    const ta = bodyRef.current;
    if (!ta) return;
    growToFit(ta);
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(ta.value.length, ta.value.length);
    // Keep Cancel / Save in view once the box has grown
    ta.closest('.jn-editor')?.scrollIntoView({ block: 'nearest' });
  }, [edit.id]);

  const bodyKeys = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      onSave();
    } else if (e.key === 'Escape') {
      onCancel();
    }
  };

  return (
    <div className="jn-editor">
      {withTitle && (
        <input
          className="fi cln-edit-title"
          maxLength={120}
          autoComplete="off"
          placeholder="Heading"
          value={edit.title ?? ''}
          onChange={(e) => onChange({ ...edit, title: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              onSave();
            } else if (e.key === 'Enter') {
              e.preventDefault();
              bodyRef.current?.focus();
            } else if (e.key === 'Escape') {
              onCancel();
            }
          }}
        />
      )}
      <textarea
        ref={bodyRef}
        className="fi"
        value={edit.value}
        onChange={(e) => {
          growToFit(e.currentTarget);
          onChange({ ...edit, value: e.target.value });
        }}
        onKeyDown={bodyKeys}
      />
      <div className="jn-editor-bar">
        <span className="jn-hint">Ctrl+Enter to save · Esc to cancel</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn btn-sm" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn btn-sm btn-primary" onClick={onSave}>
            <i className="ti ti-check" /> Save
          </button>
        </div>
      </div>
    </div>
  );
}
