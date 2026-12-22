import CollectionPage, { type ListSource } from '@/components/admin/CollectionPage';

const LISTS: ListSource[] = [
  {
    table: 'films',
    label: 'Filmographie',
    status: true,
    columns: [
      { key: 'year', label: 'Année' },
      { key: 'work_type', label: 'Type' },
      { key: 'category', label: 'Catégorie' },
      { key: 'role', label: 'Rôle', wide: true },
      { key: 'director', label: 'Réalisateur', wide: true },
      { key: 'production', label: 'Production', wide: true },
    ],
  },
  {
    table: 'videos',
    label: 'Bande démo et clips',
    status: true,
    columns: [
      { key: 'kind', label: 'Type' },
      { key: 'platform', label: 'Plateforme' },
      { key: 'year', label: 'Année' },
      { key: 'video_id', label: 'Identifiant de la vidéo' },
    ],
  },
];

export default function AdminCinemaPage() {
  return (
    <CollectionPage
      title="Films et séries"
      description="Filmographie de la page Cinéma, affichée dans l’ordre ci-dessous. Une seule bande démo peut être publiée à la fois."
      lists={LISTS}
    />
  );
}
