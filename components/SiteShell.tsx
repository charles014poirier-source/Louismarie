import Header from '@/components/Header';
import Footer from '@/components/Footer';

// Coquille des pages publiques : en-tête de navigation, contenu, pied de page.
// L'espace d'administration a sa propre coquille, sans l'en-tête ni le pied de page du site.
export default function SiteShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      <main className="min-h-screen">{children}</main>
      <Footer />
    </>
  );
}
