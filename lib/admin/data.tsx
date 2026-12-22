'use client';

// Toutes les lignes de l'administration, lues une fois et partagées entre les écrans.
//
// Chaque écriture (création, modification, suppression, réorganisation) relit seulement la
// table concernée, puis tous les écrans qui la montrent sont à jour : listes, fiches, noms
// d'images et de catégories, tableau de bord.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getAdminClient } from '@/lib/admin/client';
import { loadOverview } from '@/lib/admin/overview';
import { useAdminSession } from '@/lib/admin/session';
import { listAllRows } from '@/lib/content/list';
import type { ContentTables, Row, TableName } from '@/lib/content/tables';

interface AdminDataValue {
  status: 'loading' | 'ready' | 'error';
  message?: string;
  tables: ContentTables | null;
  siteState: Row<'site_state'> | null;
  /** Relit tout, l'état de publication compris. */
  reload: () => Promise<void>;
  /** Relit les tables indiquées (toutes, si aucune), puis prévient les écrans. */
  refresh: (tables?: TableName[]) => Promise<void>;
  images: Row<'images'>[];
  categories: Row<'categories'>[];
  socialLinks: Row<'social_links'>[];
}

const AdminData = createContext<AdminDataValue | null>(null);

export function AdminDataProvider({ children }: { children: ReactNode }) {
  const { session } = useAdminSession();
  const role = session?.role ?? null;
  const [tables, setTables] = useState<ContentTables | null>(null);
  const [siteState, setSiteState] = useState<Row<'site_state'> | null>(null);
  const [status, setStatus] = useState<AdminDataValue['status']>('loading');
  const [message, setMessage] = useState<string | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setStatus('loading');
    (async () => {
      try {
        const overview = await loadOverview(getAdminClient(), role);
        if (!alive) return;
        setTables(overview.tables);
        setSiteState(overview.siteState);
        setStatus('ready');
      } catch (error: unknown) {
        if (!alive) return;
        setMessage((error as Error).message);
        setStatus('error');
      }
    })();
    return () => {
      alive = false;
    };
  }, [role, attempt]);

  const refresh = useCallback(async (only?: TableName[]) => {
    const client = getAdminClient();
    const names = only ?? (Object.keys(tables ?? {}) as TableName[]);
    const fresh = {} as Partial<ContentTables>;
    for (const table of names) {
      if (table === 'messages' && role !== 'admin') continue;
      fresh[table] = (await listAllRows(client, table)) as never;
    }
    setTables((current) => (current ? ({ ...current, ...fresh } as ContentTables) : current));
    if (!only || only.includes('site_state')) {
      try {
        setSiteState((await listAllRows(client, 'site_state'))[0] ?? null);
      } catch {
        // Lecture non autorisée pour ce rôle : l'état de publication n'est pas affiché.
      }
    }
  }, [role, tables]);

  const reload = useCallback(async () => {
    setTables(null);
    setAttempt((value) => value + 1);
  }, []);

  const value = useMemo<AdminDataValue>(() => {
    const all = (tables ?? ({} as ContentTables)) as unknown as Record<TableName, unknown[]>;
    return {
      status,
      message,
      tables,
      siteState,
      reload,
      refresh,
      images: (all.images ?? []) as Row<'images'>[],
      categories: (all.categories ?? []) as Row<'categories'>[],
      socialLinks: (all.social_links ?? []) as Row<'social_links'>[],
    };
  }, [status, message, tables, siteState, reload, refresh]);

  return <AdminData.Provider value={value}>{children}</AdminData.Provider>;
}

export function useAdminData(): AdminDataValue {
  const value = useContext(AdminData);
  if (!value) throw new Error('AdminDataProvider est absent : les écrans d’administration en dépendent.');
  return value;
}
