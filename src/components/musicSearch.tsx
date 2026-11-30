import type { SongList } from '@/types';
import { useState } from 'react';
import CommandPalette from 'react-cmdk/src/index';
import './musicSearch.css';

const navigation = [
  { title: '首页', href: '#/', icon: 'HomeIcon' },
  { title: '现场', href: '#/video', icon: 'SunIcon' },
  { title: '专辑', href: '#/', icon: 'MusicalNoteIcon' },
  {
    title: '参与贡献',
    href: 'https://github.com/turkyden/lizhi',
    icon: 'CodeBracketIcon',
  },
] as const;

const normalize = (text: string) => text.normalize('NFKC').trim().toLowerCase();
const albumName = (artist: string) => artist.replace(/^专辑-/, '');

function titleRank(title: string, query: string) {
  if (title === query) return 0;
  if (title.startsWith(query)) return 1;
  if (title.includes(query)) return 2;
  return 3;
}

interface Props {
  songs: SongList;
  onPlay: (index: number) => void;
  onClose: () => void;
}

export default function MusicSearch({ songs, onPlay, onClose }: Props) {
  const [search, setSearch] = useState('');
  const query = normalize(search);
  const terms = query.split(/\s+/);
  const albums = Array.from(new Set(songs.map((song) => song.artist)));
  const matchingAlbums = albums.filter((album) =>
    terms.every((term) => normalize(albumName(album)).includes(term)),
  );
  const tracks = query
    ? songs
        .map((song, index) => {
          const title = normalize(song.name);
          const album = normalize(albumName(song.artist));
          return {
            song,
            index,
            rank: titleRank(title, query),
            matches: terms.every(
              (term) => title.includes(term) || album.includes(term),
            ),
          };
        })
        .filter((track) => track.matches)
        .sort((a, b) => a.rank - b.rank)
    : [];
  const links = navigation.filter((link) =>
    normalize(link.title).includes(query),
  );
  const total = tracks.length + matchingAlbums.length + links.length;

  return (
    <div
      onKeyDownCapture={(event) => {
        if (
          (event.nativeEvent.isComposing ||
            event.nativeEvent.keyCode === 229) &&
          ['Enter', 'ArrowDown', 'ArrowUp', 'Escape'].includes(event.key)
        )
          event.stopPropagation();
      }}
    >
      <CommandPalette
        isOpen
        search={search}
        onChangeSearch={setSearch}
        onChangeOpen={(open) => {
          if (!open) onClose();
        }}
        placeholder="搜索歌曲、专辑或导航"
        footer={
          <div className="music-search-footer">
            <span>↑ ↓ 选择</span>
            <span>↵ 打开或播放</span>
            <span>Esc 返回</span>
          </div>
        }
      >
        {links.length > 0 && (
          <CommandPalette.List heading="导航">
            {links.map((link, i) => (
              <CommandPalette.ListItem
                key={link.title}
                index={i}
                href={link.href}
                target={link.title === '参与贡献' ? '_blank' : undefined}
                icon={link.icon}
                showType={false}
              >
                {link.title}
              </CommandPalette.ListItem>
            ))}
          </CommandPalette.List>
        )}
        {tracks.length > 0 && (
          <CommandPalette.List heading={`歌曲 · ${tracks.length}`}>
            {tracks.map(({ song, index }, i) => (
              <CommandPalette.ListItem
                key={index}
                index={links.length + i}
                showType={false}
                onClick={() => onPlay(index)}
              >
                <img
                  className="music-search-cover"
                  src={song.cover}
                  alt=""
                  loading="lazy"
                />
                <span className="music-search-track">
                  <strong>{song.name}</strong>
                  <small>{albumName(song.artist)}</small>
                </span>
                <span className="music-search-play" aria-hidden="true">
                  ▶
                </span>
              </CommandPalette.ListItem>
            ))}
          </CommandPalette.List>
        )}
        {matchingAlbums.length > 0 && (
          <CommandPalette.List heading={`专辑 · ${matchingAlbums.length}`}>
            {matchingAlbums.map((album, i) => (
              <CommandPalette.ListItem
                key={album}
                index={links.length + tracks.length + i}
                href={`#/album/${encodeURIComponent(album)}`}
                icon="Square3Stack3DIcon"
                showType={false}
              >
                {albumName(album)}
              </CommandPalette.ListItem>
            ))}
          </CommandPalette.List>
        )}
        {total === 0 && (
          <p className="music-search-empty" role="status">
            没有找到“{search.trim()}”的匹配项
          </p>
        )}
      </CommandPalette>
    </div>
  );
}
