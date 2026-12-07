'use client';

import { useAuth } from './use-token';
import { useCallback } from 'react';
import { apiFetch, connectionError } from './connection-error';
import { apiErrorText, type ApiErrorBody } from './api-error';
import { activeLanguage } from '../i18n/core';
import { useWorkspaceSession } from './workspace-shell';

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');

/** A signed request to this workspace's API (`path` starts after /workspaces/:id). Throws the server's own message on failure. */
export function useWorkspaceApi() {
  const { getToken } = useAuth();
  const { workspace } = useWorkspaceSession();
  const call = useCallback(async <T,>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> => {
    const token = await getToken();
    if (!token || !apiBase) throw connectionError(token);
    const response = await apiFetch(`${apiBase}/workspaces/${workspace.id}${path}`, {
      method: options.method ?? 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    if (!response.ok) { const body = await response.json().catch(() => null) as ApiErrorBody; throw new Error(apiErrorText(activeLanguage(), body, response.status)); }
    return response.status === 204 ? (undefined as T) : response.json() as Promise<T>;
  }, [getToken, workspace.id]);
  return { call, workspace, readOnly: workspace.role === 'GUEST' };
}
