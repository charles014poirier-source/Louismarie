'use client';

import { useState, type ReactNode } from 'react';
import { getAdminClient } from '@/lib/admin/client';
import { useAdminData } from '@/lib/admin/data';
import { formatDateTime } from '@/lib/admin/format';
import { deletionBlock, deleteRow, keyOf, swapOrder, updateRow, type Outcome } from '@/lib/admin/mutations';
import { MediaThumb, forgetMedia, type ImageRow } from '@/lib/admin/media';
import { rowTitle } from '@/lib/admin/overview';
import { permissions } from '@/lib/admin/roles';
import { useAdminSession } from '@/lib/admin/session';
import { specOf } from '@/lib/admin/schema';
import { MEDIA_BUCKET } from '@/lib/content/storage';
import type { TableName } from '@/lib/content/tables';
import { ConfirmDialog, RecordDialog } from '@/components/admin/Dialogs';
import { ImportImageDialog } from '@/components/admin/ImportImageDialog';
import { useToasts } from '@/components/admin/Toasts';
import { Button, EmptyState, ErrorPanel, Field, Loading, Notice, PageTitle, Panel, StatusBadge } from '@/components/admin/ui';

// Page de consultation et de gestion d'un ou plusieurs contenus : listes (tableau sur grand
// écran, fiche empilée sur petit) et fiches de réglage. Architecture commune à toutes les
// sections : chaque page ne fournit que sa description ; ce qui est modifiable, et comment,
// vient de `lib/admin/schema.ts`.

type AnyRow = Record<string, unknown>;

export interface Column {
  key: string;
  label: string;
  /** Colonnes longues, masquées sur petit écran. */
  wide?: boolean;
}

export interface ListSource {
  table: TableName;
  label: string;
  columns: Column[];
  /** Ajoute la colonne « Publié / Brouillon ». */
  status?: boolean;
  /** Mention booléenne affichée comme une étiquette (par exemple « À l'affiche »). */
  flag?: { key: string; label: string };
  /** Vignettes signées, pour la table `images`. */
  thumbnails?: boolean;
  /** Les plus récentes d'abord (par date de création), au lieu de l'ordre de tri. */
  latestFirst?: boolean;
}

export interface RecordSource {
  table: TableName;
  label: string;
  fields: { key: string; label: string; kind?: 'text' | 'list' }[];
}

export interface CollectionPageProps {
  title: string;
  description?: string;
  lists?: ListSource[];
  records?: RecordSource[];
  notice?: ReactNode;
}

// Valeurs techniques, affichées en clair. Une valeur inconnue est montrée telle quelle.
const LABELS: Record<string, string> = {
  film: 'Film',
  serie: 'Série',
  showreel: 'Bande démo',
  clip: 'Clip',
  album: 'Album',
  ep: 'EP',
  single: 'Single',
  live: 'Live',
  text: 'Texte',
  badges: 'Badges',
  theatre: 'Théâtre',
  photo: 'Photo',
  vimeo: 'Vimeo',
  youtube: 'YouTube',
  spotify: 'Spotify',
  soundcloud: 'SoundCloud',
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
};

function display(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non';
  if (Array.isArray(value)) return value.length ? value.map(display).join(', ') : '—';
  if (typeof value === 'number') return String(value);
  return LABELS[String(value)] ?? String(value);
}

// Les dates sont affichées en clair plutôt qu'au format technique de la base.
function displayCell(row: AnyRow, column: Column): string {
  const value = row[column.key];
  if (column.key.endsWith('_at') && typeof value === 'string') return formatDateTime(value) ?? '—';
  return display(value);
}

// Les listes s'affichent dans leur ordre de tri ; sans ordre, par intitulé.
// Les messages, eux, vont du plus récent au plus ancien.
function inOrder(rows: AnyRow[], latestFirst = false): AnyRow[] {
  const name = (row: AnyRow) => String(row.title ?? row.label ?? row.slug ?? row.file_name ?? row.id ?? '');
  return [...rows].sort((a, b) => {
    if (latestFirst) {
      return (Date.parse(String(b.created_at ?? '')) || 0) - (Date.parse(String(a.created_at ?? '')) || 0) || name(a).localeCompare(name(b), 'fr');
    }
    const orderA = typeof a.sort_order === 'number' ? a.sort_order : Number.MAX_SAFE_INTEGER;
    const orderB = typeof b.sort_order === 'number' ? b.sort_order : Number.MAX_SAFE_INTEGER;
    return orderA - orderB || name(a).localeCompare(name(b), 'fr');
  });
}

const ACTION =
  'inline-flex min-h-9 items-center justify-center rounded-md border border-zinc-300 bg-white px-2.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 disabled:cursor-not-allowed disabled:opacity-50';
