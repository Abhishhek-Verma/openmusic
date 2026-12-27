import type { PlayerSnapshot } from '../audio/player';
import { player } from '../audio/player';
import { Artwork } from './Artwork';
import { IconNext, IconPause, IconPlay } from './Icons';

interface MiniPlayerProps {
  snap: PlayerSnapshot;
  onExpand: () => void;
}

export function MiniPlayer({ snap, onExpand }: MiniPlayerProps) {
  const track = snap.currentTrack;
  if (!track) return null;

  const pct = snap.duration > 0 ? Math.min(100, (snap.currentTime / snap.duration) * 100) : 0;

  return (
    <div class="mini-player" role="region" aria-label="Now playing mini player">
      <div class="mini-progress-track">
        <div class="mini-progress-fill" style={{ width: `${pct}%` }} />
      </div>

      <button type="button" class="mini-info" onClick={onExpand}>
        <Artwork src={snap.resolved?.artwork || track.artwork} alt={track.title} class="mini-art" />
        <div class="mini-meta">
          <div class="mini-title">{track.title}</div>
          <div class="mini-artist">
            {snap.isLoading ? 'Loading stream…' : snap.error ? snap.error : track.artist}
          </div>
        </div>
      </button>

      <div class="mini-controls">
        <button
          type="button"
          class="icon-btn mini-play-btn"
          onClick={(e) => {
            e.stopPropagation();
            player.togglePlay();
          }}
          aria-label={snap.isPlaying ? 'Pause' : 'Play'}
        >
          {snap.isLoading ? (
            <span class="spinner spinner-sm" />
          ) : snap.isPlaying ? (
            <IconPause size={20} />
          ) : (
            <IconPlay size={20} />
          )}
        </button>

        <button
          type="button"
          class="icon-btn"
          onClick={(e) => {
            e.stopPropagation();
            void player.next(false);
          }}
          aria-label="Next track"
        >
          <IconNext size={18} />
        </button>
      </div>
    </div>
  );
}
