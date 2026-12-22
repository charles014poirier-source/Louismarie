'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { getAdminClient } from '@/lib/admin/client';
import { useAdminSession } from '@/lib/admin/session';
import { Button } from '@/components/admin/ui';

// Choix d'un nouveau mot de passe, depuis le lien reçu par e-mail.
//
// Ce lien ouvre une session de réinitialisation : le SDK la lit dans l'adresse de la page à
// l'arrivée, sans serveur. Tant qu'elle n'est pas ouverte, la page n'affiche rien d'autre
// qu'une consigne.

const INPUT =
  'w-full rounded-md border border-zinc-300 bg-white px-3 py-2.5 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:ring-offset-1';

const MIN_LENGTH = 12;

export default function AdminResetPage() {
  const { status } = useAdminSession();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get('password') ?? '');
    const confirmation = String(data.get('confirmation') ?? '');

    if (password.length < MIN_LENGTH) {
      setError(`Choisissez au moins ${MIN_LENGTH} caractères.`);
      return;
    }
    if (password !== confirmation) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }

    setBusy(true);
    setError(null);
    const { error } = await getAdminClient().auth.updateUser({ password });
    setBusy(false);
    if (error) {
      setError('Le mot de passe n’a pas pu être enregistré. Demandez un nouveau lien depuis la page de connexion.');
      return;
    }
    router.replace('/admin');
  }

  const ready = status === 'signed-in';

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <section className="rounded-xl border border-zinc-200 bg-white p-6 sm:p-8">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">Nouveau mot de passe</h1>

          {status === 'checking' ? (
            <p role="status" className="mt-4 text-sm text-zinc-500">
              Ouverture du lien…
            </p>
          ) : null}

          {ready ? (
            <form key="reset" onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
              <div>
                <label htmlFor="password" className="mb-1 block text-sm font-medium text-zinc-700">
                  Nouveau mot de passe
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={MIN_LENGTH}
                  required
                  aria-describedby="password-hint"
                  className={INPUT}
                />
                <p id="password-hint" className="mt-1 text-xs text-zinc-500">
                  Au moins {MIN_LENGTH} caractères.
                </p>
              </div>
              <div>
                <label htmlFor="confirmation" className="mb-1 block text-sm font-medium text-zinc-700">
                  Ressaisir le mot de passe
                </label>
                <input id="confirmation" name="confirmation" type="password" autoComplete="new-password" minLength={MIN_LENGTH} required className={INPUT} />
              </div>

              {error ? (
                <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
                  {error}
                </p>
              ) : null}

              <Button type="submit" disabled={busy} className="w-full">
                {busy ? 'Enregistrement…' : 'Enregistrer le mot de passe'}
              </Button>
            </form>
          ) : null}

          {status === 'signed-out' ? (
            <div className="mt-4 text-sm text-zinc-600">
              <p>Ce lien est invalide ou a expiré.</p>
              <Link href="/admin/login" className="mt-2 inline-block text-zinc-700 underline underline-offset-4 hover:text-zinc-900">
                Demander un nouveau lien
              </Link>
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
