// Sections de l'espace d'administration. Chaque entrée correspond à une page `app/admin/…`.

export interface NavItem {
  href: string;
  label: string;
  description: string;
  /** Réservé à l'administrateur (le compte « publisher » ne le voit pas). */
  adminOnly?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { href: '/admin', label: 'Tableau de bord', description: 'État du site et dernières modifications.' },
  { href: '/admin/profil', label: 'Mes informations', description: 'Nom, biographie, coordonnées, informations clés et réseaux.' },
  { href: '/admin/accueil', label: "Page d'accueil", description: 'Portraits du bandeau, cartes de découverte et bloc du réseau social.' },
  { href: '/admin/cinema', label: 'Films et séries', description: 'Filmographie, affiches et bande démo.' },
  { href: '/admin/theatre', label: 'Théâtre', description: 'Productions et spectacles à l’affiche.' },
  { href: '/admin/musique', label: 'Musique', description: 'Sorties, clips et textes de la page.' },
  { href: '/admin/photos', label: 'Photos', description: 'Galerie et catégories.' },
  { href: '/admin/referencement', label: 'Référencement', description: 'Titres et descriptions affichés par les moteurs de recherche.' },
  { href: '/admin/medias', label: 'Images', description: 'Toutes les images du site.' },
  { href: '/admin/messages', label: 'Messages', description: 'Messages reçus par le formulaire de contact.', adminOnly: true },
];
