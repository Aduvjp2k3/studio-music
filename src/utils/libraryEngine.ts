import type {
  ListeningStats,
  PlaybackContextSource,
  QueueEntry,
  RepeatMode,
  SmartMixId,
  StudioTrack,
  UserPlaylist,
} from '../types/studio';

export const EMPTY_LISTENING_STATS: ListeningStats = {
  playCounts: {},
  lastPlayedAt: {},
  recentHistory: [],
};

const MAX_RECENT_HISTORY = 60;

export function createPlaylistRecord(
  name: string,
  initialTrackIds: string[] = [],
  nowIso = new Date().toISOString(),
  idOverride?: string,
): UserPlaylist {
  const cleaned = name.trim();
  const uniqueIds = Array.from(new Set(initialTrackIds.filter(Boolean)));
  return {
    id: idOverride ?? `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleaned || 'Untitled Playlist',
    trackIds: uniqueIds,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function renamePlaylistRecord(
  playlists: UserPlaylist[],
  playlistId: string,
  nextName: string,
  nowIso = new Date().toISOString(),
): UserPlaylist[] {
  const cleaned = nextName.trim();
  if (!cleaned) return playlists;
  return playlists.map((pl) =>
    pl.id === playlistId ? { ...pl, name: cleaned, updatedAt: nowIso } : pl,
  );
}

export function deletePlaylistRecord(
  playlists: UserPlaylist[],
  playlistId: string,
): UserPlaylist[] {
  return playlists.filter((pl) => pl.id !== playlistId);
}

export function addTrackToPlaylistRecord(
  playlists: UserPlaylist[],
  playlistId: string,
  trackId: string,
  nowIso = new Date().toISOString(),
): { playlists: UserPlaylist[]; added: boolean } {
  let added = false;
  const next = playlists.map((pl) => {
    if (pl.id !== playlistId) return pl;
    if (pl.trackIds.includes(trackId)) return pl;
    added = true;
    return {
      ...pl,
      trackIds: [...pl.trackIds, trackId],
      updatedAt: nowIso,
    };
  });
  return { playlists: next, added };
}

export function removeTrackFromPlaylistRecord(
  playlists: UserPlaylist[],
  playlistId: string,
  trackId: string,
  nowIso = new Date().toISOString(),
): UserPlaylist[] {
  return playlists.map((pl) => {
    if (pl.id !== playlistId) return pl;
    if (!pl.trackIds.includes(trackId)) return pl;
    return {
      ...pl,
      trackIds: pl.trackIds.filter((id) => id !== trackId),
      updatedAt: nowIso,
    };
  });
}

export function toggleTrackInPlaylistRecord(
  playlists: UserPlaylist[],
  playlistId: string,
  trackId: string,
  nowIso = new Date().toISOString(),
): { playlists: UserPlaylist[]; present: boolean } {
  const target = playlists.find((pl) => pl.id === playlistId);
  if (!target) return { playlists, present: false };
  if (target.trackIds.includes(trackId)) {
    return {
      playlists: removeTrackFromPlaylistRecord(playlists, playlistId, trackId, nowIso),
      present: false,
    };
  }
  const { playlists: next } = addTrackToPlaylistRecord(playlists, playlistId, trackId, nowIso);
  return { playlists: next, present: true };
}

export function moveArrayItem<T>(items: T[], index: number, direction: 'up' | 'down'): T[] {
  if (index < 0 || index >= items.length) return items;
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= items.length) return items;
  const copy = [...items];
  const [moved] = copy.splice(index, 1);
  copy.splice(targetIndex, 0, moved);
  return copy;
}

export function reorderPlaylistTrack(
  playlists: UserPlaylist[],
  playlistId: string,
  index: number,
  direction: 'up' | 'down',
  nowIso = new Date().toISOString(),
): UserPlaylist[] {
  return playlists.map((pl) => {
    if (pl.id !== playlistId) return pl;
    const reordered = moveArrayItem(pl.trackIds, index, direction);
    if (reordered === pl.trackIds) return pl;
    return { ...pl, trackIds: reordered, updatedAt: nowIso };
  });
}

export function makeQueueEntry(trackId: string, uidOverride?: string): QueueEntry {
  return {
    uid: uidOverride ?? `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    trackId,
  };
}

