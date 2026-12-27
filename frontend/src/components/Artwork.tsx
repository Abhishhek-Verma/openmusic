import { useState } from 'preact/hooks';
import type { Playlist } from '../types';
import { IconMusic } from './Icons';

interface ArtworkProps {
  src?: string;
  alt: string;
  class?: string;
  size?: number;
}

export function Artwork({ src, alt, class: cls = '', size }: ArtworkProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        class={`art-fallback ${cls}`}
        style={size ? { width: `${size}px`, height: `${size}px` } : undefined}
        aria-label={alt}
      >
        <IconMusic size={size ? Math.max(16, Math.round(size * 0.42)) : 24} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      class={`art-img ${cls}`}
      style={size ? { width: `${size}px`, height: `${size}px` } : undefined}
      onError={() => setFailed(true)}
    />
  );
}

interface PlaylistCoverProps {
  playlist: Playlist;
  class?: string;
}

export function PlaylistCover({ playlist, class: cls = '' }: PlaylistCoverProps) {
  if (playlist.artwork) {
    return <Artwork src={playlist.artwork} alt={playlist.name} class={`pl-cover-single ${cls}`} />;
  }

  const arts = Array.from(
    new Set(playlist.tracks.map((t) => t.artwork).filter((u): u is string => Boolean(u)))
  ).slice(0, 4);

  if (arts.length >= 4) {
    return (
      <div class={`pl-mosaic ${cls}`}>
        {arts.map((url) => (
          <img key={url} src={url} alt="" loading="lazy" decoding="async" />
        ))}
      </div>
    );
  }

  if (arts.length > 0) {
    return <Artwork src={arts[0]} alt={playlist.name} class={`pl-cover-single ${cls}`} />;
  }

  return (
    <div class={`art-fallback pl-cover-single ${cls}`}>
      <IconMusic size={34} />
    </div>
  );
}

export function EqualizerBars({ playing }: { playing: boolean }) {
  return (
    <span class={`eq-bars ${playing ? 'eq-playing' : ''}`} aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}
