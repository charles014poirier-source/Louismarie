import CollectionPage, { type ListSource, type RecordSource } from '@/components/admin/CollectionPage';

const RECORDS: RecordSource[] = [
  {
    table: 'site_settings',
    label: 'Réglages du site',
    fields: [
      { key: 'site_url', label: 'Adresse du site' },
      { key: 'default_title', label: 'Titre par défaut' },
      { key: 'default_description', label: 'Description par défaut' },
      { key: 'og_image_id', label: 'Image de partage' },
    ],
  },
];

const LISTS: ListSource[] = [
  {
    table: 'pages',
    label: 'Pages',
    columns: [
      { key: 'title', label: 'Titre', wide: true },
      { key: 'description', label: 'Description', wide: true },
    ],
  },
];

export default function AdminReferencementPage() {
  return (
    <CollectionPage
      title="Référencement"
      description="Titres et descriptions annoncés aux moteurs de recherche et aux réseaux sociaux, page par page."
      records={RECORDS}
      lists={LISTS}
    />
  );
}
