export const operationKey = change => {
  const kind = change.kind || 'completion';
  return kind === 'completion' ? `${kind}/${change.date}/${change.task_id}` : kind === 'dayOff' ? `${kind}/${change.date}` : `${kind}/${change.id}`;
};
export function mergeRows(rows, changes, key) {
  const result = new Map(rows.map(row => [key(row), row]));
  for (const row of changes) if (!result.has(key(row)) || result.get(key(row)).updated_at <= row.updated_at) result.set(key(row), row);
  return [...result.values()];
}
export function applyOperations(state, changes) {
  return {
    ...state,
    completions: mergeRows(state.completions || [], changes.filter(c => !c.kind || c.kind === 'completion'), c => `${c.date}/${c.task_id}`),
    dayOffs: mergeRows(state.dayOffs || [], changes.filter(c => c.kind === 'dayOff'), c => c.date),
    quickTasks: mergeRows(state.quickTasks || [], changes.filter(c => c.kind === 'quickTask'), c => c.id)
  };
}
export function queueOperation(state, change) {
  return { ...applyOperations(state, [change]), queue: [...state.queue.filter(c => operationKey(c) !== operationKey(change)), change] };
}
export function summarizeDay(state, date, tasks) {
  const rows = state.completions.filter(c => c.date === date);
  const done = new Set(rows.filter(c => c.done).map(c => c.task_id));
  const skipped = new Set(rows.filter(c => c.skipped && !c.done).map(c => c.task_id));
  const dayOff = Boolean(state.dayOffs?.find(d => d.date === date)?.skipped);
  const active = dayOff ? [] : tasks.filter(t => !skipped.has(t.id));
  const count = active.filter(t => done.has(t.id)).length;
  return { done, skipped, dayOff, active, count, total: active.length, skippedCount: dayOff ? tasks.filter(t => !done.has(t.id)).length : tasks.filter(t => skipped.has(t.id)).length };
}
