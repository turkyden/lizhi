import type { SongInfo } from '@/types';
import recordings from './recordings.json';

export interface Line {
  time: number;
  text: string;
}

export function parseLyrics(lrc: string): Line[] {
  const offset =
    Number(lrc.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] || 0) / 1000;
  const lines: Line[] = [];
  for (const row of lrc.split(/\r?\n/)) {
    const stamp = /\[(\d+):([0-5]\d)(?:[.:](\d+))?\]/g;
    const text = row.replace(stamp, '').trim();
    if (!text) continue;
    let match;
    while ((match = stamp.exec(row))) {
      const time =
        Number(match[1]) * 60 +
        Number(match[2]) +
        Number('0.' + (match[3] || 0));
      lines.push({ time: Math.max(0, time - offset), text });
    }
  }
  // Translations and backing vocals can share a timestamp.
  const grouped: Line[] = [];
  for (const line of lines.sort((a, b) => a.time - b.time)) {
    const last = grouped[grouped.length - 1];
    if (last && last.time === line.time) last.text += '\n' + line.text;
    else grouped.push(line);
  }
  return grouped.length >= 2 ? grouped : [];
}

interface Entry {
  duration: number;
  instrumental: boolean;
  syncedLyrics: string | null;
  artistName: string;
  trackName: string;
  albumName: string;
  id: number;
}
const known: Record<string, Record<string, number>> = recordings;
const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·，,。!?！？.、_-]/g, '');
const cache = new Map<string, Line[]>();
export async function lookup(
  song: SongInfo,
  duration: number,
  signal: AbortSignal,
) {
  const key = JSON.stringify([song.url, duration]);
  if (cache.has(key)) return cache.get(key)!;
  const album = song.artist.replace(/^专辑-/, '');
  // IDs were matched against this catalog's song, release and audio duration.
  const id = known[album]?.[song.name];
  const title = song.name.replace(/^李志\s*[-－]\s*/, '');
  const query = new URLSearchParams({
    artist_name: '李志',
    track_name: title,
    album_name: album,
    duration: String(Math.round(duration)),
  });
  const paths = [...(id ? ['get/' + id] : []), 'get-cached?' + query];
  for (const path of paths) {
    const response = await fetch('https://lrclib.net/api/' + path, { signal });
    if (response.status === 404) continue;
    if (!response.ok) throw Error(String(response.status));
    const item: Entry = await response.json();
    if (
      !Number.isFinite(item.duration) ||
      Math.abs(duration - item.duration) > 2 ||
      item.instrumental ||
      !item.syncedLyrics
    )
      continue;
    if (
      item.id !== id &&
      (normalize(item.trackName) !== normalize(title) ||
        normalize(item.albumName) !== normalize(album) ||
        !['李志', 'lizhi'].includes(normalize(item.artistName)))
    )
      continue;
    const lines = parseLyrics(item.syncedLyrics);
    if (lines.length) {
      cache.set(key, lines);
      return lines;
    }
  }
  return [];
}