const DANGER = 'border-red-200 text-red-800 hover:bg-red-50 focus-visible:outline-red-800';

type Editor = { table: TableName; row: AnyRow | null } | null;

// Actions d'une ligne : réorganiser, publier, modifier, supprimer. Une ligne encore utilisée
// n'est pas supprimable : la base la protège, et l'interface le dit avant.
function RowActions({ table, row, rows, onEdit, onDelete }: { table: TableName; row: AnyRow; rows: AnyRow[]; onEdit: (row: AnyRow) => void; onDelete: (row: AnyRow) => void }) {
  const { session } = useAdminSession();
  const { tables, refresh } = useAdminData();
  const { notify } = useToasts();
  const [busy, setBusy] = useState(false);
  const spec = specOf(table);
  const can = permissions(session?.role ?? null).edit && spec !== undefined && tables !== null;

  async function run(action: () => Promise<Outcome>, message: string) {
    setBusy(true);
    const result = await action();
    if (!result.ok) notify('error', result.message);
    else {
      await refresh([table]);
      notify('success', message);
    }
    setBusy(false);
  }

  if (!spec || !can || !tables) return null;
  const index = rows.indexOf(row);
  const above = index > 0 ? rows[index - 1] : null;
  const below = index < rows.length - 1 ? rows[index + 1] : null;
  const client = getAdminClient();
  const title = rowTitle(table, row);
  const used = spec.deletable ? deletionBlock(table, row, tables) : [];

  return (
    <span className="flex flex-wrap gap-1.5">
      {spec.ordering ? (
        <>
          <button
            type="button"
            className={ACTION}
            disabled={busy || !above}
            aria-label={`Monter « ${title} »`}
            onClick={() => run(() => swapOrder(client, table, row, above as AnyRow), 'Ordre mis à jour.')}
          >
            <span aria-hidden="true">↑</span> Monter
          </button>
          <button
            type="button"
            className={ACTION}
            disabled={busy || !below}
            aria-label={`Descendre « ${title} »`}
            onClick={() => run(() => swapOrder(client, table, row, below as AnyRow), 'Ordre mis à jour.')}
          >
            <span aria-hidden="true">↓</span> Descendre
          </button>
        </>
      ) : null}
      {spec.publishable ? (
        <button
          type="button"
          className={ACTION}
          disabled={busy}
          onClick={() =>
            run(
              () => updateRow(client, table, keyOf(table, row), { is_published: row.is_published === false }),
              row.is_published === false ? `État de « ${title} » : publié.` : `État de « ${title} » : brouillon.`,
            )
          }
        >
          {row.is_published === false ? 'Publier' : 'Passer en brouillon'}
        </button>
      ) : null}
      <button type="button" className={ACTION} disabled={busy} onClick={() => onEdit(row)}>
        Modifier
      </button>
      {spec.deletable ? (
        <button
          type="button"
          className={`${ACTION} ${DANGER}`}
          disabled={busy}
          onClick={() => onDelete(row)}
          title={used.length ? `Encore utilisée par : ${used.slice(0, 3).join(', ')}${used.length > 3 ? '…' : ''}` : undefined}
        >
          Supprimer
        </button>
      ) : null}
    </span>
  );
}

// Valeurs par défaut, stables d'un rendu à l'autre : une valeur par défaut recréée à chaque
// rendu ferait recharger la page sans fin.
const NO_LISTS: ListSource[] = [];
const NO_RECORDS: RecordSource[] = [];

