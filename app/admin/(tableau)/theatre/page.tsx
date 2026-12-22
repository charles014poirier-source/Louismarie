import CollectionPage, { type ListSource } from '@/components/admin/CollectionPage';

const LISTS: ListSource[] = [
  {
    table: 'productions',
    label: 'Productions',
    status: true,
    columns: [
      { key: 'year_label', label: 'Années' },
      { key: 'category', label: 'Catégorie' },
      { key: 'role', label: 'Rôle', wide: true },
      { key: 'director', label: 'Mise en scène', wide: true },
      { key: 'venue', label: 'Lieu', wide: true },
      { key: 'company', label: 'Compagnie', wide: true },
    ],
    flag: { key: 'is_featured', label: 'À l’affiche' },
  },
];

export default function AdminTheatrePage() {
  return (
    <CollectionPage
      title="Théâtre"
      description="Toutes les productions. La mention « À l’affiche » fait apparaître un spectacle en haut de la page Théâtre."
      lists={LISTS}
    />
  );
}
