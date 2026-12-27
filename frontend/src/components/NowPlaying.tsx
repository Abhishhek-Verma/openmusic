import { useState } from 'preact/hooks';
import type { PlayerSnapshot } from '../audio/player';
import { player } from '../audio/player';
import { formatTime } from '../utils/format';
import { Artwork, EqualizerBars } from './Artwork';
import {
  IconChevronDown,
  IconNext,
  IconPause,
  IconPlay,
  IconPrev,
  IconQueue,
  IconRepeat,
  IconRepeatOne,
  IconRetry,
  IconShuffle,
  IconX,
} from './Icons';

interface NowPlayingProps {
  open: boolean;
  snap: PlayerSnapshot;
  onClose: () => void;
}

export function NowPlaying({ open, snap, onClose }: NowPlayingProps) {
  const [showQueue, setShowQueue] = useState(false);
  const [scrubbing, setScrubbing] = useState<number | null>(null);

  if (!open || !snap.currentTrack) return null;

  const track = snap.currentTrack;
  const art = snap.resolved?.artwork || track.artwork;
  const safeArt = art ? art.replace(/["\\]/g, '') : '';
  const displayTime = Math.floor(scrubbing !== null ? scrubbing : snap.currentTime);
  const maxDur = snap.duration > 0 ? Math.floor(snap.duration) : 1;
  const progressPct = Math.min(100, Math.max(0, (displayTime / maxDur) * 100));

  return (
    <div class="now-playing-sheet" role="dialog" aria-modal="true" aria-label="Now Playing">
      {safeArt && (
        <div
          class="np-backdrop-glow"
          style={{ backgroundImage: `url("${safeArt}")` }}
          aria-hidden="true"
        />
      )}

      <header class="np-header">
        <button type="button" class="icon-btn" onClick={onClose} aria-label="Minimize player">
          <IconChevronDown size={26} />
        </button>
        <div class="np-header-label">
          <span class="np-kicker">NOW PLAYING</span>
          <span class="np-source">
            {snap.resolved
              ? `${snap.resolved.provider === 'jiosaavn' ? 'JioSaavn' : 'YouTube'}${snap.usingProxy ? ' · Proxy' : ''}`
              : 'OpenMusic'}
          </span>
        </div>
        <button
          type="button"
          class={`icon-btn ${showQueue ? 'accent-text' : ''}`}
          onClick={() => setShowQueue((q) => !q)}
          aria-label="Toggle queue"
        >
          <IconQueue size={22} />
        </button>
      </header>

      {showQueue ? (
        <div class="np-queue-panel">
          <div class="np-queue-head">
            <h3>Up Next ({snap.queue.length})</h3>
            <button type="button" class="btn btn-ghost btn-sm" onClick={() => setShowQueue(false)}>
              Artwork
            </button>
          </div>
          <div class="np-queue-list">
            {snap.queue.map((item, idx) => {
              const active = idx === snap.currentIndex;
              return (
                <div key={`${item.id}-${idx}`} class={`queue-row ${active ? 'queue-row-active' : ''}`}>
                  <button
                    type="button"
                    class="queue-row-main"
                    onClick={() => void player.playQueueIndex(idx)}
                  >
                    <Artwork src={item.artwork} alt={item.title} class="queue-art" />
                    <div class="track-meta">
                      <div class={`track-title ${active ? 'accent-text' : ''}`}>{item.title}</div>
                      <div class="track-artist">{item.artist}</div>
                    </div>
                  </button>
                  {active ? (
                    <EqualizerBars playing={snap.isPlaying} />
                  ) : (
                    <button
                      type="button"
                      class="icon-btn icon-btn-muted"
                      onClick={() => player.removeFromQueue(idx)}
                      aria-label={`Remove ${item.title} from queue`}
                    >
                      <IconX size={16} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div class="np-body">
          <div class="np-art-wrap">
            <Artwork src={art} alt={track.title} class="np-art" />
          </div>

          <div class="np-meta">
            <div class="np-title">{track.title}</div>
            <div class="np-artist">
              {track.artist}
              {track.album ? ` · ${track.album}` : ''}
            </div>
          </div>

          {snap.error && (
            <div class="np-error-banner">
              <span>{snap.error}</span>
              <div class="np-error-actions">
                <button type="button" class="btn btn-sm btn-ghost" onClick={() => void player.retryCurrent()}>
                  <IconRetry size={14} /> Retry
                </button>
                {snap.queue.length > 1 && (
                  <button type="button" class="btn btn-sm btn-ghost" onClick={() => void player.next(false)}>
                    Skip
                  </button>
                )}
              </div>
            </div>
          )}

          <div class="np-seek-wrap">
            <div class="seek-bar-visual">
              <div class="seek-buffered" style={{ width: `${snap.bufferedPct}%` }} />
              <div class="seek-filled" style={{ width: `${progressPct}%` }} />
              <input
                id="np-seek-range"
                name="seek-position"
                type="range"
                class="seek-input"
                min={0}
                max={maxDur}
                step={1}
                value={displayTime}
                aria-label="Seek track position"
                onInput={(e) => setScrubbing(Number((e.target as HTMLInputElement).value))}
                onChange={(e) => {
                  const val = Number((e.target as HTMLInputElement).value);
                  setScrubbing(null);
                  player.seek(val);
                }}
              />
            </div>
            <div class="np-times">
              <span>{formatTime(displayTime)}</span>
              <span>{snap.duration > 0 ? formatTime(snap.duration) : '--:--'}</span>
            </div>
          </div>

          <div class="np-controls">
            <button
              type="button"
              class={`icon-btn ${snap.shuffle ? 'accent-text' : 'icon-btn-muted'}`}
              onClick={() => player.toggleShuffle()}
              aria-label="Toggle shuffle"
            >
              <IconShuffle size={20} />
            </button>

            <button
              type="button"
              class="icon-btn np-skip-btn"
              onClick={() => void player.prev()}
              aria-label="Previous track"
            >
              <IconPrev size={28} />
            </button>

            <button
              type="button"
              class="np-play-btn"
              onClick={() => player.togglePlay()}
              aria-label={snap.isPlaying ? 'Pause' : 'Play'}
            >
              {snap.isLoading ? (
                <span class="spinner spinner-dark" />
              ) : snap.isPlaying ? (
                <IconPause size={30} />
              ) : (
                <IconPlay size={30} />
              )}
            </button>

            <button
              type="button"
              class="icon-btn np-skip-btn"
              onClick={() => void player.next(false)}
              aria-label="Next track"
            >
              <IconNext size={28} />
            </button>

            <button
              type="button"
              class={`icon-btn ${snap.repeat !== 'off' ? 'accent-text' : 'icon-btn-muted'}`}
              onClick={() => player.cycleRepeat()}
              aria-label={`Repeat mode: ${snap.repeat}`}
            >
              {snap.repeat === 'one' ? <IconRepeatOne size={20} /> : <IconRepeat size={20} />}
            </button>
          </div>

          <div class="np-footer-meta">
            {snap.resolved?.quality ? <span class="badge-subtle">{snap.resolved.quality}</span> : null}
            <span class="np-queue-pos">
              {snap.queue.length > 0 ? `${snap.currentIndex + 1} / ${snap.queue.length}` : ''}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
