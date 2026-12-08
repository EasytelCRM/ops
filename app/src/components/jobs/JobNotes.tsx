import { useQueryClient } from '@tanstack/react-query';
import { sb } from '../../lib/supabase';
import { logAudit } from '../../lib/audit';
import type { NoteRow } from '../../lib/notes';
import { isAdmin, isOps } from '../../lib/roles';
import { getPane, getStore, setPane, setStore } from '../../lib/jobPanes';
import { useAuth } from '../../state/AuthProvider';
import { useToast } from '../../state/ToastProvider';
import { NoteCompose } from '../notes/NoteCompose';
import { NoteHistory } from '../notes/NoteHistory';
import { NoteViewer } from '../notes/NoteViewer';
import type { JobNoteRow } from '../../hooks/useJobs';
import type { JobKind, JobRow } from '../../lib/jobs';
import type { Profile } from '../../lib/db.types';

/**
 * The note typed in the box when a job is saved. Never throws: the job is already
 * saved, and a "Save failed" here would invite a retry that duplicates it. On failure
 * the caller puts the text back in the notes box.
 */
export async function insertJobNote(jobId: string, text: string, userId: string | undefined) {
  try {
    const { data, error } = await sb
      .from('job_notes')
      .insert({ job_id: jobId, text, created_by: userId })
      .select('*,profiles(full_name)')
      .single();
    if (error) throw error;
    await logAudit('created', 'job_notes', data.id, {}, { job_id: jobId, text });
    return true;
  } catch (e) {
    console.warn('Job note on save failed:', e);
    return false;
  }
}

/**
 * A job's note log, in two parts the detail pane places apart: `compose` is the add box
 * (the Job notes tab, full height) or, once one is picked, that note in full with Edit /
 * Delete; `history` is the pick list in the left column under the fields, ending with the
 * old `jobs.job_notes` text as "Earlier notes". Both read and write the same pane state.
 */
