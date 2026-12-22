import { useState, useRef } from 'react';
import { readList } from '../utils/listLoads.js';
import { dbFetch, dbWrite, requestOrg, stillOrg, currentOwnerOf } from '../utils/storage';
import { sentBody, shownRow } from '../utils/leaveOut.js';
import { taskWriteAnswer } from '../utils/taskWrite.js';
import { failureWords, heardRefusal, landedBefore, maybeSaid, writeRefusal } from '../utils/refusalWords.js';
import { isRestoring, undoWhileOut, stillRestoringWords } from '../utils/restoring.js';
import { restoreBody } from '../utils/restoredCreated.js';
import { statusMove } from '../utils/taskStatus.js';

// Fire-and-forget SMS for task assignments. The task's id only: mention-sms.mjs
// texts its owner and words the text from the saved task (state §0.172).
async function fireMentionSms(payload) {
    try {
        // dbfetch-ignore: an SMS notification must never block or fail the save
        // it accompanies. Deliberate fire-and-forget.
        await dbFetch('/.netlify/functions/mention-sms', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
    } catch (err) {
        console.warn('mention-sms (non-blocking):', err.message);
    }
}

export function useTasks(deps) {
    const { addAudit, showConfirm, softDelete, setUndoToast } = deps;

    const [tasks, setTasks] = useState([]);
    const [taskModalError, setTaskModalError] = useState(null);
    const [taskModalSaving, setTaskModalSaving] = useState(false);

    // The latest load of the tasks: an answer a later load overtook is dropped (state §0.207) — a merge's
    // reload landing after its Undo's put the merge back on screen, and the next whole-row save sent it.
    const loadGen = useRef(0);
    const loadTasks = () => readList('tasks', {
        read: () => dbFetch('/.netlify/functions/tasks'),
        take: setTasks, gen: loadGen, report: deps.reportLoad,   // whether it was read (state §0.294)
    });

    // Deleting a task (state §0.178; Jeff: "add the delete to thee task rail") — the task
    // rail's Delete calls it. A confirm, then the DELETE, then Undo once the DELETE has
    // landed: the Undo re-POSTs it marked a restore (restoreBody's `restore: true`), and a restore fires nothing —
    // a done task's create fires task.completed only when it is no restore (tasks.mjs, state §0.339). It had
    // no caller — no screen deleted a task — and it read the task through a state updater
    // and offered Undo while its DELETE was still out. opts.onConfirm runs when the user
    // confirms. No audit line here: tasks.mjs writes task.deleted, with the row, once the
    // row is gone — the line this had ran before the answer, so a refused delete was
    // logged as one and a deleted one was logged twice.
    const handleDeleteTask = (taskId, opts = {}) => {
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;
        const title = task.title || task.subject || 'Untitled';
        showConfirm(`Delete the task "${title}"? You'll have a few seconds to undo.`, async () => {
            opts.onConfirm?.();
            // Its own Undo still re-POSTing it: not deleted under it (state §0.273) — said, and nothing sent.
            if (isRestoring('task', taskId)) { setUndoToast({ error: stillRestoringWords([title]) }); return; }
            const askedOrg = requestOrg();   // after an org switch its answers change nothing (state §0.175)
            setTasks(prev => prev.filter(t => t.id !== taskId));
            const r = await dbWrite(`/.netlify/functions/tasks?id=${encodeURIComponent(taskId)}`, { method: 'DELETE' });
            if (!stillOrg(askedOrg)) return;
            // One whose answer proves nothing may be gone (state §0.261, the unknown-save rule — Jeff's Q2: an answer that proves nothing keeps the change, said as maybe): kept off, said as maybe — no Undo offered.
            if (!r.ok && r.unknown) { setUndoToast({ error: maybeSaid(`The task "${title}"`, 'deleted', r.error) }); return; }
            // Gone already in this org (404 'gone' — another tab's or member's delete came first, state §0.273): done, nothing said,
            // no Undo — it wrote nothing, and a re-POST would bring back what someone else deleted.
            if (!r.ok && r.landed) return;
            if (!r.ok) {
                setTasks(prev => (prev.some(t => t.id === taskId) ? prev : [...prev, task]));
                setUndoToast({ error: `Task not deleted — ${r.error}` });
                return;
            }
            softDelete(
                `Task "${title}"`,
                () => {},
                undoWhileOut('task', [taskId], async () => {   // marked out until it ends (§0.273)
                    setUndoToast(null);
                    setTasks(prev => (prev.some(t => t.id === taskId) ? prev : [...prev, task]));
                    // Undo puts the row back on screen and re-POSTs it, marked a restore with the created date its
                    // delete answered (restoreBody, state §0.317); a refused restore takes it off again and says so.
                    const rr = await dbWrite('/.netlify/functions/tasks', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(restoreBody(task, r.data)),
                    });
                    // The row as the server put it back (state §0.396): an owner no longer in the org, a link to a record merged since.
                    if (rr.ok && stillOrg(askedOrg) && rr.data?.task) setTasks(prev => prev.map(t => (t === task ? rr.data.task : t)));   // the copy this Undo put back alone: one edited meanwhile stands
                    // Already stored (a 409 'idInUse') is back; one whose answer proves nothing is kept, said as maybe (§0.261).
                    if (rr.ok || rr.landed || !stillOrg(askedOrg)) return;
                    if (rr.unknown) { setUndoToast({ error: maybeSaid('The task', 'restored', rr.error) }); return; }
                    setTasks(prev => prev.filter(t => t.id !== task.id));   // undo did not take
                    setUndoToast({ error: `Could not restore the task — ${rr.error}` });
                })
            );
        });
    };

    // No calendar event at a save, and no task "add to calendar" (state §0.246, docs/design/refusal-sweep 7c; Jeff's
    // Q16): fireCalendarEvent added one only for an `addToCalendar` no screen sent, and handleAddTaskToCalendar was
    // handed out by App and called by no screen — each failure said only to the console, or a flag cleared after 3 s.
    // They are gone with Quick Log's box; a real calendar event is §3.6's meetings.

    const handleSaveTask = async (taskData, ctx) => {
        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
        const { editingTask, setShowTaskModal } = ctx;
        setTaskModalError(null);
        setTaskModalSaving(true);
        if (editingTask) {
            const payload = { ...taskData, id: editingTask.id };
            try {
                const res = await dbFetch('/.netlify/functions/tasks', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sentBody(payload)) });   // the links nobody touched left out (§0.198)
                // The ok check first, the house words (state §0.248, docs/design/refusal-sweep Part 10; Jeff's Q3).
                // Only a 4xx in the server's words wrote nothing; any other refused answer may have saved (state §0.261, the unknown-save rule — Jeff's Q2: an answer that proves nothing keeps the change, said as maybe).
                if (!res.ok) {
                    const body = await res.json().catch(() => null); if (!stillOrg(askedOrg)) return;
                    setTaskModalError(writeRefusal(res, body, `"${taskData.title || 'The task'}"`).words); setTaskModalSaving(false);
                    const current = currentOwnerOf(res.status, body);   // who has it now (state §0.366, Q1): the rail adopts it
                    return current ? { current } : heardRefusal(res.status, body) ? undefined : { unproven: true };   // unproven: the rail sends those fields again (state §0.397)
                }
                const data = await res.json().catch(() => ({}));   // a landed answer that cannot be read: saved, the copy sent shown
                if (!stillOrg(askedOrg)) return;
                // A landed edit that cannot be read: the row as listed, what was sent over it — never the rail's whole copy (state §0.397).
                setTasks(prev => prev.map(t => t.id === editingTask.id ? (data.task || { ...t, ...sentBody(payload) }) : t));
                const landed = data.task || shownRow(payload);   // the task as stored: whose it is now (§0.366)
                addAudit('update', 'task', editingTask.id, taskData.title || editingTask.id, taskData.type || '');
                // SMS: task reassigned to a different person — by id (state §0.366, CRITIQUE G8): a save that sent the owner,
                // landing on another member than the copy held.
                if ('ownerId' in sentBody(payload) && landed.ownerId && landed.ownerId !== (editingTask.ownerId ?? null)) {
                    fireMentionSms({ type: 'taskAssigned', recordId: editingTask.id });
                }
                setShowTaskModal(false); setTaskModalError(null);
            } catch (err) {
                if (!stillOrg(askedOrg)) return;
                console.error('Failed to update task:', err);
                setTaskModalError(maybeSaid(`"${taskData.title || 'The task'}"`, 'saved', failureWords(err)));   // a throw proves nothing (state §0.261, the unknown-save rule — Jeff's Q2: an answer that proves nothing keeps the change, said as maybe)
                return { unproven: true };
            } finally { setTaskModalSaving(false); }
        } else {
            // Honor a client-provided id (TaskRail pre-generates one so documents can be
            // attached to a brand-new task before it is saved). Falls back to a fresh id.
            const newId = taskData.id || ('id_' + crypto.randomUUID());
            const newTask = { ...taskData, id: newId };
            try {
                const res = await dbFetch('/.netlify/functions/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(newTask) });
                // As the edit's (§0.248, §0.261): the rail's id (newTaskId) is kept across its presses — answered already stored,
                // an earlier press landed: the list read again.
                let data = null;
                if (!res.ok) {
                    const body = await res.json().catch(() => null); if (!stillOrg(askedOrg)) return;
                    if (!landedBefore(res.status, body)) { setTaskModalError(writeRefusal(res, body, `"${taskData.title || 'The task'}"`).words); setTaskModalSaving(false); return; }
                    loadTasks();
                } else data = await res.json().catch(() => ({}));
                if (!stillOrg(askedOrg)) return;
                // An answer that proved nothing keeps the copy sent — in the org it was sent to (the server writes the caller's), so
                // the rule's org check (isMineOrOpen, the Viewing slice — §0.354) does not drop the member's own new task.
                if (data) setTasks(prev => [...prev, data.task || { ...newTask, orgId: askedOrg }]);
                // Stored by an earlier press: the copy sent stands until the list is read again (state §0.397) — the rail said the task
                // just made was deleted.
                else setTasks(prev => (prev.some(t => t.id === newId) ? prev : [...prev, { ...newTask, orgId: askedOrg }]));
                addAudit('create', 'task', newId, taskData.title || newId, taskData.type || '');
                // SMS: task assigned to someone on creation — the owner it landed with, by id (§0.366)
                if ((data?.task || newTask).ownerId) {
                    fireMentionSms({ type: 'taskAssigned', recordId: newId });
                }
                setShowTaskModal(false); setTaskModalError(null);
            } catch (err) {
                if (!stillOrg(askedOrg)) return;
                console.error('Failed to save task:', err);
                setTaskModalError(maybeSaid(`"${taskData.title || 'The task'}"`, 'saved', failureWords(err)));   // a throw proves nothing (§0.261)
            } finally { setTaskModalSaving(false); }
        }
    };

    const handleCompleteTask = async (taskId, newStatus) => {
        const today = [new Date().getFullYear(), String(new Date().getMonth()+1).padStart(2,'0'), String(new Date().getDate()).padStart(2,'0')].join('-');
        // Compute the next task shape from the current row (needed for both the
        // optimistic update and the DB payload).
        const current = tasks.find(t => t.id === taskId);
        // A task gone from the list since (deleted, or a load that no longer holds it) is said, never a silent nothing
        // (state §0.245, docs/design/refusal-sweep 2b); undefined stays the answer of an org switch alone.
        if (!current) return { ok: false, error: 'The task could not be found. Reload the page to try again.' };
        const wasCompleted = current.completed || current.status === 'Completed';
        const move = statusMove(current, newStatus !== undefined ? newStatus : (wasCompleted ? 'Open' : 'Completed'), today);   // the Status, the flag and the day together (taskStatus.js, state §0.339)
        const next = { ...current, ...move };

        // Optimistic local update for instant UI feedback.
        setTasks(prev => prev.map(t => t.id === taskId ? next : t));
        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)

        // Persist immediately — without this the completion is local-only and
        // reverts on refresh (violates the no-local-only-state rule). On failure,
        // roll the row back so local state cannot drift from the DB. It answers
        // whether it landed — the server's words when refused, none when nothing
        // answered — for a screen that goes on after it (the task rail's notes,
        // state §0.199's re-check). Since §0.245 (docs/design/refusal-sweep 2b) the
        // ok check comes first and the words are the house's (taskWriteAnswer): the
        // server's with their ref, else "The server returned N.", or "The server could
        // not be reached." — a landed answer that is not JSON is landed, never rolled
        // back. The rollback puts back only this press's own copy, by identity: a
        // newer row a load brought in since stands.
        const answer = await taskWriteAnswer(() => dbFetch('/.netlify/functions/tasks', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            // The move alone (state §0.366, CRITIQUE G7): the whole row sent the list copy's owner and links, and after a
            // reassignment elsewhere a stale copy's owner went back. tasks.mjs merges over the stored row.
            body: JSON.stringify({ id: taskId, ...move }),
        }));
        if (!stillOrg(askedOrg)) return;
        // An answer that proves nothing keeps the row as pressed (state §0.261, the unknown-save rule — Jeff's Q2: an answer that proves nothing keeps the change, said as maybe); the caller says it as maybe.
        if (!answer.ok && answer.unknown) return { ok: false, error: answer.error, unknown: true };
        if (!answer.ok) {
            console.error('Failed to persist task completion:', answer.error);
            setTasks(prev => prev.map(t => (t === next ? current : t)));
            return { ok: false, error: answer.error };
        }
        setTasks(prev => prev.map(t => t.id === taskId ? (answer.task || next) : t));
        addAudit('update', 'task', taskId, next.title || taskId, next.status === 'Completed' ? 'Completed' : 'Reopened');
        return { ok: true };
    };

    return {
        tasks,
        setTasks,
        taskModalError,
        setTaskModalError,
        taskModalSaving,
        setTaskModalSaving,
        loadTasks,
        handleDeleteTask,
        handleSaveTask,
        handleCompleteTask,
    };
}
