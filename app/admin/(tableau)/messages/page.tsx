'use client';

import CollectionPage, { type ListSource } from '@/components/admin/CollectionPage';
import { permissions } from '@/lib/admin/roles';
import { useAdminSession } from '@/lib/admin/session';
import { Notice, PageTitle } from '@/components/admin/ui';

const LISTS: ListSource[] = [
  {
    table: 'messages',
    label: 'Messages reçus',
    latestFirst: true,
    columns: [
      { key: 'email', label: 'E-mail', wide: true },
      { key: 'message', label: 'Message', wide: true },
      { key: 'created_at', label: 'Reçu le' },
    ],
    flag: { key: 'is_read', label: 'Lu' },
  },
];

export default function AdminMessagesPage() {
  const { session } = useAdminSession();

  // Les messages ne sont lisibles que par l'administrateur ; la base l'impose aussi.
  if (!permissions(session?.role ?? null).readMessages) {
    return (
      <>
        <PageTitle title="Messages" description="Messages reçus par le formulaire de contact." />
        <Notice>Seul le compte administrateur peut lire les messages reçus.</Notice>
      </>
    );
  }

  return <CollectionPage title="Messages" description="Messages reçus par le formulaire de contact, du plus récent au plus ancien." lists={LISTS} />;
}