export function JobNotes({
  part,
  kind,
  rec,
  notes,
  loading,
  profiles,
  readOnly,
}: {
  part: 'compose' | 'history';
  kind: JobKind;
  rec: JobRow;
  notes: JobNoteRow[];
  loading: boolean;
  profiles: Profile[];
  readOnly: boolean;
}) {
  const { profile, user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const pane = getPane(kind);

  const refreshNotes = () => {
    void queryClient.invalidateQueries({ queryKey: ['jobNotes', rec.id] });
    // The No Notes pill counts jobs whose log is empty, so the list has to hear about it
    void queryClient.invalidateQueries({ queryKey: ['jobs'] });
  };

  const addNote = async () => {
    const store = getStore();
    if (store.noteSaving || store.saving) return; // a save in flight may already be adding this note
    const text = pane.noteInput.trim();
    if (!text) return toast('Type a note first', 'warn');
    setStore({ noteSaving: true });
    try {
      const { data, error } = await sb
        .from('job_notes')
        .insert({ job_id: rec.id, text, created_by: user!.id })
        .select('*,profiles(full_name)')
        .single();
      if (error) throw error;
      await logAudit('created', 'job_notes', data.id, {}, { job_id: rec.id, text });
      setPane(kind, { noteInput: '' });
      refreshNotes();
      toast('Note added');
    } catch (e) {
      toast(`Note not saved: ${(e as Error).message}`, 'error');
    } finally {
      setStore({ noteSaving: false });
    }
    return undefined;
  };

  const saveEdit = async () => {
    const ed = getPane(kind).noteEdit;
    if (!ed || getStore().noteSaving) return;
    const text = ed.value.trim();
    if (text === ed.orig.trim()) {
      setPane(kind, { noteEdit: null });
      return;
    }
    if (!text && ed.id !== 'legacy')
      return toast(
        isAdmin(profile) ? "A note can't be empty. Delete it instead." : "A note can't be empty.",
        'warn',
      );
    setStore({ noteSaving: true });
    try {
      if (ed.id === 'legacy') {
        const { error } = await sb
          .from('jobs')
          .update({ job_notes: text || null })
          .eq('id', rec.id);
        if (error) throw error;
        await logAudit(
          'updated',
          'jobs',
          rec.id,
          { job_notes: rec.job_notes },
          { job_notes: text || null },
        );
      } else {
        // RLS silently skips a refused update, so ask for the row back to tell the two apart
        const { data, error } = await sb
          .from('job_notes')
          .update({ text })
          .eq('id', ed.id)
          .select('id,text,updated_at,updated_by');
        if (error) throw error;
        if (!data?.length) throw new Error('you can only edit your own notes');
        await logAudit(
          'updated',
          'job_notes',
          ed.id,
          { job_id: rec.id, text: ed.orig },
          { job_id: rec.id, text },
        );
      }
      setPane(kind, { noteEdit: null });
      refreshNotes();
      toast('Note updated');
    } catch (e) {
      toast(`Edit not saved: ${(e as Error).message}`, 'error');
    } finally {
      setStore({ noteSaving: false });
    }
    return undefined;
  };

  const deleteNote = async (id: string) => {
    if (!confirm("Delete this note? This can't be undone.")) return;
    const note = notes.find((n) => n.id === id);
    try {
      // RLS silently drops a delete it refuses, so ask for the row back to tell the two apart
      const { data, error } = await sb.from('job_notes').delete().eq('id', id).select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('only admins can delete notes');
      await logAudit('deleted', 'job_notes', id, { job_id: rec.id, text: note?.text }, {});
      if (getPane(kind).viewNote === id) setPane(kind, { viewNote: null });
      refreshNotes();
      toast('Note deleted');
    } catch (e) {
      toast(`Delete failed: ${(e as Error).message}`, 'error');
    }
  };

  const canEditNote = (n: NoteRow) =>
    isAdmin(profile) || (isOps(profile) && n.created_by === user?.id);

  const legacyText = (rec.job_notes || '').trim();
  const openId = pane.viewNote;
  const openNote = openId && openId !== 'legacy' ? notes.find((n) => n.id === openId) : undefined;
  // A note that's gone (deleted, or the old box emptied) just closes
  const isOpen = !!openNote || (openId === 'legacy' && (!!legacyText || pane.noteEdit?.id === 'legacy'));

  // Opening another note drops an edit in progress, but asks first if it has changes
  const openNoteById = (id: string) => {
    const ed = getPane(kind).noteEdit;
    if (ed && ed.value !== ed.orig && !confirm('Discard your changes to this note?')) return;
    setPane(kind, { viewNote: id, noteEdit: null, tab: 'notes' });
  };

  if (part === 'compose' && isOpen)
    return (
      <NoteViewer
        note={openNote ?? null}
        legacyText={legacyText}
        profiles={profiles}
        canEdit={openNote ? canEditNote(openNote) : isAdmin(profile)}
        canDelete={!!openNote && isAdmin(profile)}
        edit={pane.noteEdit}
        onEditChange={(e) => setPane(kind, { noteEdit: e })}
        onSaveEdit={() => void saveEdit()}
        onDelete={() => openNote && void deleteNote(openNote.id)}
        onClose={() => setPane(kind, { viewNote: null, noteEdit: null })}
      />
    );

  if (part === 'compose')
    return (
      <NoteCompose
        value={pane.noteInput}
        onChange={(v) => setPane(kind, { noteInput: v })}
        placeholder="Add a note: progress update, follow-up, call outcome…"
        hint={
          readOnly
            ? 'Ctrl+Enter to add · saves straight away'
            : 'Ctrl+Enter to add · or it goes in with Save changes'
        }
        onSubmit={() => void addNote()}
        showSizeButton={false}
        actions={
          <button className="btn btn-sm" onClick={() => void addNote()}>
            <i className="ti ti-plus" /> Add note
          </button>
        }
      />
    );

  return (
    <NoteHistory
      notes={notes}
      legacyText={legacyText}
      openId={isOpen ? openId : null}
      loading={loading}
      emptyText="No notes yet. Add the first one in the Job notes tab."
      onOpen={openNoteById}
    />
  );
}