export function enqueuePlayNext(
  queue: QueueEntry[],
  trackId: string,
  uidOverride?: string,
): QueueEntry[] {
  return [makeQueueEntry(trackId, uidOverride), ...queue];
}

export function enqueueAddToQueue(
  queue: QueueEntry[],
  trackId: string,
  uidOverride?: string,
): QueueEntry[] {
  return [...queue, makeQueueEntry(trackId, uidOverride)];
}

export function enqueueBatchToQueue(queue: QueueEntry[], trackIds: string[]): QueueEntry[] {
  if (trackIds.length === 0) return queue;
  const added = trackIds.map((id, i) =>
    makeQueueEntry(id, `q-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`),
  );
  return [...queue, ...added];
}

export function removeQueueEntry(queue: QueueEntry[], uid: string): QueueEntry[] {
  return queue.filter((entry) => entry.uid !== uid);
}

export function reorderQueueEntry(
  queue: QueueEntry[],
  index: number,
  direction: 'up' | 'down',
): QueueEntry[] {
  return moveArrayItem(queue, index, direction);
}

export function recordTrackPlay(
  stats: ListeningStats,
  trackId: string,
  nowIso = new Date().toISOString(),
): ListeningStats {
  const prevCount = stats.playCounts[trackId] ?? 0;
  return {
    playCounts: {
      ...stats.playCounts,
      [trackId]: prevCount + 1,
    },
    lastPlayedAt: {
      ...stats.lastPlayedAt,
      [trackId]: nowIso,
    },
    recentHistory: [{ trackId, playedAt: nowIso }, ...stats.recentHistory].slice(
      0,
      MAX_RECENT_HISTORY,
    ),
  };
}

export function resolveSmartMixTracks(
  mixId: SmartMixId,
  tracks: StudioTrack[],
  stats: ListeningStats,
): StudioTrack[] {
  if (tracks.length === 0) return [];
  const byId = new Map(tracks.map((t) => [t.id, t]));

  if (mixId === 'favorites') {
    return tracks.filter((t) => t.favorite);
  }

  if (mixId === 'recent') {
    const seen = new Set<string>();
    const ordered: StudioTrack[] = [];
    for (const entry of stats.recentHistory) {
      if (seen.has(entry.trackId)) continue;
      const track = byId.get(entry.trackId);
      if (track) {
        seen.add(entry.trackId);
        ordered.push(track);
      }
    }
    return ordered;
  }

  // 'most-played'
  return tracks
    .filter((t) => (stats.playCounts[t.id] ?? 0) > 0)
    .sort((a, b) => {
      const diff = (stats.playCounts[b.id] ?? 0) - (stats.playCounts[a.id] ?? 0);
      if (diff !== 0) return diff;
      const aTime = stats.lastPlayedAt[a.id] ?? '';
      const bTime = stats.lastPlayedAt[b.id] ?? '';
      return bTime.localeCompare(aTime);
    });
}

export function resolvePlaylistTracks(
  playlist: UserPlaylist,
  tracks: StudioTrack[],
): StudioTrack[] {
  const byId = new Map(tracks.map((t) => [t.id, t]));
  const result: StudioTrack[] = [];
  for (const id of playlist.trackIds) {
    const found = byId.get(id);
    if (found) result.push(found);
  }
  return result;
}

export function getActiveSourceTrackIds(
  tracks: StudioTrack[],
  playlists: UserPlaylist[],
  stats: ListeningStats,
  source: PlaybackContextSource | null,
): string[] {
  const validIds = new Set(tracks.map((t) => t.id));
  if (!source || source.type === 'vault') {
    return tracks.map((t) => t.id);
  }
  if (source.type === 'playlist' && source.id) {
    const pl = playlists.find((p) => p.id === source.id);
    if (pl) {
      const ids = pl.trackIds.filter((id) => validIds.has(id));
      if (ids.length > 0) return ids;
    }
  }
  if (source.type === 'smart-mix' && source.id) {
    const mixTracks = resolveSmartMixTracks(source.id as SmartMixId, tracks, stats);
    if (mixTracks.length > 0) return mixTracks.map((t) => t.id);
  }
  if (source.trackIds && source.trackIds.length > 0) {
    const filtered = source.trackIds.filter((id) => validIds.has(id));
    if (filtered.length > 0) return filtered;
  }
  return tracks.map((t) => t.id);
}

