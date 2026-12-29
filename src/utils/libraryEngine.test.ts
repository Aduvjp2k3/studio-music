import test from 'node:test';
import assert from 'node:assert/strict';
import type { StudioTrack } from '../types/studio';
import {
  EMPTY_LISTENING_STATS,
  addTrackToPlaylistRecord,
  buildUpcomingContextTrackIds,
  createPlaylistRecord,
  deletePlaylistRecord,
  enqueueAddToQueue,
  enqueuePlayNext,
  formatTotalDuration,
  pruneTrackFromLibraryState,
  recordTrackPlay,
  removeQueueEntry,
  renamePlaylistRecord,
  reorderPlaylistTrack,
  reorderQueueEntry,
  resolveNextTrack,
  resolveSmartMixTracks,
  toggleTrackInPlaylistRecord,
} from './libraryEngine';

function makeTrack(id: string, overrides: Partial<StudioTrack> = {}): StudioTrack {
  return {
    id,
    title: `Track ${id}`,
    artist: `Artist ${id}`,
    genre: 'Electronic',
    bpm: 120,
    duration: 180,
    coverUrl: './assets/artwork-cover.webp',
    sourceType: 'upload',
    favorite: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    peaks: [0.5, 0.7],
    ...overrides,
  };
}

test('playlist CRUD: create, rename, add unique, toggle, reorder, delete', () => {
  const pl = createPlaylistRecord('  Late Night  ', ['t1', 't1', 't2'], '2026-01-01T00:00:00Z', 'pl-1');
  assert.equal(pl.name, 'Late Night');
  assert.deepEqual(pl.trackIds, ['t1', 't2']);

  let list = [pl];
  list = renamePlaylistRecord(list, 'pl-1', 'Night Drive', '2026-01-02T00:00:00Z');
  assert.equal(list[0].name, 'Night Drive');

  const addRes1 = addTrackToPlaylistRecord(list, 'pl-1', 't3');
  assert.equal(addRes1.added, true);
  assert.deepEqual(addRes1.playlists[0].trackIds, ['t1', 't2', 't3']);

  const addRes2 = addTrackToPlaylistRecord(addRes1.playlists, 'pl-1', 't3');
  assert.equal(addRes2.added, false);

  // Reorder up & down with bounds
  const movedUp = reorderPlaylistTrack(addRes1.playlists, 'pl-1', 2, 'up');
  assert.deepEqual(movedUp[0].trackIds, ['t1', 't3', 't2']);

  const movedOutOfBounds = reorderPlaylistTrack(movedUp, 'pl-1', 0, 'up');
  assert.deepEqual(movedOutOfBounds[0].trackIds, ['t1', 't3', 't2']);

  const toggledOff = toggleTrackInPlaylistRecord(movedUp, 'pl-1', 't3');
  assert.equal(toggledOff.present, false);
  assert.deepEqual(toggledOff.playlists[0].trackIds, ['t1', 't2']);

  const deleted = deletePlaylistRecord(toggledOff.playlists, 'pl-1');
  assert.equal(deleted.length, 0);
});

test('Up Next queue: playNext prepends, addToQueue appends, reorder & remove work', () => {
  let q = enqueueAddToQueue([], 't2', 'q2');
  q = enqueueAddToQueue(q, 't3', 'q3');
  q = enqueuePlayNext(q, 't1', 'q1');
  assert.deepEqual(
    q.map((e) => e.trackId),
    ['t1', 't2', 't3'],
  );

  q = reorderQueueEntry(q, 2, 'up');
  assert.deepEqual(
    q.map((e) => e.trackId),
    ['t1', 't3', 't2'],
  );

  q = removeQueueEntry(q, 'q3');
  assert.deepEqual(
    q.map((e) => e.trackId),
    ['t1', 't2'],
  );
});

