'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { getAdminClient } from '@/lib/admin/client';
import { useAdminSession } from '@/lib/admin/session';
import { Button } from '@/components/admin/ui';

// Connexion à l'espace d'administration, par e-mail et mot de passe.
//
// Il n'y a pas de création de compte ici : les comptes sont créés à la main depuis le tableau
// de bord Supabase. L'inscription publique (« Allow new users to sign up ») doit y être
// désactivée, sinon quiconque peut créer un compte — sans rôle, il ne pourrait rien lire.

const INPUT =
  'w-full rounded-md border border-zinc-300 bg-white px-3 py-2.5 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:ring-offset-1';

const TEXT_BUTTON =
  'min-h-11 self-start rounded px-1 text-sm text-zinc-700 underline underline-offset-4 hover:text-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900';

type Mode = 'signin' | 'forgot';

export default function AdminLoginPage() {
  const { status, session, signIn } = useAdminSession();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('signin');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  // Page demandée avant la redirection, et raison de la redirection : lus dans l'adresse,
  // donc dans le navigateur seulement (site statique).
  const [target, setTarget] = useState('/admin');
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const next = params.get('next');
    // On ne redirige que vers une page de l'administration, jamais vers une adresse extérieure.
    if (next && next.startsWith('/admin')) setTarget(next);
    if (params.get('raison') === 'sans-role') {
      setNotice('Ce compte ne porte pas de rôle d’administration. Contactez la personne qui gère le projet Supabase.');
    }
  }, []);

  // Déjà connecté, avec un rôle : on entre.
  useEffect(() => {
    if (status === 'signed-in' && session?.role) router.replace(target);
  }, [status, session, target, router]);

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    const message = await signIn(String(data.get('email') ?? ''), String(data.get('password') ?? ''));
    setBusy(false);
    if (message) setError(message);
  }

  async function handleForgot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    const { error } = await getAdminClient().auth.resetPasswordForEmail(String(data.get('email') ?? ''), {
      redirectTo: `${window.location.origin}/admin/reinitialiser`,
    });
    setBusy(false);
    // Même réponse qu'il existe ou non un compte : on ne révèle rien.
    if (error) setError('Le lien n’a pas pu être envoyé. Vérifiez votre connexion, puis réessayez.');
    else setSent(true);
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <p className="mb-6 text-center text-sm text-zinc-500">Site de Louis-Marie Audubert</p>
        <section className="rounded-xl border border-zinc-200 bg-white p-6 sm:p-8">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">Administration</h1>
          <p className="mt-1 text-sm text-zinc-600">Espace réservé à la gestion du site.</p>

          {notice ? (
            <p role="alert" className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {notice}
            </p>
          ) : null}

          {mode === 'signin' ? (
            <form key="signin" onSubmit={handleSignIn} className="mt-6 flex flex-col gap-4">
              <div>
                <label htmlFor="email" className="mb-1 block text-sm font-medium text-zinc-700">
                  Adresse e-mail
                </label>
                <input id="email" name="email" type="email" autoComplete="username" required dir="auto" className={INPUT} />
              </div>
              <div>
                <label htmlFor="password" className="mb-1 block text-sm font-medium text-zinc-700">
                  Mot de passe
                </label>
                <input id="password" name="password" type="password" autoComplete="current-password" required className={INPUT} />
              </div>

              {error ? (
                <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
                  {error}
                </p>
              ) : null}

              <Button type="submit" disabled={busy} className="w-full">
                {busy ? 'Connexion…' : 'Se connecter'}
              </Button>
              <button
                type="button"
                onClick={() => {
                  setMode('forgot');
                  setError(null);
                }}
                className={TEXT_BUTTON}
              >
                Mot de passe oublié ?
              </button>
            </form>
          ) : (
            <form key="forgot" onSubmit={handleForgot} className="mt-6 flex flex-col gap-4">
              <p className="text-sm text-zinc-600">
                Indiquez votre adresse : vous recevrez un lien pour choisir un nouveau mot de passe.
              </p>
              <div>
                <label htmlFor="email-forgot" className="mb-1 block text-sm font-medium text-zinc-700">
                  Adresse e-mail
                </label>
                <input id="email-forgot" name="email" type="email" autoComplete="username" required dir="auto" className={INPUT} />
              </div>

              {error ? (
                <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
                  {error}
                </p>
              ) : null}
              {sent ? (
                <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                  Si un compte existe avec cette adresse, le lien vient d’être envoyé. Pensez à regarder dans les indésirables.
                </p>
              ) : null}

              <Button type="submit" disabled={busy} className="w-full">
                {busy ? 'Envoi…' : 'Envoyer le lien'}
              </Button>
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                  setSent(false);
                }}
                className={TEXT_BUTTON}
              >
                Retour à la connexion
              </button>
            </form>
          )}
        </section>

        <p className="mt-6 text-center text-sm">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center text-zinc-600 underline underline-offset-4 hover:text-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900"
          >
            Revenir au site public
          </Link>
        </p>
      </div>
    </main>
  );
}
