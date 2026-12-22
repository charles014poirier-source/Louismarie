interface EmbedPlayerProps {
  type: 'youtube' | 'vimeo' | 'spotify' | 'soundcloud';
  videoId?: string;
  url?: string;
  title?: string;
}

export default function EmbedPlayer({ type, videoId, url, title }: EmbedPlayerProps) {
  if (type === 'youtube' && videoId) {
    return (
      <div className="aspect-video overflow-hidden rounded-[2px]">
        <iframe
          // Domaine « nocookie » : le lecteur ne dépose pas de cookies de suivi avant la lecture.
          src={`https://www.youtube-nocookie.com/embed/${videoId}`}
          title={title || 'Lecteur YouTube'}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          loading="lazy"
          className="h-full w-full border-0"
        />
      </div>
    );
  }

  if (type === 'vimeo' && videoId) {
    return (
      <div className="aspect-video overflow-hidden rounded-[2px]">
        <iframe
          src={`https://player.vimeo.com/video/${videoId}`}
          title={title || 'Lecteur Vimeo'}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          loading="lazy"
          className="h-full w-full border-0"
        />
      </div>
    );
  }

  if (type === 'spotify' && url) {
    return (
      <div className="rounded-[2px]">
        <iframe
          src={url}
          title={title || 'Lecteur Spotify'}
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          loading="lazy"
          className="h-[352px] w-full rounded-[2px] border-0"
        />
      </div>
    );
  }

  if (type === 'soundcloud' && url) {
    return (
      <div className="rounded-[2px]">
        <iframe
          src={url}
          title={title || 'Lecteur SoundCloud'}
          loading="lazy"
          className="h-[166px] w-full rounded-[2px] border-0"
        />
      </div>
    );
  }

  return null;
}
