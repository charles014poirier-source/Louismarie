'use client';

import { useEffect, useRef } from 'react';
import Image from 'next/image';
import { imageInfo, largestVariant } from '@/lib/images';

interface Photo {
  id: number;
  url: string;
  category: string;
  title: string;
}

interface LightboxProps {
  photo: Photo;
  photos: Photo[];
  onClose: () => void;
  onNext: () => void;
  onPrevious: () => void;
}

export default function Lightbox({ photo, photos, onClose, onNext, onPrevious }: LightboxProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const info = imageInfo(photo.url);
  const currentIndex = photos.findIndex((p) => p.id === photo.id);

  // Clavier : Échap ferme, les flèches naviguent.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onNext();
      if (e.key === 'ArrowLeft') onPrevious();
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose, onNext, onPrevious]);

  // Le fond ne défile pas ; le focus passe sur le bouton de fermeture puis revient au déclencheur.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Photo : ${photo.title}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/95"
    >
      {/* Close button */}
      <button
        ref={closeRef}
        onClick={onClose}
        className="absolute top-6 right-6 p-2 text-foreground transition-colors hover:text-lma-gold"
        aria-label="Fermer"
      >
        <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>

      {/* Previous button */}
      <button
        onClick={onPrevious}
        disabled={currentIndex <= 0}
        className="absolute left-6 top-1/2 -translate-y-1/2 p-2 text-foreground transition-colors hover:text-lma-gold disabled:opacity-20 disabled:hover:text-foreground"
        aria-label="Photo précédente"
      >
        <svg className="h-12 w-12" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
        </svg>
      </button>

      {/* Next button */}
      <button
        onClick={onNext}
        disabled={currentIndex === -1 || currentIndex >= photos.length - 1}
        className="absolute right-6 top-1/2 -translate-y-1/2 p-2 text-foreground transition-colors hover:text-lma-gold disabled:opacity-20 disabled:hover:text-foreground"
        aria-label="Photo suivante"
      >
        <svg className="h-12 w-12" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
        </svg>
      </button>

      {/* Image : centrée, réduite pour tenir dans l'écran, jamais agrandie au-delà de sa taille d'origine. */}
      <div className="h-full w-full p-12 sm:p-16">
        <div className="relative h-full w-full">
          {info ? (
            // Balise <img> simple, sans srcset : les descripteurs de résolution modifieraient
            // la taille intrinsèque affichée. Ici la photo garde exactement sa taille d'origine.
            <img
              src={largestVariant(info)}
              alt={photo.title}
              width={info.width}
              height={info.height}
              className="absolute inset-0 m-auto h-auto w-auto max-h-full max-w-full"
            />
          ) : (
            <Image
              src={photo.url}
              alt={photo.title}
              fill
              className="object-contain object-center"
              sizes="100vw"
              priority
            />
          )}
        </div>
      </div>

      {/* Caption */}
      <div className="absolute bottom-8 left-12 right-12 text-center">
        <p className="text-xs font-bold uppercase tracking-wider text-lma-gold">
          {photo.category}
        </p>
        <p className="mt-1 text-lg text-foreground">{photo.title}</p>
      </div>

      {/* Counter */}
      <div className="absolute top-6 left-6 text-xs font-bold uppercase tracking-wider text-foreground/60">
        {currentIndex + 1} / {photos.length}
      </div>
    </div>
  );
}
