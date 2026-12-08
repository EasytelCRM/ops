import { fmtNoteShort, type NoteRow } from '../../lib/notes';

/**
 * A ticket's notes as a pick list: author, when, and a two-line preview per note, newest
 * first. Clicking one opens it in full on the right (NoteViewer); nothing is edited here.
 * The record's old notes box, if it had text, is the last row as "Earlier notes".
 */
export function NoteHistory({
  notes,
  legacyText,
  openId,
  loading,
  emptyText,
  onOpen,
}: {
  notes: NoteRow[];
  legacyText?: string;
  openId: string | null;
  loading: boolean;
  emptyText: string;
  onOpen: (id: string) => void;
}) {
  if (loading && !notes.length) return <div className="jn-empty">Loading notes…</div>;
  if (!notes.length && !legacyText) return <div className="jn-empty">{emptyText}</div>;

  const row = (id: string, who: string, when: string, text: string, edited = false) => (
    <button
      type="button"
      key={id}
      className={`jn-row${openId === id ? ' sel' : ''}${id === 'legacy' ? ' jn-row-legacy' : ''}`}
      onClick={() => onOpen(id)}
    >
      <span className="jn-row-meta">
        <span className="jn-author">{who}</span>
        <span className="jn-when">{when}</span>
        {edited && <span className="jn-edited">(edited)</span>}
      </span>
      <span className="jn-row-text">{text}</span>
    </button>
  );

  return (
    <div className="jn-rows">
      {notes.map((n) =>
        row(n.id, n.profiles?.full_name || 'Unknown', fmtNoteShort(n.created_at), n.text ?? '', !!n.updated_at),
      )}
      {legacyText && row('legacy', 'Earlier notes', 'from the old notes box', legacyText)}
    </div>
  );
}
