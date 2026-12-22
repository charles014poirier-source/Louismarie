import CollectionPage, { type ListSource, type RecordSource } from '@/components/admin/CollectionPage';

const LISTS: ListSource[] = [
  {
    table: 'releases',
    label: 'Discographie',
    status: true,
    columns: [
      { key: 'release_type', label: 'Type' },
      { key: 'release_year', label: 'Année' },
      { key: 'genre', label: 'Genre' },
      { key: 'link_url', label: 'Lien d’écoute', wide: true },
    ],
  },
];

const RECORDS: RecordSource[] = [
  {
    table: 'music_settings',
    label: 'Textes de la page',
    fields: [
      { key: 'tagline', label: 'Slogan' },
      { key: 'intro', label: 'Introduction' },
      { key: 'hero_image_id', label: 'Image d’en-tête' },
    ],
  },
];

export default function AdminMusiquePage() {
  return (
    <CollectionPage
      title="Musique"
      description="Sorties de la discographie et textes de la page Musique. Les clips se gèrent avec les films et la bande démo."
      lists={LISTS}
      records={RECORDS}
    />
  );
}
