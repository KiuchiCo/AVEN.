'use client';

import { useAuth } from '../../use-token';
import { useCallback } from 'react';
import { useWorkspaceSession } from '../../workspace-shell';
import { connectionError, apiFetch } from '../../connection-error';
import { apiMessage } from '../../api-error';

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');

export function useTaskCollaborationApi(taskId: string) {
  const { getToken } = useAuth();
  const { workspace } = useWorkspaceSession();
  const request = useCallback(async <T,>(path: string, options: RequestInit = {}): Promise<T> => {
    const token = await getToken();
    if (!token || !apiBase) throw connectionError(token);
    const response = await apiFetch(`${apiBase}/workspaces/${workspace.id}/tasks/${taskId}/collaboration${path}`, {
      ...options,
      headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), Authorization: `Bearer ${token}`, ...options.headers },
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { message?: string } | null;
      throw Object.assign(new Error(apiMessage(body, 'AVEN could not complete that request.')), { status: response.status });
    }
    return response.json() as Promise<T>;
  }, [getToken, taskId, workspace.id]);
  return request;
}
