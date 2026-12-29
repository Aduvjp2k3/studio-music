import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AUDIUS_API_BASE,
  ITUNES_SEARCH_BASE,
  fetchTrendingOnlineMusic,
  mergeOnlineSearchResults,
  normalizeAudiusTrack,
  normalizeItunesTrack,
  searchOnlineMusic,
  upgradeItunesArtworkUrl,
} from './onlineMusicSearch.ts';

function mockJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('onlineMusicSearch', () => {
  it('upgrades iTunes artwork URLs to high-res HTTPS 600x600', () => {
    assert.equal(
      upgradeItunesArtworkUrl('http://is1-ssl.mzstatic.com/image/thumb/100x100bb.jpg'),
      'https://is1-ssl.mzstatic.com/image/thumb/600x600bb.jpg',
    );
  });

  it('normalizes Audius full tracks and skips non-streamable items', () => {
    const valid = normalizeAudiusTrack({
      id: 'YmJWK',
      title: 'Lofi Midnight Mix',
      genre: 'Electronic',
      duration: 245,
      play_count: 1420,
      artwork: { '480x480': 'https://cdn.example/art.jpg' },
      user: { name: 'Kirby' },
    });
    assert.ok(valid);
    assert.equal(valid.id, 'audius-YmJWK');
    assert.equal(valid.isFullTrack, true);
    assert.equal(valid.artist, 'Kirby');
    assert.ok(valid.streamUrl.includes('/tracks/YmJWK/stream'));

    const unstreamable = normalizeAudiusTrack({
      id: 'X1',
      title: 'Locked Track',
      is_streamable: false,
    });
    assert.equal(unstreamable, null);
  });

  it('normalizes iTunes catalog items with yt-dlp full-track query metadata', () => {
    const item = normalizeItunesTrack({
      trackId: 12345,
      trackName: 'Blinding Lights',
      artistName: 'The Weeknd',
      collectionName: 'After Hours',
      primaryGenreName: 'R&B/Soul',
      trackTimeMillis: 200040,
      previewUrl: 'https://audio-ssl.itunes.apple.com/preview.m4a',
      artworkUrl100: 'https://is1.mzstatic.com/100x100bb.jpg',
    });
    assert.ok(item);
    assert.equal(item.id, 'itunes-12345');
    assert.equal(item.isFullTrack, false);
    assert.equal(item.coverUrl, 'https://is1.mzstatic.com/600x600bb.jpg');
    assert.equal(item.fullTrackQuery, 'The Weeknd - Blinding Lights official audio');
  });

  it('merges and deduplicates Audius + iTunes results while respecting filters', () => {
    const a1 = normalizeAudiusTrack({
      id: 'a1',
      title: 'Starboy',
      duration: 210,
      user: { name: 'The Weeknd' },
    })!;
    const a2 = normalizeAudiusTrack({
      id: 'a2',
      title: 'Midnight Drive',
      duration: 195,
      user: { name: 'Kairo' },
    })!;
    const i1 = normalizeItunesTrack({
      trackId: 1,
      trackName: 'Starboy',
      artistName: 'The Weeknd',
      previewUrl: 'https://audio.example/1.m4a',
    })!;
    const i2 = normalizeItunesTrack({
      trackId: 2,
      trackName: 'Save Your Tears',
      artistName: 'The Weeknd',
      previewUrl: 'https://audio.example/2.m4a',
    })!;

    const all = mergeOnlineSearchResults([a1, a2], [i1, i2], 'all');
    assert.equal(all.length, 3);
    assert.equal(all[0].id, 'audius-a1'); // Full Audius track kept over duplicate iTunes preview
    assert.equal(all.some((t) => t.id === 'itunes-2'), true);

    const fullOnly = mergeOnlineSearchResults([a1, a2], [i1, i2], 'full');
    assert.deepEqual(
      fullOnly.map((t) => t.provider),
      ['audius', 'audius'],
    );
  });

  it('survives when one provider fails and still returns results from the healthy provider', async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.startsWith(AUDIUS_API_BASE)) {
        return new Response('Service Unavailable', { status: 503 });
      }
      if (url.startsWith(ITUNES_SEARCH_BASE)) {
        return mockJson({
          results: [
            {
              trackId: 99,
              trackName: 'Lạc Trôi',
              artistName: 'Sơn Tùng M-TP',
              previewUrl: 'https://audio.example/lactroi.m4a',
              artworkUrl100: 'https://art.example/100x100bb.jpg',
            },
          ],
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const { results, partialError } = await searchOnlineMusic('Lạc Trôi', { fetchFn: fakeFetch });
    assert.equal(results.length, 1);
    assert.equal(results[0].title, 'Lạc Trôi');
    assert.ok(partialError);
  });

  it('loads trending tracks when searching with an empty query', async () => {
    const fakeFetch: typeof fetch = async (input) => {
      assert.ok(String(input).includes('/tracks/trending'));
      return mockJson({
        data: [
          {
            id: 'trend1',
            title: 'Sunset Bounce',
            duration: 215,
            user: { name: 'Luna' },
          },
        ],
      });
    };

    const list = await fetchTrendingOnlineMusic({ fetchFn: fakeFetch });
    assert.equal(list.length, 1);
    assert.equal(list[0].title, 'Sunset Bounce');
  });
});
