'use client';

import Image from 'next/image';
import PageHeader from '@/components/PageHeader';
import Section from '@/components/Section';
import EmbedPlayer from '@/components/EmbedPlayer';
import Badge from '@/components/Badge';
import ScrollReveal from '@/components/ScrollReveal';
import profile from '@/data/content';

export default function MusiquePage() {
  return (
    <>
      <PageHeader
        title="Musique"
        description="Compositions, clips et discographie"
        breadcrumb={[{ label: 'Accueil', href: '/' }, { label: 'Musique', href: '/musique' }]}
      />

      {/* Hero Section */}
      <Section>
        <div className="relative py-32 lg:py-48">
          <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
            <Image
              src={profile.music.image}
              alt=""
              fill
              className="object-cover"
              sizes="100vw"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-background/80 via-background/60 to-background" />
          </div>

          <div className="relative mx-auto max-w-4xl px-6 text-center">
            {/* Le H1 de la page est le titre « Musique » de l'en-tête. */}
            <p className="font-display text-4xl font-bold tracking-tight text-foreground sm:text-5xl lg:text-7xl">
              {profile.name}
            </p>
            <p className="mt-6 text-xl text-foreground/80 lg:text-2xl">
              {profile.music.tagline}
            </p>
            <p className="mt-4 max-w-2xl mx-auto text-base text-foreground/70 lg:text-lg">
              {profile.music.intro}
            </p>

            <div className="mt-10 flex flex-col items-center gap-4 sm:flex-row sm:justify-center">
              <a
                href="#discographie"
                className="rounded-full bg-lma-gold px-8 py-4 text-sm font-bold uppercase tracking-wider text-background transition-all hover:bg-lma-gold/90 sm:text-base"
              >
                Écouter la discographie
              </a>
              <a
                href="#clips"
                className="rounded-full border border-white/20 px-8 py-4 text-sm font-bold uppercase tracking-wider text-foreground transition-all hover:border-lma-gold hover:text-lma-gold sm:text-base"
              >
                Voir les clips
              </a>
            </div>
          </div>
        </div>
      </Section>

      {/* Discography */}
      <Section>
        <div id="discographie" className="py-16 lg:py-24">
          <ScrollReveal>
            <h2 className="font-display text-3xl font-bold tracking-tight text-foreground lg:text-4xl">
              Discographie
            </h2>

            <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {profile.music.discography.map((release, index) => (
                <ScrollReveal key={release.id} delay={index * 100}>
                  <div className="group rounded-[2px] border border-white/5 p-6 transition-colors hover:border-lma-gold/30">
                    <Badge variant="outline">{release.type}</Badge>
                    <h3 className="mt-3 font-display text-xl font-bold text-foreground transition-colors group-hover:text-lma-gold">
                      {release.title}
                    </h3>
                    <p className="mt-2 text-sm text-foreground/60">
                      {release.date} • {release.genre}
                    </p>
                  </div>
                </ScrollReveal>
              ))}
            </div>
          </ScrollReveal>
        </div>
      </Section>

      {/* Videos */}
      <Section>
        <div id="clips" className="py-16 lg:py-24">
          <ScrollReveal delay={200}>
            <h2 className="font-display text-3xl font-bold tracking-tight text-foreground lg:text-4xl">
              Clips & Lives
            </h2>

            <div className="mt-12 grid gap-8 lg:grid-cols-2">
              {profile.music.videos.map((video, index) => (
                <ScrollReveal key={video.id} delay={index * 100}>
                  <div>
                    <EmbedPlayer
                      type={video.platform}
                      videoId={video.videoId}
                      title={video.title}
                    />
                    <div className="mt-4">
                      <h3 className="font-display text-xl font-bold text-foreground">
                        {video.title}
                      </h3>
                      <p className="mt-1 text-sm text-foreground/60">{video.date}</p>
                    </div>
                  </div>
                </ScrollReveal>
              ))}
            </div>
          </ScrollReveal>
        </div>
      </Section>
    </>
  );
}
