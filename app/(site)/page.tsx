'use client';

import Link from 'next/link';
import Image from 'next/image';
import Section from '@/components/Section';
import Badge from '@/components/Badge';
import ScrollReveal, { type AnimationType } from '@/components/ScrollReveal';
import ParallaxHero from '@/components/ParallaxHero';
import { PortfolioGallery } from '@/components/PortfolioGallery';
import profile from '@/data/content';

// Rythme d'apparition des blocs « Informations clés » : il se répète au-delà de quatre blocs.
const KEY_INFO_STYLES: { animation: AnimationType; badges: 'outline' | 'default' }[] = [
  { animation: 'fade-left', badges: 'default' },
  { animation: 'fade-right', badges: 'outline' },
  { animation: 'scale-up', badges: 'default' },
  { animation: 'rotate-in', badges: 'default' },
];

const CARD_ANIMATIONS: AnimationType[] = ['zoom-in', 'rotate-in', 'blur-in'];

// Encarts du bloc Facebook : un pictogramme et un rythme d'apparition par position.
const FEATURE_STYLES: { animation: AnimationType; icon: React.ReactNode }[] = [
  {
    animation: 'fade-left',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" />
      </svg>
    ),
  },
  {
    animation: 'fade-up',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.182 15.182a4.5 4.5 0 01-6.364 0M21 12a9 9 0 11-18 0 9 9 0 0118 0zM9.75 9.75c0 .414-.168.75-.375.75S9 10.164 9 9.75 9.168 9 9.375 9s.375.336.375.75zm-.375 0h.008v.015h-.008V9.75zm5.625 0c0 .414-.168.75-.375.75s-.375-.336-.375-.75.168-.75.375-.75.375.336.375.75zm-.375 0h.008v.015h-.008V9.75z" />
      </svg>
    ),
  },
  {
    animation: 'fade-right',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0zM18.75 10.5h.008v.008h-.008V10.5z" />
      </svg>
    ),
  },
];

// Pictogramme du réseau social mis en avant.
const SOCIAL_ICON = (
  <svg className="h-12 w-12 text-lma-gold" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
  </svg>
);

const SOCIAL_BUTTON_ICON = (
  <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
  </svg>
);

// Réseau social mis en avant dans le bloc « Chroniques » : son nom sert de titre, son adresse de lien.
const { social } = profile.home;
const featuredSocial = social
  ? profile.contact.socials.find((link) => link.platform === social.socialPlatform)
  : undefined;

