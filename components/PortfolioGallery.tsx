"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { useRef, useState } from "react"
import { cn } from "@/lib/utils"
import Image from "next/image"

interface PortfolioGalleryProps {
  title?: string;
  archiveButton?: {
    text: string;
    href: string;
  };
  images: Array<{
    src: string;
    alt: string;
    title?: string;
  }>;
  className?: string;
  /** Écart vertical (px) entre le bas de la rangée et la photo la plus haute de l'éventail. */
  maxHeight?: number;
  onImageClick?: (index: number) => void;
  /**
   * Whether to pause marquee animation on hover (mobile only)
   * @default true
   */
  pauseOnHover?: boolean;
  /**
   * Number of times to repeat the content in marquee (mobile only)
   * @default 4
   */
  marqueeRepeat?: number;
}

// Ombre portée d'une photo du défilement mobile ; celle de l'éventail est dans `globals.css`.
const PHOTO_SHADOW = `
  rgba(0, 0, 0, 0.01) 0.796192px 0px 0.796192px 0px,
  rgba(0, 0, 0, 0.03) 2.41451px 0px 2.41451px 0px,
  rgba(0, 0, 0, 0.08) 6.38265px 0px 6.38265px 0px,
  rgba(0, 0, 0, 0.25) 20px 0px 20px 0px
`

/*
 * Éventail des grands écrans. Les photos se recouvrent : chacune n'en laisse voir qu'une bande
 * verticale, le reste étant couvert par ses voisines de droite. Le survol y est exact, pour
 * trois raisons :
 *   - la souris n'est écoutée que sur la bande visible, qui ne bouge jamais ; les photos, elles,
 *     ne réagissent pas à la souris : ce qui s'anime ne change jamais ce qui est sous le curseur ;
 *   - une bande survolée se redresse et s'élève sans quitter sa bande, et les bandes qui la
 *     recouvrent s'effacent pour la laisser voir : rien ne passe devant, aucun mouvement ne
 *     repousse la suite, donc un balayage répond à chaque bande, dans les deux sens ;
 *   - chaque mouvement part aussitôt : le décalage dans le temps ne sert qu'à l'apparition.
 * L'effet lui-même est décrit dans `globals.css` (`.fan-photo`).
 */
function PhotoFan({
  images,
  maxHeight,
  isClickable,
  onImageClick,
}: {
  images: PortfolioGalleryProps["images"]
  maxHeight: number
  isClickable: boolean
  onImageClick?: (index: number) => void
}) {
  const total = images.length
  const [hovered, setHovered] = useState<number | null>(null)
  // Même valeur que `hovered`, lue par les gestionnaires : quand la souris passe d'une bande
  // directement à l'autre, l'abandon de la première arrive après l'entrée dans la seconde.
  const hoveredRef = useRef<number | null>(null)

  const hoverStart = (index: number) => {
    hoveredRef.current = index
    setHovered(index)
  }

  const hoverEnd = (index: number) => {
    // La souris est déjà passée sur une autre photo : celle-ci a été quittée depuis.
    if (hoveredRef.current !== index) return
    hoveredRef.current = null
    setHovered(null)
  }

  // De droite à gauche dans l'ordre d'affichage : la première photo termine à droite, devant.
  const order = images.map((_, index) => index).reverse()

  return (
    <div
      className={cn(
        "flex items-end justify-center pt-40 pb-8 pr-20 lg:pr-32",
        hovered !== null && "has-active",
      )}
      onPointerLeave={() => {
        if (hoveredRef.current !== null) hoverEnd(hoveredRef.current)
      }}
    >
      {order.map((index) => {
        const image = images[index]
        // La vague : la photo du milieu est la plus haute, ses voisines descendent de 20 px par rang.
        const height = maxHeight - Math.abs(index - Math.floor(total / 2)) * 20
        return (
          <div
            key={index}
            className={cn(
              "fan-band relative h-[280px] lg:h-[320px] w-24 lg:w-16 shrink-0",
              isClickable && "cursor-pointer",
              hovered === index && "is-active",
            )}
            style={{ transform: `translateY(${-height}px)` }}
            onPointerEnter={() => hoverStart(index)}
            onPointerLeave={() => hoverEnd(index)}
            onClick={() => onImageClick?.(index)}
          >
            <motion.div
              className="pointer-events-none absolute bottom-0 left-0 w-56 lg:w-64"
              initial={{ opacity: 0, y: 60 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: index * 0.04, ease: "easeOut" }}
            >
              <div className="fan-photo aspect-[4/5] overflow-hidden rounded-lg">
                <Image
                  src={image.src}
                  alt={image.alt}
                  fill
                  className="object-cover object-center"
                  sizes="(max-width: 1024px) 224px, 256px"
                  loading="lazy"
                />
              </div>
            </motion.div>
            {/* Première photo : sa partie visible déborde à droite de sa bande. */}
            {index === 0 ? <span aria-hidden="true" className="absolute inset-y-0 left-full w-20 lg:w-32" /> : null}
          </div>
        )
      })}
    </div>
  )
}

