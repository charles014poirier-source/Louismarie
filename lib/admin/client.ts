import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase.generated';
import { createClient } from '@/utils/supabase/client';

// Un seul client Supabase par page, créé dans le navigateur seulement.
//
// Le site est un export statique : il n'y a ni serveur d'application ni middleware. La session
// vit donc dans les cookies du navigateur et n'est jamais lue par un serveur. L'écran de
// connexion et la redirection vers `/admin/login` sont une commodité ; la protection réelle
// des données est assurée par les politiques RLS de Supabase.

let instance: SupabaseClient<Database> | null = null;

export function getAdminClient(): SupabaseClient<Database> {
  if (!instance) instance = createClient() as unknown as SupabaseClient<Database>;
  return instance;
}
