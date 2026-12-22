import CollectionPage, { type ListSource, type RecordSource } from '@/components/admin/CollectionPage';

const LISTS: ListSource[] = [
  {
    table: 'hero_images',
    label: 'Portraits du bandeau',
    status: true,
    columns: [{ key: 'focus', label: 'Point de recadrage' }],
  },
  {
    table: 'home_cards',
    label: 'Cartes de découverte',
    status: true,
    columns: [
      { key: 'subtitle', label: 'Sous-titre' },
      { key: 'link_label', label: 'Libellé du lien' },
      { key: 'link_url', label: 'Adresse' },
      { key: 'image_id', label: 'Image' },
    ],
  },
  {
    table: 'home_social_features',
    label: 'Encarts du bloc social',
    status: true,
    columns: [{ key: 'text', label: 'Texte', wide: true }],
  },
];

const RECORDS: RecordSource[] = [
  {
    table: 'home_social_block',
    label: 'Bloc du réseau social',
    fields: [
      { key: 'text', label: 'Texte' },
      { key: 'button_label', label: 'Libellé du bouton' },
      { key: 'social_link_id', label: 'Réseau mis en avant' },
      { key: 'background_image_id', label: 'Image de fond' },
    ],
  },
];

export default function AdminAccueilPage() {
  return (
    <CollectionPage
      title="Page d’accueil"
      description="Portraits du bandeau, cartes de découverte et bloc du réseau social, dans l’ordre d’affichage."
      lists={LISTS}
      records={RECORDS}
    />
  );
}
