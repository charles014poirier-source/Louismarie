// Lecture de l'ensemble du contenu, pour le build et pour la vérification de son instantané.
//
// « Garantir la cohérence de l'instantané » : le build lit les tables une par une, donc pas
// dans une seule transaction. L'empreinte calculée ici décrit exactement l'état lu ; après le
// build, `scripts/verify-snapshot.ts` relit tout et compare. Un écart signifie qu'une
// modification a été enregistrée entre-temps : la publication s'arrête avant l'envoi.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PRIMARY_KEY, type TableName } from '@/lib/content/tables';
import { ROOT, listAll, type ScriptClient } from './supabase-script';

// Tables inutiles au site public : jamais lues. Les messages ne quittent pas la base.
export const SKIPPED_TABLES: TableName[] = ['messages', 'site_state'];

// L'empreinte et l'état lu restent sur la machine qui construit (hors de `out/`) : la fiche
// du build emporte l'empreinte, la vérification compare l'état.
const META_FILE = path.join(ROOT, 'data/snapshot-meta.json');
const RAW_FILE = path.join(ROOT, 'data/snapshot-raw.json');

export interface SnapshotMeta {
  snapshotHash: string;
  publicationId: string | null;
  rows: number;
  readAt: string;
}

export type RawTables = { [T in TableName]: unknown[] };
export type RawRow = Record<string, unknown>;

/** Lit toutes les tables utiles au site, dans un ordre fixe. */
export async function readContent(client: ScriptClient): Promise<RawTables> {
  const raw = {} as RawTables;
  for (const table of Object.keys(PRIMARY_KEY) as TableName[]) {
    raw[table] = SKIPPED_TABLES.includes(table) ? [] : await listAll(client, table);
  }
  return raw;
}

export function rowKey(row: RawRow): string {
  return String(row.id ?? row.slug ?? '');
}

// Clés triées, pour qu'une même ligne donne toujours le même texte, quel que soit l'ordre des
// colonnes de la réponse.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => [key, canonical(entry)]));
  }
  return value;
}

/**
 * Empreinte d'un état du contenu. Deux lectures de même empreinte décrivent le même état :
 * aucune modification n'a été enregistrée entre les deux.
 */
export function snapshotHash(raw: RawTables): string {
  const tables = Object.fromEntries(
    Object.entries(raw).map(([table, rows]) => [table, [...(rows as RawRow[])].sort((a, b) => rowKey(a).localeCompare(rowKey(b))).map(canonical)]),
  );
  return createHash('sha256').update(JSON.stringify(tables)).digest('hex');
}

/** Lignes qui diffèrent entre deux états : pour dire ce qui a changé, en clair. */
export function changedRows(before: RawTables, after: RawTables): string[] {
  const changes: string[] = [];
  for (const table of Object.keys(PRIMARY_KEY) as TableName[]) {
    const name = (row: RawRow) => String(row.title ?? row.label ?? row.slug ?? row.file_name ?? row.platform ?? rowKey(row)).slice(0, 60);
    const oldRows = new Map((before[table] as RawRow[]).map((row) => [rowKey(row), row]));
    const newRows = new Map((after[table] as RawRow[]).map((row) => [rowKey(row), row]));
    for (const [key, row] of newRows) {
      if (!oldRows.has(key)) changes.push(`${table} : ligne ajoutée (« ${name(row)} »)`);
      else if (JSON.stringify(canonical(oldRows.get(key))) !== JSON.stringify(canonical(row))) changes.push(`${table} : ligne modifiée (« ${name(row)} »)`);
    }
    for (const [key, row] of oldRows) if (!newRows.has(key)) changes.push(`${table} : ligne supprimée (« ${name(row)} »)`);
  }
  return changes;
}

/** Conserve l'empreinte et l'état lu, pour la fiche du build puis la vérification. */
export async function writeSnapshotMeta(raw: RawTables, publicationId: string | null): Promise<SnapshotMeta> {
  const meta: SnapshotMeta = {
    snapshotHash: snapshotHash(raw),
    publicationId,
    rows: Object.values(raw).reduce((sum, rows) => sum + rows.length, 0),
    readAt: new Date().toISOString(),
  };
  await writeFile(META_FILE, JSON.stringify(meta, null, 2) + '\n');
  await writeFile(RAW_FILE, JSON.stringify(raw));
  return meta;
}

export async function readSnapshotMeta(): Promise<SnapshotMeta | null> {
  try {
    return JSON.parse(await readFile(META_FILE, 'utf8')) as SnapshotMeta;
  } catch {
    return null;
  }
}

export async function readSnapshotRaw(): Promise<RawTables | null> {
  try {
    return JSON.parse(await readFile(RAW_FILE, 'utf8')) as RawTables;
  } catch {
    return null;
  }
}
