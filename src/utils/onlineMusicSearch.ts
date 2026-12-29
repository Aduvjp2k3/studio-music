import type { OnlineSearchFilter, OnlineTrackResult } from '../types/studio';

export const AUDIUS_APP_NAME = 'YOUR_MUSIC';
export const AUDIUS_API_BASE = 'https://discoveryprovider.audius.co/v1';
export const ITUNES_SEARCH_BASE = 'https://itunes.apple.com/search';

const SEARCH_TIMEOUT_MS = 9000;
const TRENDING_CACHE_TTL_MS = 10 * 60 * 1000;

export const ONLINE_GENRE_CHIPS = [
  { id: 'trending', label: 'Trending', query: '' },
  { id: 'lofi', label: 'Lo-Fi', query: 'lofi chill' },
  { id: 'electronic', label: 'Electronic', query: 'electronic house' },
  { id: 'hiphop', label: 'Hip-Hop', query: 'hip hop beats' },
  { id: 'phonk', label: 'Phonk', query: 'phonk drift' },
  { id: 'pop', label: 'Pop', query: 'pop hits' },
  { id: 'vpop', label: 'V-Pop', query: 'vpop vietnamese' },
  { id: 'slowed', label: 'Slowed', query: 'slowed reverb' },
] as const;

interface AudiusRawArtwork {
  '150x150'?: string;
  '480x480'?: string;
  '1000x1000'?: string;
}

interface AudiusRawTrack {
  id?: string;
  title?: string;
  genre?: string;
  duration?: number;
  play_count?: number;
  permalink?: string;
  is_streamable?: boolean;
  artwork?: AudiusRawArtwork | null;
  user?: {
    name?: string;
    handle?: string;
  } | null;
}

interface ItunesRawTrack {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  primaryGenreName?: string;
  trackTimeMillis?: number;
  previewUrl?: string;
  artworkUrl100?: string;
  artworkUrl60?: string;
  trackViewUrl?: string;
}