export function CollectionPage({ title, description, lists = NO_LISTS, records = NO_RECORDS, notice }: CollectionPageProps) {
  const { status, message, tables, reload, refresh } = useAdminData();
  const { session } = useAdminSession();
  const { notify } = useToasts();
  const [editor, setEditor] = useState<Editor>(null);
  const [removal, setRemoval] = useState<{ table: TableName; row: AnyRow } | null>(null);
  const [importer, setImporter] = useState(false);
  const can = permissions(session?.role ?? null).edit;

  const rowsOf = (table: TableName) => (tables?.[table] ?? []) as unknown as AnyRow[];
  const categoryLabels = new Map(rowsOf('categories').map((row) => [row.id as string, row.label as string | null]));
  const imageNames = new Map(rowsOf('images').map((row) => [row.id as string, row.file_name as string | null]));

  function cell(row: AnyRow, column: Column): ReactNode {
    if (column.key === 'category') {
      const label = categoryLabels.get(row.category_id as string);
      return label ? display(label) : '—';
    }
    if (column.key.endsWith('image_id')) {
      const name = imageNames.get(row[column.key] as string);
      return name ? display(name) : '—';
    }
    return displayCell(row, column);
  }

  // Intitulé d'une ligne : son titre, ou le nom de l'image qu'elle montre.
  function titleOf(table: TableName, row: AnyRow): string {
    const shown = table === 'hero_images' ? imageNames.get(row.image_id as string) : undefined;
    return shown ?? rowTitle(table, row);
  }

  // Valeur d'une fiche : une image ou un réseau social est nommé plutôt que montré par son identifiant.
  function displayRecord(row: AnyRow, key: string): string {
    if (key.endsWith('image_id')) {
      const name = imageNames.get(row[key] as string);
      if (name) return name;
    }
    if (key === 'social_link_id') {
      const platform = rowsOf('social_links').find((link) => link.id === row[key])?.platform;
      if (platform) return display(platform);
    }
    return display(row[key]);
  }

  async function remove(): Promise<string | null> {
    if (!removal || !tables) return 'Suppression impossible pour le moment.';
    const { table, row } = removal;
    const used = deletionBlock(table, row, tables);
    if (used.length) return `Suppression impossible : cette ligne est encore utilisée par ${used.slice(0, 4).join(', ')}${used.length > 4 ? '…' : ''}.`;
    const key = keyOf(table, row);
    const result = await deleteRow(getAdminClient(), table, key);
    if (!result.ok) return result.message;
    const name = rowTitle(table, row);
    await refresh([table]);

    // Une image emporte ses fichiers : la ligne est supprimée, les objets du dossier suivent.
    // Si la médiathèque refuse, la liste est à jour et l'écart est dit, pas caché.
    if (table === 'images') {
      const folder = typeof row.storage_folder === 'string' ? row.storage_folder : '';
      const bucket = getAdminClient().storage.from(MEDIA_BUCKET);
      const listed = folder ? await bucket.list(folder, { limit: 100 }) : { data: null, error: null };
      const paths = (listed.data ?? []).map((object) => `${folder}/${object.name}`);
      const removed = paths.length ? await bucket.remove(paths) : { error: null };
      forgetMedia(String(key));
      if (listed.error || removed.error) {
        notify('error', `L’image « ${name} » a été retirée de la liste, mais ses fichiers n’ont pas pu être supprimés de la médiathèque : prévenir l’administrateur technique.`);
        setRemoval(null);
        return null;
      }
    }

    notify('success', `Suppression effectuée : « ${name} ».`);
    setRemoval(null);
    return null;
  }

  // Ce qu'une liste permet : ajouter, et agir sur chaque ligne. Une image ne se crée pas par
  // un formulaire : elle s'importe (fichier, compression, variantes).
  const editable = (table: TableName) => can && specOf(table) !== undefined && tables !== null;
  const addAction = (table: TableName) => {
    if (!editable(table) || specOf(table)?.singleton) return null;
    if (table === 'images') {
      return (
        <Button variant="secondary" onClick={() => setImporter(true)}>
          Ajouter une image
        </Button>
      );
    }
    return (
      <Button variant="secondary" onClick={() => setEditor({ table, row: null })}>
        Ajouter {specOf(table)?.singular}
      </Button>
    );
  };

  const removalBlocked = removal && tables ? deletionBlock(removal.table, removal.row, tables) : [];

  return (
    <>
      <PageTitle title={title} description={description} />
      {notice ? <Notice>{notice}</Notice> : null}

      {status === 'loading' ? <Loading /> : null}
      {status === 'error' ? <ErrorPanel message={message ?? 'Lecture impossible.'} onRetry={() => void reload()} /> : null}

      {status === 'ready' && tables ? (
        <div className="flex flex-col gap-6">
          {lists.map((item) => {
            const rows = inOrder(rowsOf(item.table), item.latestFirst);
            const actions = editable(item.table);
            return (
              <Panel key={item.table} title={item.label} count={rows.length} actions={addAction(item.table)}>
                {rows.length === 0 ? (
                  <EmptyState message="Aucune ligne pour le moment." />
                ) : (
                  <>
                    {/* Grand écran : tableau. */}
                    <div className="hidden md:block">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-zinc-200 text-xs font-medium uppercase tracking-wide text-zinc-500">
                            <th scope="col" className="py-2 pr-4">Intitulé</th>
                            {item.columns.map((column) => (
                              <th scope="col" key={column.key} className="py-2 pr-4 font-medium">{column.label}</th>
                            ))}
                            {item.flag ? <th scope="col" className="py-2 pr-4 font-medium">{item.flag.label}</th> : null}
                            {item.status ? <th scope="col" className="py-2 font-medium">État</th> : null}
                            {actions ? <th scope="col" className="py-2 font-medium">Actions</th> : null}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100">
                          {rows.map((row) => (
                            <tr key={String(row.id ?? row.slug)} className="align-top">
                              <th scope="row" className="py-3 pr-4 font-medium text-zinc-900 [overflow-wrap:anywhere]">
                                <span className="flex items-center gap-3">
                                  {item.thumbnails ? <MediaThumb image={row as unknown as ImageRow} size={48} /> : null}
                                  {titleOf(item.table, row)}
                                </span>
                              </th>
                              {item.columns.map((column) => (
                                <td key={column.key} className="py-3 pr-4 text-zinc-700 [overflow-wrap:anywhere]">{cell(row, column)}</td>
                              ))}
                              {item.flag ? (
                                <td className="py-3 pr-4">
                                  {row[item.flag.key] === true ? (
                                    <span className="inline-flex whitespace-nowrap rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-800">{item.flag.label}</span>
                                  ) : (
                                    <span className="text-zinc-400">—</span>
                                  )}
                                </td>
                              ) : null}
                              {item.status ? (
                                <td className="py-3"><StatusBadge published={row.is_published === true} /></td>
                              ) : null}
                              {actions ? (
                                <td className="py-3">
                                  <RowActions table={item.table} row={row} rows={rows} onEdit={(target) => setEditor({ table: item.table, row: target })} onDelete={(target) => setRemoval({ table: item.table, row: target })} />
                                </td>
                              ) : null}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Petit écran : fiches empilées. */}
                    <ul className="divide-y divide-zinc-100 md:hidden">
                      {rows.map((row) => (
                        <li key={String(row.id ?? row.slug)} className="py-3 first:pt-0 last:pb-0">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              {item.thumbnails ? <MediaThumb image={row as unknown as ImageRow} size={48} /> : null}
                              <p className="min-w-0 font-medium text-zinc-900 [overflow-wrap:anywhere]">{titleOf(item.table, row)}</p>
                            </div>
                            {item.status ? <StatusBadge published={row.is_published === true} /> : null}
                          </div>
                          <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                            {item.columns.map((column) => (
                              <div key={column.key} className="min-w-0">
                                <dt className="sr-only">{column.label}</dt>
                                <dd className="text-zinc-600 [overflow-wrap:anywhere]">
                                  <span className="text-zinc-400">{column.label} : </span>
                                  {cell(row, column)}
                                </dd>
                              </div>
                            ))}
                            {item.flag && row[item.flag.key] === true ? <dd className="text-sky-700">{item.flag.label}</dd> : null}
                          </dl>
                          {actions ? (
                            <div className="mt-3">
                              <RowActions table={item.table} row={row} rows={rows} onEdit={(target) => setEditor({ table: item.table, row: target })} onDelete={(target) => setRemoval({ table: item.table, row: target })} />
                            </div>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </Panel>
            );
          })}

          {records.map((item) => {
            const row = rowsOf(item.table)[0];
            const spec = specOf(item.table);
            return (
              <Panel
                key={item.table}
                title={item.label}
                actions={
                  can && spec ? (
                    <Button variant="secondary" onClick={() => setEditor({ table: item.table, row: row ?? null })}>
                      {row ? 'Modifier' : `Ajouter ${spec.singular}`}
                    </Button>
                  ) : null
                }
              >
                {!row ? (
                  <EmptyState message="Aucun réglage enregistré pour le moment." />
                ) : (
                  <dl>
                    {item.fields.map((field) => (
                      <Field key={field.key} label={field.label}>
                        {field.kind === 'list' && Array.isArray(row[field.key])
                          ? (row[field.key] as unknown[]).length > 0
                            ? (row[field.key] as unknown[]).map((value, index) => (
                                <span key={index} className="mb-1 mr-2 inline-block rounded-md bg-zinc-100 px-2 py-0.5">{display(value)}</span>
                              ))
                            : '—'
                          : displayRecord(row, field.key)}
                      </Field>
                    ))}
                  </dl>
                )}
              </Panel>
            );
          })}
        </div>
      ) : null}

      {editor && specOf(editor.table) ? <RecordDialog table={editor.table} row={editor.row} onClose={() => setEditor(null)} /> : null}
      {importer ? <ImportImageDialog onClose={() => setImporter(false)} /> : null}

      {removal ? (
        <ConfirmDialog title="Confirmer la suppression" onClose={() => setRemoval(null)} onConfirm={remove} confirmDisabled={removalBlocked.length > 0}>
          <p>
            Supprimer définitivement « {rowTitle(removal.table, removal.row)} » ? Cette action ne peut pas être annulée.
          </p>
          {removalBlocked.length ? (
            <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-amber-900">
              Suppression impossible : cette ligne est encore utilisée par {removalBlocked.slice(0, 6).join(', ')}
              {removalBlocked.length > 6 ? '…' : ''}. Retirez d'abord ces usages.
            </p>
          ) : removal.table === 'images' ? (
            <p className="mt-3 text-zinc-500">L’image et ses fichiers seront retirés de la médiathèque.</p>
          ) : null}
        </ConfirmDialog>
      ) : null}
    </>
  );
}

export default CollectionPage;
