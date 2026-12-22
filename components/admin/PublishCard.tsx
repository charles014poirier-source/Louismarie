'use client';

import { useEffect, useState } from 'react';
import { getAdminClient } from '@/lib/admin/client';
import { formatDateTime } from '@/lib/admin/format';
import { deployLabel } from '@/lib/admin/overview';
import { forgetPending, pendingPublicationId, requestPublish } from '@/lib/admin/publish';
import { permissions } from '@/lib/admin/roles';
import { useAdminSession } from '@/lib/admin/session';
import type { Row } from '@/lib/content/tables';
import { Button, Panel } from '@/components/admin/ui';
import { stall } from '@/lib/publication-contract.mjs';

type Tone = 'ok' | 'alert' | 'neutral';

const TONE_STYLES: Record<Tone, string> = {
  ok: 'bg-emerald-50 text-emerald-800',
  alert: 'bg-red-50 text-red-800',
  neutral: 'bg-zinc-100 text-zinc-700',
};

// Les trois identifiants du suivi, tels que la base les porte. Ils ne se confondent pas : la
// demande, l'exécution GitHub et le déploiement Cloudflare.
const TRACKING: { key: 'publication_id' | 'github_run_id' | 'cloudflare_deployment_id'; label: string }[] = [
  { key: 'publication_id', label: 'Publication demandée' },
  { key: 'github_run_id', label: 'Exécution GitHub' },
  { key: 'cloudflare_deployment_id', label: 'Déploiement Cloudflare' },
];

function tracking(siteState: Row<'site_state'> | null): { key: string; label: string; value: string }[] {
  return TRACKING.flatMap(({ key, label }) => {
    const value = siteState?.[key];
    return value ? [{ key, label, value }] : [];
  });
}

// Ce qu'une publication « en cours » depuis trop longtemps doit faire dire. Une demande
// expire d'elle-même ; une construction, jamais (contrat de la fonction `publish`).
const STALL_MESSAGES = {
  'requested-stale': 'Demandée il y a plus de 40 minutes sans avoir démarré : la demande a expiré. Relancer la publication.',
  'building-stale': 'En cours depuis plus de 40 minutes sans nouvelle : une construction ne se libère pas d’elle-même. Vérifier l’onglet Actions de GitHub et Cloudflare Pages avant toute récupération manuelle.',
} as const;

// État de la mise en ligne et demande de publication.
//
// Publier reconstruit tout le site : comptez quelques minutes. « 200 » de la fonction veut dire
// « demande enregistrée », pas « site en ligne » : l'état affiché est celui de la base, relu
// pendant toute la publication. L'état « Site à jour » n'est écrit qu'une fois le déploiement
// confirmé ; un build interrompu (contenu incomplet) laisse donc en place la dernière version
// qui fonctionne. La base écrit `failed`, jamais `failure`.
export function PublishCard({
  siteState,
  pendingTotal,
  onRequested,
}: {
  siteState: Row<'site_state'> | null;
  pendingTotal: number;
  onRequested: () => void;
}) {
  const { session } = useAdminSession();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: Tone; text: string } | null>(null);

  const canPublish = permissions(session?.role ?? null).publish;
  const status = siteState?.last_deploy_status ?? null;
  const tone: Tone = status === 'success' ? 'ok' : status === 'failed' ? 'alert' : 'neutral';
  const identifiers = tracking(siteState);
  const detail = status === 'failed' ? siteState?.last_deploy_detail : null;
  const stalled = stall(status, siteState?.publish_requested_at);
  // Une demande expirée (40 minutes) n'occupe plus la place : la base accepte une nouvelle
  // demande. Une construction, si : elle ne se libère pas d'elle-même.
  const inProgress = status === 'building' || (status === 'requested' && stalled !== 'requested-stale');

  // La demande en attente a abouti : un prochain clic repartira d'un nouvel identifiant.
  useEffect(() => {
    const waiting = pendingPublicationId();
    if (waiting && siteState?.publication_id === waiting && (status === 'success' || status === 'failed')) forgetPending();
  }, [siteState, status]);

  async function handlePublish() {
    setBusy(true);
    setFeedback(null);
    const outcome = await requestPublish(getAdminClient());
    setBusy(false);
    if (!outcome.ok) {
      setFeedback({ tone: 'alert', text: outcome.message });
      return;
    }
    setFeedback({ tone: 'ok', text: 'Publication demandée : comptez 2 à 4 minutes avant que le site soit à jour. Ne modifiez pas le contenu pendant ce temps, la publication serait annulée.' });
    onRequested();
  }

  const nothingToDo = pendingTotal === 0;
  const disabled = busy || inProgress || nothingToDo || !canPublish;

  return (
    <Panel title="Mise en ligne du site">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <dl className="flex flex-col gap-4 text-sm">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-zinc-500">État</dt>
            <dd className="mt-1">
              {status ? (
                <span className={`inline-flex rounded-full px-3 py-1 font-medium ${TONE_STYLES[tone]}`}>{deployLabel(status)}</span>
              ) : (
                <span className="text-zinc-500">État inconnu pour ce compte.</span>
              )}
            </dd>
            {detail ? <dd className="mt-2 max-w-xl text-zinc-700 [overflow-wrap:anywhere]">{detail}</dd> : null}
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-zinc-500">Modifications non publiées</dt>
            <dd className="mt-1 text-zinc-900">
              {nothingToDo ? 'Aucune : le site est à jour.' : `${pendingTotal} ligne${pendingTotal > 1 ? 's' : ''} à mettre en ligne.`}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-zinc-500">Dernière mise en ligne</dt>
            <dd className="mt-1 text-zinc-900">{formatDateTime(siteState?.last_published_at) ?? 'Jamais'}</dd>
          </div>
        </dl>

        <div className="flex flex-col gap-2 lg:w-72">
          <Button onClick={handlePublish} disabled={disabled} className="w-full">
            {busy ? 'Demande en cours…' : inProgress ? 'Publication en cours…' : nothingToDo ? 'Aucune modification à publier' : 'Publier les modifications'}
          </Button>
          <p className="text-xs leading-5 text-zinc-500">
            {!canPublish
              ? 'Le compte « lecture seule » ne peut pas publier le site.'
              : inProgress
                ? "L'état se met à jour de lui-même. Ne modifiez pas le contenu pendant ce temps."
                : 'La mise en ligne reconstruit le site : comptez 2 à 4 minutes.'}
          </p>
        </div>
      </div>

      {stalled !== 'none' ? (
        <p role="alert" className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {STALL_MESSAGES[stalled]}
        </p>
      ) : null}

      {feedback ? (
        <p role="status" className={`mt-4 rounded-md px-3 py-2 text-sm ${feedback.tone === 'alert' ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>
          {feedback.text}
        </p>
      ) : null}

      {identifiers.length > 0 ? (
        <details className="mt-4 rounded-md border border-zinc-200 px-3 py-2 text-sm">
          <summary className="cursor-pointer font-medium text-zinc-700">Suivi de la dernière publication</summary>
          <dl className="mt-3 flex flex-col gap-2">
            {identifiers.map((item) => (
              <div key={item.key} className="grid gap-1 sm:grid-cols-[12rem_1fr]">
                <dt className="text-zinc-500">{item.label}</dt>
                <dd className="font-mono text-xs leading-5 text-zinc-800 [overflow-wrap:anywhere]">{item.value}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
    </Panel>
  );
}