export interface OnlineSearchOptions {
  filter?: OnlineSearchFilter;
  limit?: number;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export function upgradeItunesArtworkUrl(url: string | undefined): string {
  if (!url || typeof url !== 'string') return './assets/artwork-cover.webp';
  return url
    .replace(/^http:\/\//i, 'https://')
    .replace(/\/(\d+)x(\d+)bb\.(jpg|png|webp)$/i, '/600x600bb.$3');
}

export function normalizeAudiusTrack(raw: AudiusRawTrack): OnlineTrackResult | null {
  if (!raw || !raw.id || !raw.title) return null;
  if (raw.is_streamable === false) return null;

  const id = String(raw.id).trim();
  const title = String(raw.title).trim();
  if (!id || !title) return null;

  const artist =
    (typeof raw.user?.name === 'string' && raw.user.name.trim()) ||
    (typeof raw.user?.handle === 'string' && raw.user.handle.trim()) ||
    'Audius Artist';
  const coverUrl =
    raw.artwork?.['480x480'] ||
    raw.artwork?.['1000x1000'] ||
    raw.artwork?.['150x150'] ||
    './assets/artwork-cover.webp';
  const duration =
    typeof raw.duration === 'number' && Number.isFinite(raw.duration) && raw.duration > 0
      ? Math.round(raw.duration)
      : 180;

  return {
    id: `audius-${id}`,
    provider: 'audius',
    title,
    artist,
    genre: (raw.genre || 'Electronic').trim() || 'Electronic',
    duration,
    coverUrl,
    streamUrl: `${AUDIUS_API_BASE}/tracks/${encodeURIComponent(id)}/stream?app_name=${AUDIUS_APP_NAME}`,
    isFullTrack: true,
    externalUrl: raw.permalink ? `https://audius.co${raw.permalink}` : undefined,
    playCount: typeof raw.play_count === 'number' ? raw.play_count : undefined,
  };
}

export function normalizeItunesTrack(raw: ItunesRawTrack): OnlineTrackResult | null {
  if (!raw || !raw.trackId || !raw.trackName || !raw.previewUrl) return null;
  const previewUrl = String(raw.previewUrl).trim().replace(/^http:\/\//i, 'https://');
  if (!/^https:\/\//i.test(previewUrl)) return null;

  const title = String(raw.trackName).trim();
  const artist = (raw.artistName || 'Unknown Artist').trim();
  if (!title) return null;

  const fullDurationSec =
    typeof raw.trackTimeMillis === 'number' && raw.trackTimeMillis > 0
      ? Math.round(raw.trackTimeMillis / 1000)
      : 30;

  return {
    id: `itunes-${raw.trackId}`,
    provider: 'itunes',
    title,
    artist,
    album: raw.collectionName?.trim() || undefined,
    genre: (raw.primaryGenreName || 'Music').trim() || 'Music',
    // Playback preview is ~30s while full track length metadata helps users identify songs
    duration: Math.min(30, fullDurationSec) || 30,
    coverUrl: upgradeItunesArtworkUrl(raw.artworkUrl100 || raw.artworkUrl60),
    streamUrl: previewUrl,
    isFullTrack: false,
    fullTrackQuery: `${artist} - ${title} official audio`,
    externalUrl: raw.trackViewUrl,
  };
}

function dedupeKey(item: OnlineTrackResult): string {
  return `${item.artist.toLowerCase().replace(/[^a-z0-9]+/g, '')}::${item.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')}`;
}

export function mergeOnlineSearchResults(
  audiusItems: OnlineTrackResult[],
  itunesItems: OnlineTrackResult[],
  filter: OnlineSearchFilter = 'all',
  limit = 24,
): OnlineTrackResult[] {
  if (filter === 'full') return audiusItems.slice(0, limit);
  if (filter === 'catalog') return itunesItems.slice(0, limit);

  // Interleave full-length Audius tracks and mainstream iTunes catalog cleanly without duplicates
  const merged: OnlineTrackResult[] = [];
  const seen = new Set<string>();
  const maxLen = Math.max(audiusItems.length, itunesItems.length);

  for (let i = 0; i < maxLen && merged.length < limit; i++) {
    const candidates = [audiusItems[i], itunesItems[i]];
    for (const item of candidates) {
      if (!item || merged.length >= limit) continue;
      const key = dedupeKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
  }

  return merged;
}

async function fetchJson<T>(
  url: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<T> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const onExternalAbort = () => controller?.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchFn(url, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    if (timer !== null) clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

let trendingCache: { savedAt: number; tracks: OnlineTrackResult[] } | null = null;

export async function fetchTrendingOnlineMusic(
  options: Omit<OnlineSearchOptions, 'filter'> = {},
): Promise<OnlineTrackResult[]> {
  const limit = options.limit ?? 14;
  const fetchFn = options.fetchFn || fetch;
  const timeoutMs = options.timeoutMs ?? SEARCH_TIMEOUT_MS;

  if (!options.fetchFn && trendingCache && Date.now() - trendingCache.savedAt < TRENDING_CACHE_TTL_MS) {
    return trendingCache.tracks.slice(0, limit);
  }

  const url = `${AUDIUS_API_BASE}/tracks/trending?app_name=${AUDIUS_APP_NAME}&limit=${Math.min(25, limit + 4)}`;
  const payload = await fetchJson<{ data?: AudiusRawTrack[] }>(
    url,
    fetchFn,
    timeoutMs,
    options.signal,
  );
  const rawList = Array.isArray(payload?.data) ? payload.data : [];
  const normalized = rawList
    .map(normalizeAudiusTrack)
    .filter((item): item is OnlineTrackResult => item !== null)
    .slice(0, limit);

  if (!options.fetchFn && normalized.length > 0) {
    trendingCache = { savedAt: Date.now(), tracks: normalized };
  }
  return normalized;
}

export async function searchOnlineMusic(
  rawQuery: string,
  options: OnlineSearchOptions = {},
): Promise<{ results: OnlineTrackResult[]; partialError?: string }> {
  const query = rawQuery.trim();
  const filter = options.filter ?? 'all';
  const limit = options.limit ?? 24;
  const fetchFn = options.fetchFn || fetch;
  const timeoutMs = options.timeoutMs ?? SEARCH_TIMEOUT_MS;

  if (!query) {
    const trending = await fetchTrendingOnlineMusic({
      limit: Math.min(16, limit),
      fetchFn,
      timeoutMs,
      signal: options.signal,
    });
    return { results: trending };
  }

  const perProviderLimit = filter === 'all' ? Math.ceil(limit * 0.7) : limit;
  const wantAudius = filter === 'all' || filter === 'full';
  const wantItunes = filter === 'all' || filter === 'catalog';

  const audiusPromise: Promise<OnlineTrackResult[]> = wantAudius
    ? fetchJson<{ data?: AudiusRawTrack[] }>(
        `${AUDIUS_API_BASE}/tracks/search?query=${encodeURIComponent(query)}&app_name=${AUDIUS_APP_NAME}&limit=${perProviderLimit}`,
        fetchFn,
        timeoutMs,
        options.signal,
      ).then((payload) =>
        (Array.isArray(payload?.data) ? payload.data : [])
          .map(normalizeAudiusTrack)
          .filter((item): item is OnlineTrackResult => item !== null),
      )
    : Promise.resolve([]);

  const itunesPromise: Promise<OnlineTrackResult[]> = wantItunes
    ? fetchJson<{ results?: ItunesRawTrack[] }>(
        `${ITUNES_SEARCH_BASE}?term=${encodeURIComponent(query)}&media=music&entity=song&limit=${perProviderLimit}`,
        fetchFn,
        timeoutMs,
        options.signal,
      ).then((payload) =>
        (Array.isArray(payload?.results) ? payload.results : [])
          .map(normalizeItunesTrack)
          .filter((item): item is OnlineTrackResult => item !== null),
      )
    : Promise.resolve([]);

  const [audiusSettled, itunesSettled] = await Promise.allSettled([audiusPromise, itunesPromise]);

  const audiusItems = audiusSettled.status === 'fulfilled' ? audiusSettled.value : [];
  const itunesItems = itunesSettled.status === 'fulfilled' ? itunesSettled.value : [];

  const bothFailed =
    (wantAudius && audiusSettled.status === 'rejected') &&
    (wantItunes && itunesSettled.status === 'rejected');
  const singleFailed =
    (wantAudius && !wantItunes && audiusSettled.status === 'rejected') ||
    (wantItunes && !wantAudius && itunesSettled.status === 'rejected');

  if (bothFailed || singleFailed) {
    const err =
      audiusSettled.status === 'rejected'
        ? audiusSettled.reason
        : itunesSettled.status === 'rejected'
          ? itunesSettled.reason
          : new Error('Online search failed');
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new Error(err instanceof Error ? err.message : 'Unable to search online music');
  }

  const results = mergeOnlineSearchResults(audiusItems, itunesItems, filter, limit);
  const partialError =
    (wantAudius && audiusSettled.status === 'rejected') ||
    (wantItunes && itunesSettled.status === 'rejected')
      ? 'One music catalog was unavailable — showing results from the live catalog.'
      : undefined;

  return { results, partialError };
}
