'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { NAV_ITEMS, type NavItem } from '@/lib/admin/navigation';
import { ROLE_LABEL } from '@/lib/admin/roles';
import { useAdminSession } from '@/lib/admin/session';

// Coquille de l'espace d'administration.
//
// Grands écrans : colonne latérale fixe et barre supérieure. Petits écrans : barre supérieure
// avec bouton « Menu », qui ouvre un tiroir par-dessus la page. Les cibles tactiles font au
// moins 44 px de haut.

// Les liens occupent au moins 44 px de haut : cibles faciles à toucher.
const LINK_STYLES =
  'inline-flex min-h-11 items-center rounded-md px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900';

function IconMenu() {
  return (
    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
    </svg>
  );
}

function IconClose() {
  return (
    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
    </svg>
  );
}

const MENU_BUTTON_STYLES =
  'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900';

function Navigation({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Navigation de l'administration" className="flex flex-col gap-1 p-3">
      {items.map((item) => {
        const current = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={current ? 'page' : undefined}
            className={`${LINK_STYLES} ${current ? 'bg-zinc-900 text-white' : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900'}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

// Compte, rôle et liens utiles : en bas de la colonne latérale, et dans le tiroir.
function AccountMenu({ onNavigate }: { onNavigate?: () => void }) {
  const { session, signOut } = useAdminSession();
  const router = useRouter();
  const role = session?.role ?? null;

  async function handleSignOut() {
    await signOut();
    router.replace('/admin/login');
  }

  return (
    <div className="flex flex-col gap-2 border-t border-zinc-200 p-4">
      <p className="truncate text-sm font-medium text-zinc-900">{session?.user.email}</p>
      {role ? <p className="text-xs text-zinc-500">{ROLE_LABEL[role]}</p> : null}
      <Link href="/" onClick={onNavigate} className={`${LINK_STYLES} -ml-3 text-zinc-700 hover:bg-zinc-100`}>
        Voir le site public
      </Link>
      <button
        type="button"
        onClick={handleSignOut}
        className={`${LINK_STYLES} -ml-3 text-left text-zinc-700 hover:bg-zinc-100`}
      >
        Se déconnecter
      </button>
    </div>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const { session, signOut } = useAdminSession();
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  const role = session?.role ?? null;
  const items = NAV_ITEMS.filter((item) => !item.adminOnly || role === 'admin');
  const current = items.find((item) => item.href === pathname);

  // Le tiroir se referme après une navigation.
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // Tiroir ouvert : la page derrière ne défile pas, et Échap le referme.
  useEffect(() => {
    if (!menuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  async function handleSignOut() {
    await signOut();
    router.replace('/admin/login');
  }

  return (
    <div className="min-h-dvh bg-zinc-100">
      <a
        href="#contenu-admin"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-zinc-900 focus:px-4 focus:py-2 focus:text-sm focus:text-white"
      >
        Aller au contenu
      </a>

      {/* Barre supérieure — petits écrans */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-zinc-200 bg-white px-3 lg:hidden">
        <button
          type="button"
          aria-expanded={menuOpen}
          aria-controls="menu-admin"
          aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
          onClick={() => setMenuOpen((open) => !open)}
          className={MENU_BUTTON_STYLES}
        >
          {menuOpen ? <IconClose /> : <IconMenu />}
        </button>
        <Link href="/admin" className="rounded-md px-2 py-1 text-sm font-semibold text-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900">
          Administration
        </Link>
        <span className="ml-auto truncate pl-2 text-sm text-zinc-500">{current ? current.label : ''}</span>
      </header>

      {/* Tiroir — petits écrans */}
      {menuOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Fermer le menu"
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 cursor-default bg-zinc-900/50"
          />
          <div role="dialog" aria-modal="true" aria-label="Menu de l'administration" className="absolute inset-y-0 left-0 flex w-80 max-w-[85vw] flex-col overflow-y-auto bg-white shadow-xl">
            <div className="flex h-14 items-center justify-between gap-2 border-b border-zinc-200 px-3">
              <p className="px-2 text-sm font-semibold text-zinc-900">Administration</p>
              <button type="button" aria-label="Fermer le menu" onClick={() => setMenuOpen(false)} className={MENU_BUTTON_STYLES}>
                <IconClose />
              </button>
            </div>
            <div id="menu-admin" className="flex-1">
              <Navigation items={items} onNavigate={() => setMenuOpen(false)} />
            </div>
            <AccountMenu onNavigate={() => setMenuOpen(false)} />
          </div>
        </div>
      ) : null}

      {/* Colonne latérale — grands écrans */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-zinc-200 bg-white lg:flex">
        <div className="flex h-14 shrink-0 items-center border-b border-zinc-200 px-5">
          <Link href="/admin" className="text-sm font-semibold text-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900">
            Administration
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto">
          <Navigation items={items} />
        </div>
        <AccountMenu />
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 hidden h-14 items-center justify-between gap-4 border-b border-zinc-200 bg-white px-6 lg:flex">
          <p className="truncate text-sm text-zinc-500">{current ? current.description : ''}</p>
          <div className="flex shrink-0 items-center gap-3 text-sm">
            <span className="text-zinc-600">{session?.user.email}</span>
            {role ? <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700">{ROLE_LABEL[role]}</span> : null}
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-9 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900"
            >
              Se déconnecter
            </button>
          </div>
        </header>
        <main id="contenu-admin" tabIndex={-1} className="mx-auto w-full max-w-6xl px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-10">
          {children}
        </main>
      </div>
    </div>
  );
}
