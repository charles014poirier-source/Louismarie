'use client';

import { useState } from 'react';
import { isContactEndpointConfigured, sendContactMessage } from '@/lib/contact';
import profile from '@/data/content';

type Status = 'idle' | 'sending' | 'sent' | 'error' | 'mail-client';

// Sans service de contact configuré, le formulaire ne prétend pas envoyer :
// il prépare le message dans le logiciel de messagerie du visiteur.
const hasContactService = isContactEndpointConfigured();

const inputStyles =
  'w-full rounded-[2px] border border-white/10 bg-lma-dark px-4 py-3 text-foreground transition-colors placeholder:text-foreground/30 focus:border-lma-gold focus:outline-none';
const labelStyles =
  'mb-2 block text-sm font-bold uppercase tracking-wider text-foreground/80';

export default function ContactForm() {
  const [status, setStatus] = useState<Status>('idle');

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);

    // Champ pot de miel : les robots le remplissent, les visiteurs ne le voient pas.
    if (data.get('company')) return;

    const payload = {
      name: String(data.get('name') ?? ''),
      email: String(data.get('email') ?? ''),
      message: String(data.get('message') ?? ''),
    };

    if (!hasContactService) {
      const subject = encodeURIComponent(`Message depuis le site : ${payload.name}`);
      const body = encodeURIComponent(`${payload.message}\n\n— ${payload.name} (${payload.email})`);
      window.location.href = `mailto:${profile.contact.email}?subject=${subject}&body=${body}`;
      setStatus('mail-client');
      return;
    }

    setStatus('sending');
    try {
      await sendContactMessage(payload);
      form.reset();
      setStatus('sent');
    } catch {
      setStatus('error');
    }
  };

  return (
    <div>
      <h3 className="mb-6 font-display text-2xl font-bold text-foreground lg:text-3xl">
        Envoyer un message
      </h3>

      {status === 'sent' ? (
        <div className="rounded-[2px] border border-lma-gold/30 bg-lma-gold/10 p-8 text-center" role="status">
          <svg className="mx-auto h-12 w-12 text-lma-gold" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <h4 className="mt-4 font-display text-xl font-bold text-foreground">
            Message envoyé
          </h4>
          <p className="mt-2 text-foreground/80">
            Merci. Nous vous répondrons dans les meilleurs délais.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label htmlFor="name" className={labelStyles}>
              Nom
            </label>
            <input
              type="text"
              id="name"
              name="name"
              required
              autoComplete="name"
              className={inputStyles}
              placeholder="Votre nom"
            />
          </div>

          <div>
            <label htmlFor="email" className={labelStyles}>
              E-mail
            </label>
            <input
              type="email"
              id="email"
              name="email"
              required
              autoComplete="email"
              className={inputStyles}
              placeholder="votre@email.com"
            />
          </div>

          <div>
            <label htmlFor="message" className={labelStyles}>
              Message
            </label>
            <textarea
              id="message"
              name="message"
              required
              rows={6}
              className={`${inputStyles} resize-none`}
              placeholder="Votre message…"
            />
          </div>

          {/* Pot de miel : hors écran et ignoré des lecteurs d'écran. */}
          <div className="hidden" aria-hidden="true">
            <label htmlFor="company">Entreprise</label>
            <input id="company" name="company" tabIndex={-1} autoComplete="off" />
          </div>

          <button
            type="submit"
            disabled={status === 'sending'}
            className="group relative w-full overflow-hidden rounded-full bg-lma-gold px-8 py-4 text-sm font-bold uppercase tracking-wider text-background transition-all hover:scale-105 hover:shadow-lg hover:shadow-lma-gold/30 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-lma-gold focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span className="relative z-10">
              {status === 'sending' ? 'Envoi en cours…' : 'Envoyer'}
            </span>
            <span className="absolute inset-0 -translate-x-full group-hover:translate-x-0 transition-transform duration-500" aria-hidden="true">
              <span className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent" />
            </span>
          </button>

          <div aria-live="polite">
            {status === 'error' && (
              <p role="alert" className="text-sm text-foreground/80">
                Le message n&apos;a pas pu être envoyé. Réessayez, ou écrivez directement à{' '}
                <a href={`mailto:${profile.contact.email}`} className="text-lma-gold underline underline-offset-4">
                  {profile.contact.email}
                </a>
                .
              </p>
            )}
            {!hasContactService && (
              <p className="text-sm text-foreground/60">
                Au clic sur Envoyer, votre application de messagerie s&apos;ouvre avec ce message prêt à partir.
                Vous pouvez aussi écrire directement à{' '}
                <a href={`mailto:${profile.contact.email}`} className="text-lma-gold underline underline-offset-4">
                  {profile.contact.email}
                </a>
                .
              </p>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
