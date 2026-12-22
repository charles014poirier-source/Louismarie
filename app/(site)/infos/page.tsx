'use client';

import Image from 'next/image';
import PageHeader from '@/components/PageHeader';
import Section from '@/components/Section';
import ContactForm from '@/components/ContactForm';
import ScrollReveal from '@/components/ScrollReveal';
import profile from '@/data/content';

export default function InfosPage() {
  return (
    <>
      <PageHeader
        title="Infos & Contact"
        description="Contact professionnel"
        breadcrumb={[{ label: 'Accueil', href: '/' }, { label: 'Infos', href: '/infos' }]}
      />

      {/* Contact */}
      <Section>
        <div className="py-16 lg:py-24">
          <ScrollReveal>
            <div className="mb-16 flex justify-center">
              <div className="relative aspect-square w-64 overflow-hidden rounded-full border-4 border-lma-gold/20 lg:w-80 shadow-2xl">
                <Image
                  src={profile.portraitImage}
                  alt={profile.name}
                  fill
                  className="object-cover object-center"
                  sizes="(max-width: 640px) 256px, 320px"
                />
              </div>
            </div>

            <div className="grid gap-12 lg:grid-cols-2">
              {/* Info */}
              <ScrollReveal delay={100}>
                <div>
                  <h2 className="font-display text-3xl font-bold tracking-tight text-foreground lg:text-4xl">
                    Contact professionnel
                  </h2>

                  <p className="mt-6 max-w-lg text-base text-foreground/80 lg:text-lg">
                    Pour toute demande professionnelle (cinéma, théâtre, musique, presse), merci d&apos;utiliser le formulaire ci-contre ou contacter directement par email.
                  </p>

                  <div className="mt-12 space-y-6">
                    {/* Email */}
                    <div>
                      <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-lma-gold">
                        Email direct
                      </h3>
                      <a
                        href={`mailto:${profile.contact.email}`}
                        className="text-lg text-foreground transition-colors hover:text-lma-gold lg:text-xl"
                      >
                        {profile.contact.email}
                      </a>
                    </div>

                    {/* Socials */}
                    <div>
                      <h3 className="mb-4 text-xs font-bold uppercase tracking-[0.2em] text-lma-gold">
                        Réseaux sociaux
                      </h3>
                      <div className="flex flex-wrap gap-3">
                        {profile.contact.socials.map((social) => (
                          <a
                            key={social.platform}
                            href={social.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-full border border-white/10 px-6 py-2 text-xs font-bold uppercase tracking-wider text-foreground/60 transition-all hover:border-lma-gold hover:text-lma-gold"
                          >
                            {social.platform}
                          </a>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </ScrollReveal>

              {/* Form */}
              <ScrollReveal delay={200}>
                <ContactForm />
              </ScrollReveal>
            </div>
          </ScrollReveal>
        </div>
      </Section>
    </>
  );
}
