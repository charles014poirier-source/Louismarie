// Adresse de la page d'une vidéo hébergée sur Vimeo ou YouTube : là où « Voir la bande-démo »
// conduit depuis l'accueil. L'identifiant vient du contenu (il s'édite dans l'administration) :
// un identifiant d'une autre forme ne donne aucun lien, et le bouton mène alors à la page qui
// montre la vidéo.
export function videoPageUrl(platform: 'vimeo' | 'youtube', videoId: string): string | null {
  if (platform === 'youtube') return /^[\w-]{11}$/.test(videoId) ? `https://www.youtube.com/watch?v=${videoId}` : null;
  return /^\d{1,20}$/.test(videoId) ? `https://vimeo.com/${videoId}` : null;
}