export function PortfolioGallery({
  title = "Parcourir la galerie",
  archiveButton = {
    text: "Voir toute la galerie",
    href: "/photos"
  },
  images: customImages,
  className = "",
  maxHeight = 120,
  onImageClick,
  pauseOnHover = true,
  marqueeRepeat = 4
}: PortfolioGalleryProps) {
  const images = customImages

  // Les photos ne semblent cliquables que si un traitement est prévu au clic.
  const isClickable = Boolean(onImageClick)

  return (
    <section
      aria-label={title}
      className={`relative min-h-screen py-20 px-4 ${className}`}
      id="archives"
    >
      <div className="max-w-7xl mx-auto bg-background/50 backdrop-blur-sm rounded-2xl border border-white/10 overflow-hidden">
        {/* Header Section */}
        <div className="relative z-10 text-center pt-16 pb-8 px-8">
          <h2 className="font-display text-4xl font-bold tracking-tight text-foreground lg:text-5xl mb-8 text-balance">{title}</h2>

          <Link
            href={archiveButton.href}
            className="inline-flex items-center bg-lma-gold text-background px-6 py-3 rounded-full font-medium hover:bg-lma-gold/90 transition-colors mb-20"
          >
            <span>{archiveButton.text}</span>
          </Link>
        </div>

        {/* Éventail sur grand écran - masqué sur mobile */}
        <div className="hidden md:block relative overflow-hidden h-[500px] -mb-[250px]">
          <PhotoFan
            images={images}
            maxHeight={maxHeight}
            isClickable={isClickable}
            onImageClick={onImageClick}
          />
        </div>

        {/* Mobile marquee layout */}
        <div className="block md:hidden relative pb-8">
          <div
            className={cn(
              "group flex overflow-hidden p-2 [--duration:40s] [--gap:1rem] [gap:var(--gap)]",
              "flex-row"
            )}
          >
            {Array(marqueeRepeat)
              .fill(0)
              .map((_, i) => (
                <div
                  key={i}
                  className={cn(
                    "flex shrink-0 justify-around [gap:var(--gap)]",
                    "animate-marquee flex-row",
                    {
                      "group-hover:[animation-play-state:paused]": pauseOnHover,
                    }
                  )}
                >
                  {images.map((image, index) => (
                    <div
                      key={`${i}-${index}`}
                      className={cn("group flex-shrink-0", isClickable && "cursor-pointer")}
                      onClick={() => onImageClick?.(index)}
                    >
                      <div
                        className="relative aspect-[4/5] w-48 rounded-lg overflow-hidden transition-transform duration-300 group-hover:scale-105"
                        style={{ boxShadow: PHOTO_SHADOW }}
                      >
                        <Image
                          src={image.src}
                          alt={image.alt}
                          fill
                          className="object-cover object-center"
                          sizes="192px"
                          loading="lazy"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ))}
          </div>
        </div>
      </div>
    </section>
  )
}
