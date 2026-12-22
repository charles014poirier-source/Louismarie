'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { useAdminData } from '@/lib/admin/data';
import { formatDateTime, formatRelative } from '@/lib/admin/format';
import { recentChanges, summarize, type Summary } from '@/lib/admin/overview';
import { permissions } from '@/lib/admin/roles';
import { useAdminSession } from '@/lib/admin/session';
import { PublishCard } from '@/components/admin/PublishCard';
import { ErrorPanel, Loading, Notice, PageTitle, Panel } from '@/components/admin/ui';

function CountChip({ value, label, plural, tone }: { value: number; label: string; plural?: string; tone: 'neutral' | 'draft' | 'pending' }) {
  if (value === 0) return null;
  const styles = { neutral: 'bg-zinc-100 text-zinc-700', draft: 'bg-amber-50 text-amber-800', pending: 'bg-sky-50 text-sky-800' }[tone];
  // Seul un nom se met au pluriel (« 2 brouillons ») : « 2 à publier » reste invariable.
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${styles}`}>{value} {value > 1 ? (plural ?? label) : label}</span>;
}

function ContentCard({ item }: { item: Summary }) {
  return (
    <Link
      href={item.href}
      className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-4 transition-colors hover:border-zinc-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900"
    >
      <span className="flex items-baseline justify-between gap-3">
        <span className="font-medium text-zinc-900">{item.label}</span>
        <span className="text-2xl font-semibold tabular-nums text-zinc-900">{item.published}</span>
      </span>
      <span className="flex flex-wrap gap-1.5 text-xs text-zinc-500">
        <span>{item.published === 0 ? 'aucune ligne publiée' : 'publié' + (item.published > 1 ? 's' : '')}</span>
        <CountChip value={item.drafts} label="brouillon" plural="brouillons" tone="draft" />
        <CountChip value={item.pending} label="à publier" tone="pending" />
      </span>
    </Link>
  );
}

export default function AdminDashboardPage() {
  const { session } = useAdminSession();
  const role = session?.role ?? null;
  const can = permissions(role);
  const { status, message, tables, siteState, reload, refresh } = useAdminData();

  // L'état réel est celui de la base. Pendant une publication, il est relu toutes les vingt
  // secondes, sans recharger la page ; à la fin, tout est relu pour montrer ce qui reste à
  // mettre en ligne.
  const deployStatus = siteState?.last_deploy_status ?? null;
  const inProgress = deployStatus === 'requested' || deployStatus === 'building';
  const wasInProgress = useRef(false);
  useEffect(() => {
    if (status !== 'ready') {
      wasInProgress.current = false;
      return;
    }
    if (inProgress) {
      wasInProgress.current = true;
      const timer = window.setInterval(() => refresh(['site_state']).catch(() => undefined), 20_000);
      return () => window.clearInterval(timer);
    }
    if (wasInProgress.current) {
      wasInProgress.current = false;
      void reload();
    }
  }, [status, inProgress, refresh, reload]);

  // Ce qui est en ligne date de la demande de publication (par prudence) : une édition faite
  // depuis reste signalée comme non publiée.
  const onlineSince = siteState?.published_snapshot_at ?? siteState?.last_published_at ?? null;
  const summary = tables ? summarize(tables, onlineSince) : null;
  const changes = tables ? recentChanges(tables, 8) : [];

  return (
    <>
      <PageTitle title="Tableau de bord" description="Vue d’ensemble du site et de ses derniers changements." />
      <Notice>
        Les contenus se modifient depuis chaque rubrique du menu. Une modification enregistrée apparaît sur le site public après une publication.
      </Notice>

      {status === 'loading' ? <Loading /> : null}
      {status === 'error' ? <ErrorPanel message={message ?? 'Lecture impossible.'} onRetry={() => void reload()} /> : null}

      {tables && summary ? (
        <div className="flex flex-col gap-8">
          <PublishCard siteState={siteState} pendingTotal={summary.pendingTotal} onRequested={() => setTimeout(() => refresh(['site_state']).catch(() => undefined), 4000)} />

          <section aria-labelledby="titre-contenus">
            <h2 id="titre-contenus" className="mb-3 text-lg font-semibold text-zinc-900">
              Contenus
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {summary.contents.map((item) => (
                <ContentCard key={item.table} item={item} />
              ))}
              {can.readMessages ? (
                <Link
                  href="/admin/messages"
                  className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-4 transition-colors hover:border-zinc-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900"
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-medium text-zinc-900">Messages reçus</span>
                    <span className="text-2xl font-semibold tabular-nums text-zinc-900">{tables.messages.length}</span>
                  </span>
                  <span className="flex flex-wrap gap-1.5 text-xs text-zinc-500">
                    <span>{summary.unreadMessages === 0 ? 'tout est lu' : 'message' + (summary.unreadMessages > 1 ? 's' : '') + ' non lu' + (summary.unreadMessages > 1 ? 's' : '')}</span>
                  </span>
                </Link>
              ) : null}
            </div>
          </section>

          <section aria-labelledby="titre-reglages">
            <h2 id="titre-reglages" className="mb-3 text-lg font-semibold text-zinc-900">
              Réglages
            </h2>
            <Panel>
              <ul className="divide-y divide-zinc-100">
                {summary.settings.map((item) => (
                  <li key={item.table} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                    <Link href={item.href} className="rounded font-medium text-zinc-900 underline decoration-zinc-300 underline-offset-4 hover:decoration-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900">
                      {item.label}
                    </Link>
                    <CountChip value={item.pending} label="à publier" tone="pending" />
                  </li>
                ))}
              </ul>
            </Panel>
          </section>

          <section aria-labelledby="titre-activite">
            <h2 id="titre-activite" className="mb-3 text-lg font-semibold text-zinc-900">
              Dernières modifications
            </h2>
            <Panel>
              {changes.length === 0 ? (
                <p className="text-sm text-zinc-500">Aucune modification pour le moment.</p>
              ) : (
                <ul className="divide-y divide-zinc-100">
                  {changes.map((change) => (
                    <li key={`${change.table}-${change.title}-${change.updatedAt}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                      <Link
                        href={change.href}
                        className="min-w-0 [overflow-wrap:anywhere]"
                      >
                        <span className="font-medium text-zinc-900">{change.title}</span>
                        <span className="ml-2 text-sm text-zinc-500">{change.label}</span>
                      </Link>
                      <span className="text-sm text-zinc-500" title={formatDateTime(change.updatedAt) ?? undefined}>
                        {formatRelative(change.updatedAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </section>
        </div>
      ) : null}
    </>
  );
}
