'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTaskCollaborationApi } from '../api';
import type { TaskSummary } from '../types';
import { isMissing } from '../../../../shared/missing';

export function useTaskDetail(taskId: string) {
  const request = useTaskCollaborationApi(taskId);
  const [task, setTask] = useState<TaskSummary | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [missing, setMissing] = useState(false);
  const reload = useCallback(async () => setTask(await request<TaskSummary>('/task')), [request]);
  useEffect(() => {
    let live = true;
    async function load() {
      try { const savedTask = await request<TaskSummary>('/task'); if (live) setTask(savedTask); }
      catch (reason) { if (live) { setError(reason instanceof Error ? reason.message : 'Could not load this task.'); setMissing(isMissing(reason)); } }
      finally { if (live) setLoading(false); }
    }
    void load();
    return () => { live = false; };
  }, [request]);
  /** Shows an edit that is waiting to sync as if it had saved. */
  const patchLocal = useCallback((fields: Partial<TaskSummary>) => setTask((current) => (current ? { ...current, ...fields } : current)), []);
  return { task, loading, error, missing, reload, patchLocal };
}
