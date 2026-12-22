import CollectionPage, { type ListSource, type RecordSource } from '@/components/admin/CollectionPage';

const RECORDS: RecordSource[] = [
  {
    table: 'site_profile',
    label: 'Identité et coordonnées',
    fields: [
      { key: 'name', label: 'Nom' },
      { key: 'roles', label: 'Métiers', kind: 'list' },
      { key: 'contact_email', label: 'Adresse e-mail de contact' },
      { key: 'bio_short', label: 'Biographie courte' },
      { key: 'bio_presentation', label: 'Présentation' },
      { key: 'bio_image_id', label: 'Photo de la biographie' },
      { key: 'portrait_image_id', label: 'Portrait de la page Infos' },
    ],
  },
];

const LISTS: ListSource[] = [
  {
    table: 'profile_key_info',
    label: 'Informations clés',
    status: true,
    columns: [
      { key: 'display', label: 'Affichage' },
      { key: 'items', label: 'Contenu', wide: true },
    ],
  },
  {
    table: 'social_links',
    label: 'Réseaux sociaux',
    status: true,
    columns: [
      { key: 'label', label: 'Nom affiché' },
      { key: 'url', label: 'Adresse', wide: true },
    ],
  },
];

export default function AdminProfilPage() {
  return (
    <CollectionPage
      title="Mes informations"
      description="Ce qui apparaît sur l’accueil, dans le pied de page et sur la page Infos."
      records={RECORDS}
      lists={LISTS}
    />
  );
}
