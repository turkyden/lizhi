import type { SongInfo, SongList } from '@/types';

export interface Playlist {
  id: string;
  name: string;
  tracks: string[];
}
export interface Library {
  liked: string[];
  playlists: Playlist[];
  recommendation?: { day: string; batch: number; tracks: string[] };
}
export const storageKey = 'lizhi.library.v1';
export const emptyLibrary: Library = { liked: [], playlists: [] };

export function readLibrary(): Library {
  const raw = localStorage.getItem(storageKey);
  if (!raw) return emptyLibrary;
  const value = JSON.parse(raw);
  const ids = (items: unknown): items is string[] =>
    Array.isArray(items) && items.every((id) => typeof id === 'string');
  if (
    !value ||
    !ids(value.liked) ||
    (value.recommendation !== undefined &&
      (!value.recommendation ||
        typeof value.recommendation.day !== 'string' ||
        !Number.isSafeInteger(value.recommendation.batch) ||
        !ids(value.recommendation.tracks))) ||
    !Array.isArray(value.playlists) ||
    !value.playlists.every(
      (p: Playlist) =>
        p &&
        typeof p.id === 'string' &&
        typeof p.name === 'string' &&
        ids(p.tracks),
    )
  ) {
    throw new Error('Invalid music library');
  }
  return value;
}

// The same recording may be served by different CDN hosts.
export const trackId = (song: SongInfo) => {
  const path = new URL(song.url, document.baseURI).pathname;
  const start = path.indexOf('/audio/');
  return start < 0 ? song.url : path.slice(start);
};

export function localDay(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].join('-');
}

export function dailyMix(catalog: SongList, date: string): SongList {
  let seed = 2166136261;
  for (const char of date)
    seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  const shuffled = [...catalog];
  for (let i = shuffled.length - 1; i > 0; i--) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const j = Math.floor((seed / 4294967296) * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const picked: SongList = [];
  const albums = new Set<string>();
  const titles = new Set<string>();
  const recordings = new Set<string>();
  for (const pass of [0, 1, 2]) {
    for (const song of shuffled) {
      const id = trackId(song);
      const title = song.name.normalize('NFKC').trim().toLowerCase();
      if (
        recordings.has(id) ||
        (pass === 0 && albums.has(song.artist)) ||
        (pass < 2 && titles.has(title))
      )
        continue;
      picked.push(song);
      albums.add(song.artist);
      titles.add(title);
      recordings.add(id);
      if (picked.length === 10) return picked;
    }
  }
  return picked;
}
