import { useCallback, useEffect, useState } from 'preact/hooks';
import { player, type PlayerSnapshot } from './audio/player';
import {
  clearAllPlaylists,
  deletePlaylist,
  exportLibraryBackup,
  getAllPlaylists,
  importLibraryBackup,
  loadSettings,
  requestPersistentStorage,
  savePlaylist,
  saveSettings,
} from './db/storage';
import type { AppSettings, ImportedPlaylist, Playlist, TabId, ToastItem, Track } from './types';
import { uid } from './utils/format';
import { MiniPlayer } from './components/MiniPlayer';
import { NowPlaying } from './components/NowPlaying';
import { PlaylistDetail } from './components/PlaylistDetail';
import { PlaylistPicker } from './components/PlaylistPicker';
import { SettingsSheet } from './components/SettingsSheet';
import { ToastStack } from './components/Toast';
import { IconImport, IconLibrary, IconMusic, IconSearch, IconSettings } from './components/Icons';
import { LibraryView } from './views/LibraryView';
import { ImportView } from './views/ImportView';
import { SearchView } from './views/SearchView';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function sortByUpdated(list: Playlist[]): Playlist[] {
  return [...list].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function App() {
  const [tab, setTab] = useState<TabId>('library');
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [snap, setSnap] = useState<PlayerSnapshot>(() => player.getSnapshot());
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, type: ToastItem['type'] = 'info', actionLabel?: string, onAction?: () => void) => {
      const id = uid('toast');
      setToasts((prev) => [...prev.slice(-2), { id, message, type, actionLabel, onAction }]);
      setTimeout(() => dismissToast(id), actionLabel ? 5500 : 3800);
    },
    [dismissToast]
  );

  useEffect(() => {
    player.setToastHandler((msg, type) => notify(msg, type));
    return player.subscribe(setSnap);
  }, [notify]);

  useEffect(() => {
    void getAllPlaylists().then(setPlaylists);
    void requestPersistentStorage();
  }, []);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') {
      notify('OpenMusic installed!', 'success');
    }
    setInstallPrompt(null);
  };

  const handleSaveSettings = (next: AppSettings) => {
    const saved = saveSettings(next);
    setSettings(saved);
  };

  const handleCreatePlaylist = async (name: string) => {
    try {
      const now = Date.now();
      const pl: Playlist = {
        id: uid('pl'),
        name,
        platform: 'text',
        tracks: [],
        createdAt: now,
        updatedAt: now,
      };
      const saved = await savePlaylist(pl);
      setPlaylists((prev) => sortByUpdated([saved, ...prev]));
      notify(`Created "${name}"`, 'success');
    } catch {
      notify('Failed to save playlist (storage error)', 'error');
    }
  };

  const handleImported = async (data: ImportedPlaylist) => {
    try {
      const now = Date.now();
      const pl: Playlist = {
        id: uid('pl'),
        name: data.name || 'Imported Playlist',
        description: data.description,
        artwork: data.artwork,
        platform: data.platform,
        sourceUrl: data.sourceUrl,
        tracks: data.tracks,
        warnings: data.warnings,
        createdAt: now,
        updatedAt: now,
      };
      const saved = await savePlaylist(pl);
      setPlaylists((prev) => sortByUpdated([saved, ...prev]));
      setActivePlaylistId(saved.id);
      setTab('library');
      notify(`Imported "${saved.name}" (${saved.tracks.length} tracks)`, 'success');
      if (data.warnings?.length) {
        notify(data.warnings[0], 'info');
      }
    } catch {
      notify('Failed to save imported playlist (storage error)', 'error');
    }
  };

  const handleRenamePlaylist = async (id: string, name: string) => {
    const existing = playlists.find((p) => p.id === id);
    if (!existing) return;
    try {
      const updated = await savePlaylist({ ...existing, name });
      setPlaylists((prev) => sortByUpdated(prev.map((p) => (p.id === id ? updated : p))));
      notify('Playlist renamed', 'success');
    } catch {
      notify('Failed to rename playlist', 'error');
    }
  };

  const handleDeletePlaylist = async (id: string) => {
    const existing = playlists.find((p) => p.id === id);
    try {
      await deletePlaylist(id);
      setPlaylists((prev) => prev.filter((p) => p.id !== id));
      if (activePlaylistId === id) setActivePlaylistId(null);
      notify(existing ? `Deleted "${existing.name}"` : 'Playlist deleted', 'info');
    } catch {
      notify('Failed to delete playlist', 'error');
    }
  };

  const handleAddTrackToPlaylist = async (playlistId: string, track: Track) => {
    const existing = playlists.find((p) => p.id === playlistId);
    if (!existing) return;
    if (existing.tracks.some((t) => t.id === track.id)) {
      notify(`Already in "${existing.name}"`, 'info');
      return;
    }
    try {
      const updated = await savePlaylist({
        ...existing,
        tracks: [...existing.tracks, track],
      });
      setPlaylists((prev) => sortByUpdated(prev.map((p) => (p.id === playlistId ? updated : p))));
      notify(`Added to "${existing.name}"`, 'success');
    } catch {
      notify('Failed to add track (storage error)', 'error');
    }
  };

  const handleCreatePlaylistAndAdd = async (name: string, track: Track) => {
    try {
      const now = Date.now();
      const pl: Playlist = {
        id: uid('pl'),
        name,
        platform: 'text',
        tracks: [track],
        createdAt: now,
        updatedAt: now,
      };
      const saved = await savePlaylist(pl);
      setPlaylists((prev) => sortByUpdated([saved, ...prev]));
      notify(`Created "${name}" & added track`, 'success');
    } catch {
      notify('Failed to create playlist', 'error');
    }
  };

  const handleRemoveTrack = async (playlistId: string, trackId: string) => {
    const existing = playlists.find((p) => p.id === playlistId);
    if (!existing) return;
    const removedIdx = existing.tracks.findIndex((t) => t.id === trackId);
    if (removedIdx < 0) return;
    const removedTrack = existing.tracks[removedIdx];
    try {
      const updated = await savePlaylist({
        ...existing,
        tracks: existing.tracks.filter((t) => t.id !== trackId),
      });
      setPlaylists((prev) => sortByUpdated(prev.map((p) => (p.id === playlistId ? updated : p))));
      notify(`Removed "${removedTrack.title}"`, 'info', 'Undo', () => {
        void (async () => {
          try {
            const currentList = await getAllPlaylists();
            const target = currentList.find((p) => p.id === playlistId);
            if (!target || target.tracks.some((t) => t.id === removedTrack.id)) return;
            const restored = [...target.tracks];
            restored.splice(Math.min(removedIdx, restored.length), 0, removedTrack);
            const saved = await savePlaylist({ ...target, tracks: restored });
            setPlaylists((prev) => sortByUpdated(prev.map((p) => (p.id === playlistId ? saved : p))));
            notify(`Restored "${removedTrack.title}"`, 'success');
          } catch {
            notify('Could not undo removal', 'error');
          }
        })();
      });
    } catch {
      notify('Failed to remove track', 'error');
    }
  };

  const handleExportBackup = async () => {
    try {
      const backup = await exportLibraryBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `openmusic-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
      notify(`Exported ${backup.playlists.length} playlists`, 'success');
    } catch {
      notify('Failed to export backup', 'error');
    }
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const { imported, playlists: nextPlaylists } = await importLibraryBackup(text);
      setPlaylists(nextPlaylists);
      notify(`Restored ${imported} playlists from backup`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to restore backup', 'error');
    }
  };

  const handleClearAllData = async () => {
    try {
      await clearAllPlaylists();
      player.stop();
      player.clearCache();
      setPlaylists([]);
      setActivePlaylistId(null);
      notify('Library cleared', 'info');
    } catch {
      notify('Failed to clear library', 'error');
    }
  };

  const activePlaylist = activePlaylistId
    ? playlists.find((p) => p.id === activePlaylistId) || null
    : null;
  const totalTracks = playlists.reduce((sum, p) => sum + p.tracks.length, 0);

  const hasMiniPlayer = Boolean(snap.currentTrack);

  return (
    <div class={`app-shell ${hasMiniPlayer ? 'has-mini' : ''}`}>
      <header class="top-header">
        <button
          type="button"
          class="brand"
          onClick={() => {
            setTab('library');
            setActivePlaylistId(null);
          }}
        >
          <span class="brand-mark">
            <IconMusic size={17} />
          </span>
          <span class="brand-name">OpenMusic</span>
        </button>

        <button
          type="button"
          class="icon-btn"
          onClick={() => setSettingsOpen(true)}
          aria-label="Open settings"
        >
          <IconSettings size={20} />
        </button>
      </header>

      <main class="app-main">
        {tab === 'library' && activePlaylist ? (
          <PlaylistDetail
            key={activePlaylist.id}
            playlist={activePlaylist}
            snap={snap}
            onBack={() => setActivePlaylistId(null)}
            onRename={(id, name) => void handleRenamePlaylist(id, name)}
            onDelete={(id) => void handleDeletePlaylist(id)}
            onRemoveTrack={(plId, trId) => void handleRemoveTrack(plId, trId)}
            onGoSearch={() => {
              setActivePlaylistId(null);
              setTab('search');
            }}
          />
        ) : tab === 'library' ? (
          <LibraryView
            playlists={playlists}
            onOpenPlaylist={(id) => setActivePlaylistId(id)}
            onCreatePlaylist={(name) => void handleCreatePlaylist(name)}
            onGoImport={() => setTab('import')}
          />
        ) : tab === 'import' ? (
          <ImportView onImported={handleImported} onNotify={(m, t) => notify(m, t)} />
        ) : (
          <SearchView snap={snap} onAddTrack={(track) => setPickerTrack(track)} />
        )}
      </main>

      <MiniPlayer snap={snap} onExpand={() => setNowPlayingOpen(true)} />

      <nav class="bottom-nav" aria-label="Primary navigation">
        <button
          type="button"
          class={`nav-tab ${tab === 'library' ? 'nav-tab-active' : ''}`}
          onClick={() => {
            setTab('library');
            setActivePlaylistId(null);
          }}
        >
          <IconLibrary size={21} />
          <span>Library</span>
        </button>
        <button
          type="button"
          class={`nav-tab ${tab === 'import' ? 'nav-tab-active' : ''}`}
          onClick={() => setTab('import')}
        >
          <IconImport size={21} />
          <span>Import</span>
        </button>
        <button
          type="button"
          class={`nav-tab ${tab === 'search' ? 'nav-tab-active' : ''}`}
          onClick={() => setTab('search')}
        >
          <IconSearch size={21} />
          <span>Search</span>
        </button>
      </nav>

      <NowPlaying open={nowPlayingOpen} snap={snap} onClose={() => setNowPlayingOpen(false)} />

      <PlaylistPicker
        track={pickerTrack}
        playlists={playlists}
        onClose={() => setPickerTrack(null)}
        onSelect={(plId, tr) => void handleAddTrackToPlaylist(plId, tr)}
        onCreateAndAdd={(name, tr) => void handleCreatePlaylistAndAdd(name, tr)}
      />

      <SettingsSheet
        open={settingsOpen}
        settings={settings}
        playlistCount={playlists.length}
        trackCount={totalTracks}
        canInstall={Boolean(installPrompt)}
        onClose={() => setSettingsOpen(false)}
        onSaveSettings={handleSaveSettings}
        onInstallPwa={() => void handleInstallPwa()}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onClearAllData={() => void handleClearAllData()}
        onNotify={(m, t) => notify(m, t)}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
