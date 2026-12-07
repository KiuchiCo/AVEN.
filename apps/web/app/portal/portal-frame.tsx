'use client';

import { useAuth } from '@clerk/nextjs';
import { useCallback, type ReactNode } from 'react';
import { LanguageProvider, useT } from '../i18n';
import { activeLanguage, translate } from '../i18n/core';
import { apiMessage } from '../workspace/api-error';

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');

export function PortalFrame({ language, brand, children }: { language: string; brand: ReactNode; children: ReactNode }) {
  return <LanguageProvider language={language}><Chrome brand={brand}>{children}</Chrome></LanguageProvider>;
}

function Chrome({ brand, children }: { brand: ReactNode; children: ReactNode }) {
  const t = useT();
  return <div className="portal"><header className="portal__bar">{brand}<span>{t('po.badge')}</span></header><main className="portal__main">{children}</main></div>;
}

/** A signed request to the portal API (`path` starts after /api/v1). Throws the server's message. */
export function usePortalApi() {
  const { getToken } = useAuth();
  const raw = useCallback(async (path: string, options: { method?: string; body?: unknown } = {}) => {
    const token = await getToken();
    if (!token || !apiBase) throw new Error(translate(activeLanguage(), 'err.signedOut'));
    const response = await fetch(`${apiBase}${path}`, { method: options.method ?? 'GET', headers: { Authorization: `Bearer ${token}`, ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
    if (!response.ok) { const body = await response.json().catch(() => null) as { message?: string } | null; throw Object.assign(new Error(apiMessage(body, `HTTP ${response.status}`)), { status: response.status }); }
    return response;
  }, [getToken]);
  const call = useCallback(async <T,>(path: string, options: { method?: string; body?: unknown } = {}) => (await raw(path, options)).json() as Promise<T>, [raw]);
  return { call, raw };
}
