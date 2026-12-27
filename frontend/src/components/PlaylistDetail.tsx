import { useEffect, useState } from 'preact/hooks';
import type { PlayerSnapshot } from '../audio/player';
import { player } from '../audio/player';
import type { Playlist } from '../types';
import { formatDurationMs, PLATFORM_META, plural } from '../utils/format';
import { Artwork, EqualizerBars, PlaylistCover } from './Artwork';
import {
  IconAlert,
  IconChevronLeft,
  IconEdit,
  IconPlay,
  IconSearch,
  IconShuffle,
  IconTrash,
  IconX,
} from './Icons';

interface PlaylistDetailProps {
  playlist: Playlist;
  snap: PlayerSnapshot;
  onBack: () => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onRemoveTrack: (playlistId: string, trackId: string) => void;
  onGoSearch: () => void;
}

export function PlaylistDetail({
  playlist,
  snap,
  onBack,
  onRename,
  onDelete,
  onRemoveTrack,
  onGoSearch,
}: PlaylistDetailProps) {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(playlist.name);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setEditing(false);
    setConfirmDelete(false);
    setDraftName(playlist.name);
  }, [playlist.id, playlist.name]);

  const meta = PLATFORM_META[playlist.platform] || PLATFORM_META.text;

  const submitRename = (e: Event) => {
    e.preventDefault();
    const clean = draftName.trim();
    if (clean && clean !== playlist.name) {
      onRename(playlist.id, clean);
    }
    setEditing(false);
  };

  return (
    <section class="view detail-view">
      <div class="detail-nav">
        <button type="button" class="icon-btn" onClick={onBack} aria-label="Back to library">
          <IconChevronLeft size={24} />
        </button>
        <div class="detail-nav-actions">
          <button
            type="button"
            class="icon-btn"
            onClick={() => {
              setDraftName(playlist.name);
              setEditing(true);
            }}
            aria-label="Rename playlist"
          >
            <IconEdit size={18} />
          </button>
          <button
            type="button"
            class="icon-btn icon-btn-danger"
            onClick={() => setConfirmDelete(true)}
            aria-label="Delete playlist"
          >
            <IconTrash size={18} />
          </button>
        </div>
      </div>

      <div class="detail-hero">
        <PlaylistCover playlist={playlist} class="detail-cover" />
        <div class="detail-info">
          <span class="platform-pill" style={{ color: meta.color, background: meta.bg }}>
            {meta.short}
          </span>
          {editing ? (
            <form class="rename-form" onSubmit={submitRename}>
              <input
                id="rename-playlist-input"
                name="playlist-name"
                type="text"
                class="text-input"
                aria-label="Playlist name"
                value={draftName}
                onInput={(e) => setDraftName((e.target as HTMLInputElement).value)}
                autoFocus
              />
              <div class="row-gap">
                <button type="button" class="btn btn-sm btn-ghost" onClick={() => setEditing(false)}>
                  Cancel
                </button>
                <button type="submit" class="btn btn-sm btn-primary">
                  Save
                </button>
              </div>
            </form>
          ) : (
            <h1 class="detail-title">{playlist.name}</h1>
          )}
          {playlist.description && <p class="detail-desc">{playlist.description}</p>}
          <p class="detail-count">{plural(playlist.tracks.length, 'track')}</p>
        </div>
      </div>

      <div class="detail-actions">
        <button
          type="button"
          class="btn btn-primary btn-flex"
          disabled={playlist.tracks.length === 0}
          onClick={() => void player.playQueue(playlist.tracks, 0, false)}
        >
          <IconPlay size={18} />
          Play All
        </button>
        <button
          type="button"
          class="btn btn-surface btn-flex"
          disabled={playlist.tracks.length === 0}
          onClick={() => void player.playQueue(playlist.tracks, 0, true)}
        >
          <IconShuffle size={18} />
          Shuffle
        </button>
      </div>

      {playlist.warnings && playlist.warnings.length > 0 && (
        <div class="status-card status-warn mb-3">
          <IconAlert size={16} />
          <div>
            {playlist.warnings.map((w, i) => (
              <div key={i}>{w}</div>
            ))}
          </div>
        </div>
      )}

      {confirmDelete && (
        <div class="confirm-bar">
          <span>Delete &ldquo;{playlist.name}&rdquo;?</span>
          <div class="row-gap">
            <button type="button" class="btn btn-sm btn-ghost" onClick={() => setConfirmDelete(false)}>
              Cancel
            </button>
            <button
              type="button"
              class="btn btn-sm btn-danger"
              onClick={() => {
                onDelete(playlist.id);
                onBack();
              }}
            >
              Delete
            </button>
          </div>
        </div>
      )}

      {playlist.tracks.length === 0 ? (
        <div class="empty-card">
          <p>This playlist has no tracks yet.</p>
          <button type="button" class="btn btn-primary" onClick={onGoSearch}>
            <IconSearch size={16} /> Find Songs to Add
          </button>
        </div>
      ) : (
        <div class="track-list">
          {playlist.tracks.map((track, idx) => {
            const isActive = snap.currentTrack?.id === track.id;
            return (
              <div key={`${track.id}-${idx}`} class={`track-row ${isActive ? 'track-row-active' : ''}`}>
                <button
                  type="button"
                  class="track-row-main"
                  onClick={() => void player.playQueue(playlist.tracks, idx, false)}
                >
                  <div class="track-art-box">
                    <Artwork src={track.artwork} alt={track.title} class="track-art" />
                    {isActive && (
                      <div class="track-eq-overlay">
                        <EqualizerBars playing={snap.isPlaying} />
                      </div>
                    )}
                  </div>
                  <div class="track-meta">
                    <div class={`track-title ${isActive ? 'accent-text' : ''}`}>{track.title}</div>
                    <div class="track-artist">
                      {track.artist}
                      {track.durationMs ? ` · ${formatDurationMs(track.durationMs)}` : ''}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  class="icon-btn icon-btn-muted"
                  onClick={() => onRemoveTrack(playlist.id, track.id)}
                  aria-label={`Remove ${track.title}`}
                >
                  <IconX size={16} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <button type="button" class="add-more-link" onClick={onGoSearch}>
        <IconSearch size={16} />
        Add more tracks via Search
      </button>
    </section>
  );
}