export interface NextTrackResolution {
  nextTrackId: string | null;
  nextQueue: QueueEntry[];
  consumedFromQueue: boolean;
}

export function resolveNextTrack(params: {
  queue: QueueEntry[];
  contextTrackIds: string[];
  currentTrackId: string | null;
  shuffle: boolean;
  repeatMode: RepeatMode;
  isAutoAdvance?: boolean;
  randomFn?: () => number;
}): NextTrackResolution {
  const {
    queue,
    contextTrackIds,
    currentTrackId,
    shuffle,
    repeatMode,
    isAutoAdvance = false,
    randomFn = Math.random,
  } = params;

  // 1. Always consume manual Up Next queue first (FIFO)
  if (queue.length > 0) {
    const [head, ...rest] = queue;
    return {
      nextTrackId: head.trackId,
      nextQueue: rest,
      consumedFromQueue: true,
    };
  }

  if (contextTrackIds.length === 0) {
    return { nextTrackId: null, nextQueue: queue, consumedFromQueue: false };
  }

  const idx = currentTrackId ? contextTrackIds.indexOf(currentTrackId) : -1;

  if (shuffle && contextTrackIds.length > 1) {
    let pick = Math.floor(randomFn() * contextTrackIds.length);
    if (pick === idx) {
      pick = (idx + 1) % contextTrackIds.length;
    }
    return {
      nextTrackId: contextTrackIds[pick],
      nextQueue: queue,
      consumedFromQueue: false,
    };
  }

  if (idx < 0) {
    return {
      nextTrackId: contextTrackIds[0],
      nextQueue: queue,
      consumedFromQueue: false,
    };
  }

  if (idx + 1 < contextTrackIds.length) {
    return {
      nextTrackId: contextTrackIds[idx + 1],
      nextQueue: queue,
      consumedFromQueue: false,
    };
  }

  // At end of context list
  if (!isAutoAdvance || repeatMode === 'all') {
    return {
      nextTrackId: contextTrackIds[0],
      nextQueue: queue,
      consumedFromQueue: false,
    };
  }

  return { nextTrackId: null, nextQueue: queue, consumedFromQueue: false };
}

export function buildUpcomingContextTrackIds(
  contextTrackIds: string[],
  currentTrackId: string | null,
  repeatMode: RepeatMode,
  limit = 16,
): string[] {
  if (contextTrackIds.length === 0) return [];
  const idx = currentTrackId ? contextTrackIds.indexOf(currentTrackId) : -1;
  if (idx < 0) {
    return contextTrackIds.slice(0, limit);
  }
  const after = contextTrackIds.slice(idx + 1);
  if (repeatMode === 'all') {
    const wrapped = contextTrackIds.slice(0, idx);
    return [...after, ...wrapped].slice(0, limit);
  }
  return after.slice(0, limit);
}

export function pruneTrackFromLibraryState(params: {
  trackId: string;
  playlists: UserPlaylist[];
  queue: QueueEntry[];
  stats: ListeningStats;
  backHistory: string[];
}): {
  playlists: UserPlaylist[];
  queue: QueueEntry[];
  stats: ListeningStats;
  backHistory: string[];
} {
  const { trackId, playlists, queue, stats, backHistory } = params;
  const nextPlayCounts = { ...stats.playCounts };
  delete nextPlayCounts[trackId];
  const nextLastPlayedAt = { ...stats.lastPlayedAt };
  delete nextLastPlayedAt[trackId];

  return {
    playlists: playlists.map((pl) =>
      pl.trackIds.includes(trackId)
        ? { ...pl, trackIds: pl.trackIds.filter((id) => id !== trackId) }
        : pl,
    ),
    queue: queue.filter((entry) => entry.trackId !== trackId),
    stats: {
      playCounts: nextPlayCounts,
      lastPlayedAt: nextLastPlayedAt,
      recentHistory: stats.recentHistory.filter((entry) => entry.trackId !== trackId),
    },
    backHistory: backHistory.filter((id) => id !== trackId),
  };
}

export function formatTotalDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}h ${mins}m`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${secs}s`;
}
