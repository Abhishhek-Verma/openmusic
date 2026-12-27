import { useRef, useState } from 'preact/hooks';
import { importPlaylistText, importPlaylistUrl } from '../api/client';
import type { ImportedPlaylist, Platform } from '../types';
import { detectPlatform, PLATFORM_META } from '../utils/format';
import { IconAlert, IconFileText, IconImport, IconLink, IconUpload } from '../components/Icons';

interface ImportViewProps {
  onImported: (data: ImportedPlaylist) => Promise<void>;
  onNotify: (msg: string, type: 'info' | 'success' | 'error') => void;
}

const MANUAL_PLATFORMS: Array<{ id: Platform; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'spotify', label: 'Spotify' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'apple', label: 'Apple' },
  { id: 'jiosaavn', label: 'JioSaavn' },
  { id: 'amazon', label: 'Amazon' },
];

export function ImportView({ onImported, onNotify }: ImportViewProps) {
  const [mode, setMode] = useState<'link' | 'text'>('link');
  const [url, setUrl] = useState('');
  const [manualPlatform, setManualPlatform] = useState<Platform>('auto');
  const [playlistName, setPlaylistName] = useState('');
  const [rawText, setRawText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const detected = detectPlatform(url);
  const effectivePlatform = manualPlatform === 'auto' ? detected || 'auto' : manualPlatform;
  const detectedMeta = detected ? PLATFORM_META[detected] : null;

  const handleLinkImport = async (e: Event) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setWarnings([]);
    try {
      const result = await importPlaylistUrl(trimmed, effectivePlatform);
      if (result.warnings?.length) {
        setWarnings(result.warnings);
      }
      if (!result.tracks.length) {
        setError('No tracks were found at that URL.');
        return;
      }
      await onImported(result);
      setUrl('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Import failed';
      setError(msg);
      onNotify(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleTextImport = async (e: Event) => {
    e.preventDefault();
    if (!rawText.trim()) return;
    setLoading(true);
    setError(null);
    setWarnings([]);
    try {
      const result = await importPlaylistText(playlistName.trim() || 'Imported Playlist', rawText);
      if (result.warnings?.length) {
        setWarnings(result.warnings);
      }
      if (!result.tracks.length) {
        setError('Could not parse any tracks from the provided text.');
        return;
      }
      await onImported(result);
      setPlaylistName('');
      setRawText('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Text import failed';
      setError(msg);
      onNotify(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: Event) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setRawText(text);
      if (!playlistName.trim()) {
        setPlaylistName(file.name.replace(/\.(csv|txt)$/i, ''));
      }
      onNotify(`Loaded ${file.name}`, 'info');
    };
    reader.readAsText(file);
    input.value = '';
  };

  return (
    <section class="view">
      <div class="view-intro">
        <h1>Import Playlist</h1>
        <p>Bring your playlists over from any streaming platform or a CSV/TXT file.</p>
      </div>

      <div class="segmented mb-4">
        <button
          type="button"
          class={`seg-btn ${mode === 'link' ? 'seg-active' : ''}`}
          onClick={() => {
            setMode('link');
            setError(null);
          }}
        >
          <IconLink size={15} /> Paste Link
        </button>
        <button
          type="button"
          class={`seg-btn ${mode === 'text' ? 'seg-active' : ''}`}
          onClick={() => {
            setMode('text');
            setError(null);
          }}
        >
          <IconFileText size={15} /> Text / CSV
        </button>
      </div>

      {mode === 'link' ? (
        <form class="import-card" onSubmit={handleLinkImport}>
          <div class="field-head">
            <label class="field-label" for="import-url">
              Playlist or Album URL
            </label>
            {detectedMeta && (
              <span class="platform-pill" style={{ color: detectedMeta.color, background: detectedMeta.bg }}>
                {detectedMeta.label} detected
              </span>
            )}
          </div>

          <input
            id="import-url"
            name="import-url"
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellcheck={false}
            class="text-input"
            placeholder="https://open.spotify.com/playlist/... or spotify:playlist:..."
            value={url}
            onInput={(e) => setUrl((e.target as HTMLInputElement).value)}
            required
          />

          <div class="chips-wrap">
            {MANUAL_PLATFORMS.map((p) => (
              <button
                key={p.id}
                type="button"
                class={`chip ${manualPlatform === p.id ? 'chip-active' : ''}`}
                onClick={() => setManualPlatform(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button type="submit" class="btn btn-primary btn-full btn-lg" disabled={loading || !url.trim()}>
            {loading ? <span class="spinner spinner-dark spinner-sm" /> : <IconImport size={18} />}
            {loading ? 'Importing Tracks…' : 'Import Playlist'}
          </button>
        </form>
      ) : (
        <form class="import-card" onSubmit={handleTextImport}>
          <label class="field-label" for="import-name">
            Playlist Name
          </label>
          <input
            id="import-name"
            type="text"
            class="text-input mb-3"
            placeholder="My Favorites"
            value={playlistName}
            onInput={(e) => setPlaylistName((e.target as HTMLInputElement).value)}
          />

          <div class="field-head">
            <label class="field-label" for="import-text">
              Track List or CSV
            </label>
            <button
              type="button"
              class="btn btn-ghost btn-sm"
              onClick={() => fileRef.current?.click()}
            >
              <IconUpload size={14} /> Load File
            </button>
            <input
              ref={fileRef}
              id="import-file"
              name="import-file"
              type="file"
              accept=".csv,.txt"
              aria-label="Load CSV or text playlist file"
              class="sr-only"
              onChange={handleFileChange}
            />
          </div>

          <textarea
            id="import-text"
            class="text-area"
            rows={7}
            placeholder={'Arijit Singh - Kesariya\nThe Weeknd - Blinding Lights\nDaft Punk - Instant Crush'}
            value={rawText}
            onInput={(e) => setRawText((e.target as HTMLTextAreaElement).value)}
            required
          />

          <button type="submit" class="btn btn-primary btn-full btn-lg" disabled={loading || !rawText.trim()}>
            {loading ? <span class="spinner spinner-dark spinner-sm" /> : <IconImport size={18} />}
            {loading ? 'Parsing & Saving…' : 'Import Track List'}
          </button>
        </form>
      )}

      {error && (
        <div class="status-card status-err mt-3">
          <IconAlert size={16} />
          <div>{error}</div>
        </div>
      )}

      {warnings.length > 0 && (
        <div class="status-card status-warn mt-3">
          <IconAlert size={16} />
          <div>
            {warnings.map((w, i) => (
              <div key={i}>{w}</div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