export default function Home() {
  return (
    <>
      {/* Hero Section */}
      <ParallaxHero />

      {/* Bio Section */}
      <Section className="bg-background relative z-20">
        <div className="py-16 lg:py-24">
          <div className="mx-auto max-w-6xl">
            <ScrollReveal animation="fade-right">
              <div className="grid gap-12 lg:grid-cols-[1fr,300px] lg:gap-16 items-start">
                <div>
                  <h2 className="font-display text-3xl font-bold tracking-tight text-foreground lg:text-4xl">
                    Biographie
                  </h2>

                  <p className="mt-6 text-base leading-relaxed text-foreground/80 lg:text-lg">
                    {profile.bio.short}
                  </p>

                  <p className="mt-4 text-base leading-relaxed text-foreground/80 lg:text-lg">
                    {profile.bio.presentation}
                  </p>
                </div>

                {/* Photo */}
                <ScrollReveal animation="zoom-in" delay={200}>
                  <div className="relative aspect-[3/4] overflow-hidden rounded-[2px] border border-white/10 shadow-2xl mx-auto lg:mx-0 w-full max-w-[280px]">
                    <Image
                      src={profile.bioImage}
                      alt={profile.name}
                      fill
                      className="object-cover object-center-top"
                      sizes="(max-width: 1024px) 280px, 300px"
                    />
                  </div>
                </ScrollReveal>
              </div>
            </ScrollReveal>
          </div>
        </div>
      </Section>

      {/* Key Info */}
      <Section>
        <div className="py-16 lg:py-24">
          <ScrollReveal animation="blur-in" delay={100}>
            <h3 className="font-display text-2xl font-bold tracking-tight text-foreground lg:text-3xl">
              Informations clés
            </h3>

            <div className="mt-8 grid gap-8 lg:grid-cols-2">
              {profile.keyInfoBlocks.map((block, index) => {
                const style = KEY_INFO_STYLES[index % KEY_INFO_STYLES.length];
                return (
                  <ScrollReveal key={`${block.label}-${index}`} animation={style.animation} delay={200 + index * 100}>
                    <div>
                      <h4 className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-lma-gold">
                        {block.label}
                      </h4>
                      {block.text !== null && (
                        <p className="text-base text-foreground/80">
                          {block.text}
                        </p>
                      )}
                      {block.badges.length > 0 && (
                        <div className={block.text !== null ? 'mt-2 flex flex-wrap gap-2' : 'flex flex-wrap gap-2'}>
                          {block.badges.map((badge, badgeIndex) => (
                            <Badge key={badgeIndex} variant={style.badges}>
                              {badge}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  </ScrollReveal>
                );
              })}
            </div>
          </ScrollReveal>
        </div>
      </Section>

      {/* Categories Section */}
      <Section className="text-center">
        <div className="py-24 lg:py-32">
          <div className="mx-auto max-w-5xl mb-16">
            <ScrollReveal animation="fade-down">
              <h2 className="font-display text-4xl font-bold tracking-tight text-foreground lg:text-5xl mb-4">
                Explorer son travail
              </h2>
              <p className="max-w-2xl mx-auto text-lg text-foreground/60">
                Découvrez la polyvalence artistique à travers ses projets cinématographiques, théâtraux et musicaux.
              </p>
            </ScrollReveal>
          </div>

          <div className="grid gap-8 lg:grid-cols-3 max-w-6xl mx-auto px-4">
            {profile.home.cards.map((card, index) => (
              <ScrollReveal key={card.linkUrl} animation={CARD_ANIMATIONS[index % CARD_ANIMATIONS.length]} delay={100 + index * 200} duration={1200}>
                <Link
                  href={card.linkUrl}
                  className="group relative aspect-[4/3] overflow-hidden rounded-[2px] border border-white/5 transition-all hover:border-lma-gold/30 hover:shadow-2xl hover:shadow-lma-gold/10 block"
                >
                  <Image
                    src={card.image}
                    alt={card.title}
                    fill
                    className="object-cover object-center transition-transform duration-700 group-hover:scale-110"
                    sizes="(max-width: 1024px) 100vw, 33vw"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
                    <h3 className="font-display text-3xl font-bold text-foreground transition-colors group-hover:text-lma-gold sm:text-4xl">
                      {card.title}
                    </h3>
                    <p className="mt-2 text-xs text-foreground/70 sm:text-sm">
                      {card.subtitle}
                    </p>
                    <span className="mt-4 text-xs font-bold uppercase tracking-wider text-lma-gold sm:text-sm">
                      {card.linkLabel}
                    </span>
                  </div>
                </Link>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </Section>

      {/* Monsieur Louis Chroniques - Facebook Section */}
      {social && featuredSocial && (
      <Section className="relative overflow-hidden">
        {/* Background image with blur */}
        <div className="absolute inset-0" aria-hidden="true">
          <Image
            src={social.background}
            alt=""
            fill
            className="object-cover object-center blur-xl scale-105 opacity-60"
            // L'image est très floutée : la plus petite variante suffit.
            sizes="640px"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/50 to-black/70" />
        </div>

        <div className="relative z-10 py-20 lg:py-32">
          <ScrollReveal animation="fade-down" delay={100}>
            <div className="mx-auto max-w-4xl text-center">
              {/* Social network icon */}
              <div className="mb-8 flex justify-center">
                <ScrollReveal animation="scale-up" delay={200}>
                  <div className="rounded-full bg-lma-gold/20 p-6 backdrop-blur-sm">
                    {SOCIAL_ICON}
                  </div>
                </ScrollReveal>
              </div>

              <h2 className="font-display text-4xl font-bold tracking-tight text-foreground lg:text-5xl">
                {featuredSocial.handle}
              </h2>

              <p className="mt-6 max-w-2xl mx-auto text-lg text-foreground/80 lg:text-xl">
                {social.text}
              </p>

              <div className="mt-12 flex flex-col gap-4 sm:flex-row sm:justify-center">
                <ScrollReveal animation="zoom-in" delay={300}>
                  <a
                    href={featuredSocial.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-3 rounded-full bg-lma-gold px-8 py-4 text-sm font-bold uppercase tracking-wider text-background transition-all hover:bg-lma-gold/90 hover:scale-105"
                  >
                    {SOCIAL_BUTTON_ICON}
                    {social.buttonLabel}
                  </a>
                </ScrollReveal>
              </div>

              {/* Features */}
              <div className="mt-16 grid gap-8 lg:grid-cols-3">
                {social.features.map((feature, index) => {
                  const style = FEATURE_STYLES[index % FEATURE_STYLES.length];
                  return (
                    <ScrollReveal key={feature.title} animation={style.animation} delay={100 * (index + 1)} duration={1200}>
                      <div className="rounded-[2px] border border-white/5 bg-lma-dark/50 p-6 backdrop-blur-sm transition-colors hover:border-lma-gold/30">
                        <div className="mb-4 text-lma-gold">
                          {style.icon}
                        </div>
                        <h3 className="font-display text-lg font-bold text-foreground">
                          {feature.title}
                        </h3>
                        <p className="mt-2 text-sm text-foreground/60">
                          {feature.text}
                        </p>
                      </div>
                    </ScrollReveal>
                  );
                })}
              </div>
            </div>
          </ScrollReveal>
        </div>
      </Section>
      )}

      {/* Photo Teaser */}
      <PortfolioGallery
        title="Galerie photo"
        archiveButton={{
          text: "Voir toutes les photos",
          href: "/photos"
        }}
        images={profile.photos.map(photo => ({
          src: photo.url,
          alt: photo.title,
          title: photo.title
        }))}
        className="bg-background"
        marqueeRepeat={3}
      />
    </>
  );
}
