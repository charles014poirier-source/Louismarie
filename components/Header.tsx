'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import profile from '@/data/content';

const navigation = [
  { name: 'Photos', href: '/photos' },
  { name: 'Cinéma', href: '/cinema' },
  { name: 'Théâtre', href: '/theatre' },
  { name: 'Musique', href: '/musique' },
];

export default function Header() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Menu mobile ouvert : Échap le ferme et la page ne défile plus derrière.
  useEffect(() => {
    if (!mobileMenuOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileMenuOpen]);

  // On repasse sur un écran large : le menu mobile n'a plus lieu d'être.
  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const handleChange = () => {
      if (mediaQuery.matches) setMobileMenuOpen(false);
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-md border-b border-white/5">
        <nav aria-label="Navigation principale" className="mx-auto flex h-24 max-w-7xl items-center justify-between px-6 lg:px-8">
          {/* Brand */}
          <Link
            href="/"
            className="font-display text-xl font-bold text-foreground transition-colors hover:text-lma-gold"
          >
            {profile.name}
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden lg:flex lg:gap-x-10">
            {navigation.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={`text-sm font-bold uppercase tracking-wider transition-colors ${
                    isActive ? 'text-lma-gold' : 'text-foreground/60 hover:text-foreground'
                  }`}
                >
                  {item.name}
                </Link>
              );
            })}
          </div>

          {/* Contact Button */}
          <div className="hidden lg:flex">
            <Link
              href="/infos"
              className="group relative overflow-hidden rounded-full border border-lma-gold/50 px-6 py-2 text-sm font-bold uppercase tracking-wider text-lma-gold transition-all hover:border-lma-gold hover:shadow-lg hover:shadow-lma-gold/40"
            >
              <span className="relative z-10">
                Contact
              </span>
              <div className="absolute inset-0 -translate-x-full group-hover:translate-x-0 transition-transform duration-500">
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-lma-gold/30 to-transparent" />
              </div>
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-lma-gold/20 to-lma-gold/20 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
            </Link>
          </div>

          {/* Mobile menu button */}
          <button
            type="button"
            className="lg:hidden text-foreground"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label={mobileMenuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="menu-mobile"
          >
            <svg
              className="h-6 w-6"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="1.5"
              stroke="currentColor"
              aria-hidden="true"
            >
              {mobileMenuOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
              )}
            </svg>
          </button>
        </nav>
      </header>

      {/* Mobile menu */}
      {mobileMenuOpen && (
        <div id="menu-mobile" className="fixed inset-0 z-40 lg:hidden">
          <nav
            aria-label="Navigation mobile"
            className="fixed inset-y-0 right-0 w-full overflow-y-auto bg-background px-6 py-24 sm:max-w-sm sm:ring-1 sm:ring-white/10"
          >
            <div className="flex flex-col gap-8">
              {navigation.map((item) => {
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`text-2xl font-display font-bold uppercase tracking-tight transition-colors ${
                      isActive ? 'text-lma-gold' : 'text-foreground/60 hover:text-foreground'
                    }`}
                  >
                    {item.name}
                  </Link>
                );
              })}
              <Link
                href="/infos"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center text-2xl font-display font-bold uppercase tracking-tight text-lma-gold"
              >
                <span>Contact</span>
              </Link>
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
