import CollectionPage, { type ListSource } from '@/components/admin/CollectionPage';

const LISTS: ListSource[] = [
  {
    table: 'photos',
    label: 'Galerie',
    status: true,
    columns: [{ key: 'category', label: 'Catégorie' }],
  },
  {
    table: 'categories',
    label: 'Catégories',
    columns: [{ key: 'kind', label: 'Utilisée par' }, { key: 'slug', label: 'Identifiant' }],
  },
];

export default function AdminPhotosPage() {
  return (
    <CollectionPage
      title="Photos"
      description="Photos de la galerie, dans l’ordre d’affichage. Les catégories servent aux filtres de la page Photos et aux classements des films et du théâtre."
      lists={LISTS}
    />
  );
}
