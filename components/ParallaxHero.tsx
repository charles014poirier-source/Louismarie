'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import CTA from '@/components/CTA';
import FloatingParticles from '@/components/FloatingParticles';
import profile from '@/data/content';
import { videoPageUrl } from '@/lib/video';

/**
 * ParallaxHero - Hero de l'accueil
 *
 * - Défilement horizontal continu des portraits (`profile.heroImages`)
 * - Effet de parallaxe au scroll (15 % de la vitesse de défilement)
 * - Respect de `prefers-reduced-motion`
 */

// Chaque image est large de `--img-w` (100 vw sur mobile, 60 vw à partir de md) et la piste
// en contient trois séries : la translation d'un tiers de sa largeur boucle donc sans à-coup.
const REPEATS = 3;

// La bande-démo s'ouvre là où elle est hébergée ; sans identifiant reconnu, sur la page Cinéma,
// qui la montre.
const SHOWREEL_URL = videoPageUrl(profile.cinema.showreel.platform, profile.cinema.showreel.videoId);

export default function ParallaxHero() {
  const [reducedMotion, setReducedMotion] = useState(false);
  const parallaxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mediaQuery.matches);

    const handleChange = () => setReducedMotion(mediaQuery.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;

    let frame = 0;

    // La parallaxe est écrite directement dans le style : aucun re-rendu React par image.
    const update = () => {
      frame = 0;
      if (parallaxRef.current) {
        parallaxRef.current.style.transform = `translateY(${window.scrollY * 0.15}px)`;
      }
    };
    const handleScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [reducedMotion]);

  const images = Array.from({ length: REPEATS }, () => profile.heroImages).flat();
  const originals = profile.heroImages.length;

  return (
    <section className="relative flex h-dvh items-center justify-center overflow-hidden pt-24 bg-black">
      {/* Fond : portraits qui défilent */}
      <div className="absolute inset-0">
        <div ref={parallaxRef} className="absolute inset-0 will-change-transform">
          <div
            className="animate-hero-marquee flex h-full [--duration:80s] [--img-w:100vw] md:[--duration:110s] md:[--img-w:60vw]"
            style={{ width: `calc(var(--img-w) * ${images.length})` }}
          >
            {images.map((image, index) => {
              // Les séries 2 et 3 ne sont que la répétition de la première : décoratives.
              const isRepeat = index >= originals;

              return (
                <div
                  key={index}
                  className="relative h-full shrink-0 overflow-hidden"
                  style={{ flex: '0 0 var(--img-w)' }}
                >
                  <Image
                    src={image.src}
                    alt={isRepeat ? '' : image.alt}
                    aria-hidden={isRepeat || undefined}
                    fill
                    className="object-cover"
                    style={{ objectPosition: image.focus }}
                    sizes="(max-width: 767px) 100vw, 60vw"
                    priority={index < 2}
                  />
                  <div className="absolute inset-0 bg-black/30" />
                </div>
              );
            })}
          </div>
        </div>

        <FloatingParticles />
      </div>

      {/* Contenu */}
      <div className="relative z-10 mx-auto max-w-3xl px-6 lg:px-8">
        <div className="rounded-2xl bg-black/60 backdrop-blur-md border border-white/10 p-6 shadow-2xl md:p-10 lg:p-12">
          <div className="flex flex-col items-center text-center">
            <h1 className="animate-fade-in-up font-display text-4xl font-bold tracking-tight text-balance text-foreground sm:text-5xl lg:text-6xl">
              {profile.name}
            </h1>

            <p className="animate-fade-in-up animation-delay-200 mt-4 text-xs font-bold uppercase tracking-[0.2em] text-lma-gold sm:text-sm">
              {profile.roles.join(' · ')}
            </p>

            <div className="animate-fade-in-up animation-delay-400 mt-8 flex flex-wrap justify-center gap-3 sm:mt-10 sm:gap-4">
              <CTA href={SHOWREEL_URL ?? '/cinema'} variant="primary" external={SHOWREEL_URL !== null}>
                Voir la bande-démo
                {SHOWREEL_URL !== null && <span className="sr-only"> (nouvelle fenêtre)</span>}
              </CTA>
              <CTA href="/infos" variant="outline">
                Me contacter
              </CTA>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
