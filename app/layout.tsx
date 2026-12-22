import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import profile from '@/data/content';
import { pageMetadata, siteUrl } from '@/lib/site';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

// Titre et description de la page d'accueil.
const home = pageMetadata('/');

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: home.title,
    template: `%s — ${profile.name}`,
  },
  description: home.description,
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'fr_FR',
    url: '/',
    siteName: profile.name,
    title: home.title,
    description: home.description,
    images: [
      {
        url: '/og.jpg',
        width: 1200,
        height: 630,
        alt: profile.name,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: home.title,
    description: home.description,
    images: ['/og.jpg'],
  },
  robots: {
    index: true,
    follow: true,
  },
};

// Données structurées : aident les moteurs de recherche à identifier la personne publique.
const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'Person',
  name: profile.name,
  jobTitle: profile.roles,
  url: siteUrl,
  image: `${siteUrl}/og.jpg`,
  sameAs: profile.contact.socials.map((social) => social.url),
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr" className={`${inter.variable} font-sans`}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.cdnfonts.com/css/clash-display"
          rel="stylesheet"
        />
      </head>
      <body className="bg-background text-foreground antialiased">
        <script
          type="application/ld+json"
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
        />
        {/* La coquille du site (en-tête, pied de page) est portée par le groupe `(site)`. */}
        {children}
      </body>
    </html>
  );
}
