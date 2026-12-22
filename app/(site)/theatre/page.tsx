'use client';

import Image from 'next/image';
import PageHeader from '@/components/PageHeader';
import Section from '@/components/Section';
import Badge from '@/components/Badge';
import ScrollReveal from '@/components/ScrollReveal';
import profile from '@/data/content';

export default function TheatrePage() {
  return (
    <>
      <PageHeader
        title="Théâtre"
        description="Mises en scène et productions"
        breadcrumb={[{ label: 'Accueil', href: '/' }, { label: 'Théâtre', href: '/theatre' }]}
      />

      {/* En avant */}
      <Section>
        <div className="py-16 lg:py-24">
          <ScrollReveal>
            <h2 className="font-display text-3xl font-bold tracking-tight text-foreground lg:text-4xl">
              En avant
            </h2>
          </ScrollReveal>

          <div className="mt-12 grid gap-8 lg:grid-cols-2">
            {profile.theatre.highlights.map((highlight, index) => (
              <ScrollReveal key={highlight.id} delay={index * 100}>
                <article className="group overflow-hidden rounded-[2px] border border-white/5 transition-colors hover:border-lma-gold/30">
                  {/* L'affiche est présentée entière, sans recadrage ni assombrissement. */}
                  <div className="relative aspect-[3/4] bg-background-secondary">
                    <Image
                      src={highlight.image}
                      alt={`Affiche : ${highlight.title}`}
                      fill
                      className="object-contain p-6 transition-transform duration-700 group-hover:scale-[1.03]"
                      sizes="(max-width: 1024px) 100vw, 50vw"
                    />
                  </div>

                  <div className="p-6 lg:p-8">
                    <div>
                      <Badge variant="gold">{highlight.period}</Badge>
                    </div>
                    <h3 className="mt-4 font-display text-2xl font-bold text-foreground transition-colors group-hover:text-lma-gold">
                      {highlight.title}
                    </h3>
                    <p className="mt-2 text-sm font-medium text-foreground/90">
                      {highlight.role}
                    </p>
                    {highlight.director && highlight.director !== profile.name && (
                      <p className="mt-1 text-sm text-foreground/60">
                        Mise en scène&nbsp;: {highlight.director}
                      </p>
                    )}
                    <p className="mt-3 text-sm text-foreground/80">{highlight.venue}</p>
                    <p className="mt-1 text-xs uppercase tracking-wider text-foreground/60">
                      {highlight.company}
                    </p>
                  </div>
                </article>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </Section>

      {/* Productions */}
      <Section>
        <div className="py-16 lg:py-24">
          <ScrollReveal>
            <h2 className="font-display text-3xl font-bold tracking-tight text-foreground lg:text-4xl">
              Productions
            </h2>
          </ScrollReveal>

          <div className="mt-12 space-y-6">
            {profile.theatre.productions.map((production, index) => (
              <ScrollReveal key={production.id} delay={(index % 4) * 60}>
                <div className="border-l border-white/10 pl-6 transition-colors hover:border-lma-gold/50">
                  <div className="flex flex-col gap-2 lg:flex-row lg:items-baseline lg:gap-4">
                    <span className="font-display text-xl font-bold text-foreground lg:text-2xl">
                      {production.year}
                    </span>
                    {production.type && (
                      <span className="text-xs font-bold uppercase tracking-wider text-lma-gold">
                        {production.type}
                      </span>
                    )}
                  </div>

                  <h3 className="mt-2 font-display text-xl font-bold text-foreground lg:text-2xl">
                    {production.title}
                  </h3>

                  {production.role && (
                    <p className="mt-1 text-sm text-foreground/60">
                      Rôle&nbsp;: {production.role}
                    </p>
                  )}

                  {production.director && (
                    <p className="mt-1 text-sm text-foreground/60">
                      Mise en scène&nbsp;: {production.director}
                    </p>
                  )}

                  {production.venue && (
                    <p className="mt-1 text-sm text-foreground/80">
                      {production.venue}
                    </p>
                  )}

                  {production.company && (
                    <p className="text-sm text-foreground/60">
                      {production.company}
                    </p>
                  )}
                </div>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </Section>
    </>
  );
}
