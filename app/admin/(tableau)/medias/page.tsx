import CollectionPage, { type ListSource } from '@/components/admin/CollectionPage';

const LISTS: ListSource[] = [
  {
    table: 'images',
    label: 'Toutes les images',
    thumbnails: true,
    columns: [
      { key: 'width', label: 'Largeur' },
      { key: 'height', label: 'Hauteur' },
      { key: 'variants', label: 'Variantes' },
      { key: 'alt', label: 'Texte alternatif', wide: true },
      { key: 'focus', label: 'Recadrage', wide: true },
    ],
  },
];

export default function AdminMediasPage() {
  return (
    <CollectionPage
      title="Images"
      description="Images du site, conservées dans un espace privé. Les aperçus sont affichés par des adresses temporaires."
      lists={LISTS}
    />
  );
}
