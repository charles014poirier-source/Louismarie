// Lecture complète d'une table, avec contrôle de complétude.
//
// Sans pagination, une réponse serait coupée en silence au plafond du service (1 000 lignes
// par défaut) : l'appelant croirait avoir tout reçu. On compte donc à part, on lit par pages,
// et l'on exige que le total lu égale le total annoncé.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase.generated';
import { PRIMARY_KEY, type Row, type TableName } from '@/lib/content/tables';

export type TypedClient = SupabaseClient<Database>;

// Nombre de lignes demandées par page.
const PAGE_SIZE = 500;

export async function listAllRows<T extends TableName>(client: TypedClient, table: T): Promise<Row<T>[]> {
  const key = PRIMARY_KEY[table];

  const countQuery = await client.from(table).select(key, { count: 'exact', head: true });
  if (countQuery.error) throw new Error(`${table} : lecture refusée (${countQuery.error.message}).`);
  const total = countQuery.count;
  if (total === null) throw new Error(`${table} : le service n'a pas renvoyé le nombre de lignes.`);

  const rows: Row<T>[] = [];
  for (let from = 0; from < total; from += PAGE_SIZE) {
    const page = await client.from(table).select('*').order(key).range(from, from + PAGE_SIZE - 1);
    if (page.error) throw new Error(`${table} : lecture refusée (${page.error.message}).`);
    rows.push(...(page.data as unknown as Row<T>[]));
  }

  if (rows.length !== total) {
    throw new Error(`${table} : récupération incomplète (${rows.length} lignes lues pour ${total} attendues).`);
  }
  return rows;
}