test('resolveNextTrack consumes manual Up Next queue before active context and honors repeat/shuffle', () => {
  const queue = [
    { uid: 'q1', trackId: 't9' },
    { uid: 'q2', trackId: 't8' },
  ];
  const first = resolveNextTrack({
    queue,
    contextTrackIds: ['t1', 't2', 't3'],
    currentTrackId: 't1',
    shuffle: false,
    repeatMode: 'off',
  });
  assert.equal(first.nextTrackId, 't9');
  assert.equal(first.consumedFromQueue, true);
  assert.equal(first.nextQueue.length, 1);

  // When queue empty and at end of list with repeat off on auto-advance -> stops
  const endAuto = resolveNextTrack({
    queue: [],
    contextTrackIds: ['t1', 't2'],
    currentTrackId: 't2',
    shuffle: false,
    repeatMode: 'off',
    isAutoAdvance: true,
  });
  assert.equal(endAuto.nextTrackId, null);

  // When repeatMode is 'all' -> wraps to first
  const endWrap = resolveNextTrack({
    queue: [],
    contextTrackIds: ['t1', 't2'],
    currentTrackId: 't2',
    shuffle: false,
    repeatMode: 'all',
    isAutoAdvance: true,
  });
  assert.equal(endWrap.nextTrackId, 't1');

  // Shuffle never picks same track if > 1 track
  const shuffled = resolveNextTrack({
    queue: [],
    contextTrackIds: ['t1', 't2', 't3'],
    currentTrackId: 't1',
    shuffle: true,
    repeatMode: 'all',
    randomFn: () => 0.0,
  });
  assert.notEqual(shuffled.nextTrackId, 't1');
});

test('listening stats & smart mixes resolve recently played, most played, and favorites accurately', () => {
  const tracks = [
    makeTrack('t1', { favorite: false }),
    makeTrack('t2', { favorite: true }),
    makeTrack('t3', { favorite: true }),
  ];

  let stats = EMPTY_LISTENING_STATS;
  stats = recordTrackPlay(stats, 't1', '2026-01-01T10:00:00Z');
  stats = recordTrackPlay(stats, 't2', '2026-01-01T10:05:00Z');
  stats = recordTrackPlay(stats, 't1', '2026-01-01T10:10:00Z');
  stats = recordTrackPlay(stats, 't3', '2026-01-01T10:15:00Z');

  assert.equal(stats.playCounts.t1, 2);
  assert.equal(stats.playCounts.t2, 1);
  assert.equal(stats.playCounts.t3, 1);

  const recent = resolveSmartMixTracks('recent', tracks, stats);
  assert.deepEqual(
    recent.map((t) => t.id),
    ['t3', 't1', 't2'],
  );

  const mostPlayed = resolveSmartMixTracks('most-played', tracks, stats);
  assert.deepEqual(
    mostPlayed.map((t) => t.id),
    ['t1', 't3', 't2'],
  );

  const favs = resolveSmartMixTracks('favorites', tracks, stats);
  assert.deepEqual(
    favs.map((t) => t.id),
    ['t2', 't3'],
  );
});

test('pruneTrackFromLibraryState removes deleted track from playlists, queue, stats, and backHistory', () => {
  const pl = createPlaylistRecord('Mix', ['t1', 't2'], '2026-01-01T00:00:00Z', 'pl-1');
  const stats = recordTrackPlay(
    recordTrackPlay(EMPTY_LISTENING_STATS, 't1', '2026-01-01T10:00:00Z'),
    't2',
    '2026-01-01T10:05:00Z',
  );
  const pruned = pruneTrackFromLibraryState({
    trackId: 't1',
    playlists: [pl],
    queue: [
      { uid: 'q1', trackId: 't1' },
      { uid: 'q2', trackId: 't2' },
    ],
    stats,
    backHistory: ['t1', 't2'],
  });

  assert.deepEqual(pruned.playlists[0].trackIds, ['t2']);
  assert.deepEqual(
    pruned.queue.map((q) => q.trackId),
    ['t2'],
  );
  assert.equal(pruned.stats.playCounts.t1, undefined);
  assert.equal(pruned.stats.playCounts.t2, 1);
  assert.deepEqual(pruned.backHistory, ['t2']);
});

test('buildUpcomingContextTrackIds and formatTotalDuration helpers', () => {
  assert.deepEqual(buildUpcomingContextTrackIds(['t1', 't2', 't3'], 't2', 'off'), ['t3']);
  assert.deepEqual(buildUpcomingContextTrackIds(['t1', 't2', 't3'], 't2', 'all'), ['t3', 't1']);
  assert.equal(formatTotalDuration(45), '45s');
  assert.equal(formatTotalDuration(185), '3m 05s');
  assert.equal(formatTotalDuration(3720), '1h 2m');
});
