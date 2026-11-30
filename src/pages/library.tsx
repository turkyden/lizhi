import PlayerContext from '@/contexts/playerContext';
import { SongActions, useLibrary } from '@/library/Library';
import { dailyMix, localDay, trackId } from '@/library/model';
import { useContext, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'umi';

export default function LibraryPage() {
  const { section, id } = useParams();
  const { songList, play } = useContext(PlayerContext);
  const { data, edit, update } = useLibrary();
  const [day, setDay] = useState(localDay);
  useEffect(() => {
    let timer: number;
    const refresh = () => {
      window.clearTimeout(timer);
      const now = new Date(),
        midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      setDay(localDay(now));
      timer = window.setTimeout(
        refresh,
        midnight.getTime() - now.getTime() + 50,
      );
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const byId = useMemo(
    () => new Map(songList.map((song) => [trackId(song), song])),
    [songList],
  );
  const saved =
    data.recommendation?.day === day ? data.recommendation : undefined;
  const today = useMemo(() => {
    const resolved = saved?.tracks.flatMap((id) => byId.get(id) ?? []);
    return resolved?.length === Math.min(10, byId.size)
      ? resolved
      : dailyMix(songList, day);
  }, [saved, byId, songList, day]);

  function refreshMix() {
    const previous = new Set(today.map(trackId));
    const names = new Set(today.map((song) => song.name));
    const freshTitles = songList.filter((song) => !names.has(song.name));
    const freshTracks = songList.filter((song) => !previous.has(trackId(song)));
    const pool =
      freshTitles.length >= 10
        ? freshTitles
        : freshTracks.length >= 10
        ? freshTracks
        : songList;
    const batch = (saved?.batch ?? 0) + 1;
    const tracks = dailyMix(pool, day + '/' + batch).map(trackId);
    update((d) => ({ ...d, recommendation: { day, batch, tracks } }));
  }
  const playlist = data.playlists.find((p) => p.id === id);
  if (section === 'playlists' && !playlist)
    return (
      <section className="lib-page">
        <header className="lib-heading">
          <h1>我的歌单</h1>
          <button className="lib-primary" onClick={() => edit({ kind: 'new' })}>
            ＋ 新建歌单
          </button>
        </header>
        {!data.playlists.length && (
          <p className="lib-empty">
            创建第一张歌单，再点歌曲旁的「＋」加入歌曲。
          </p>
        )}
        <div className="lib-grid">
          {data.playlists.map((p) => {
            const cover = p.tracks.map((k) => byId.get(k)?.cover).find(Boolean);
            return (
              <Link
                key={p.id}
                className="lib-tile"
                to={'/library/playlists/' + p.id}
              >
                <span className="lib-art">
                  {cover ? <img alt="" src={cover} /> : '♫'}
                </span>
                <strong>{p.name}</strong>
                <small>{p.tracks.length} 首</small>
              </Link>
            );
          })}
        </div>
      </section>
    );

  const daily = section === 'daily';
  const title = daily ? '今日 10 首' : playlist?.name ?? '我喜欢';
  const tracks = daily
    ? today
    : (playlist?.tracks ?? data.liked).flatMap((k) => byId.get(k) ?? []);
  return (
    <section className="lib-page">
      {playlist && (
        <Link className="lib-back" to="/library/playlists">
          ← 我的歌单
        </Link>
      )}
      <header className="lib-hero">
        <div className="lib-mosaic" aria-hidden="true">
          {tracks.length ? (
            tracks
              .slice(0, 4)
              .map((song) => (
                <img key={trackId(song)} src={song.cover} alt="" />
              ))
          ) : (
            <span>{playlist ? '♫' : '♥'}</span>
          )}
        </div>
        <div>
          <small>
            {daily
              ? new Date().toLocaleDateString('zh-CN', {
                  month: 'long',
                  day: 'numeric',
                  weekday: 'long',
                })
              : playlist
              ? '自建歌单'
              : '个人收藏'}
          </small>
          <h1>{title}</h1>
          <p>
            {tracks.length} 首{daily ? ' · 每天更新' : ''}
          </p>
        </div>
      </header>
      <div className="lib-toolbar">
        <button
          className="lib-primary"
          disabled={!tracks.length}
          onClick={() => play(tracks, 0)}
        >
          ▶ 播放全部
        </button>
        {daily && (
          <button
            className="lib-secondary"
            disabled={songList.length < 2}
            onClick={refreshMix}
          >
            ↻ 换一批
          </button>
        )}
        {playlist && (
          <>
            <button
              className="lib-secondary"
              onClick={() => edit({ kind: 'rename', list: playlist })}
            >
              重命名
            </button>
            <button
              className="lib-secondary"
              onClick={() => edit({ kind: 'delete', list: playlist })}
            >
              删除歌单
            </button>
          </>
        )}
      </div>
      {!tracks.length && (
        <p className="lib-empty">
          {daily
            ? '曲库尚未加载'
            : playlist
            ? '点歌曲旁的「＋」，把它加入这张歌单。'
            : '点歌曲旁的「♡」，喜欢的版本就会出现在这里。'}
        </p>
      )}
      {tracks.map((song, i) => (
        <div className="lib-row" key={trackId(song)}>
          <button
            className="lib-track"
            onClick={() => play(tracks, i)}
            aria-label={'播放 ' + song.name + ' ' + song.artist}
          >
            <small>{String(i + 1).padStart(2, '0')}</small>
            <img src={song.cover} loading="lazy" alt="" />
            <span>
              <strong>{song.name}</strong>
              <small>{song.artist.replace(/^专辑-/, '')}</small>
            </span>
          </button>
          <SongActions song={song} />
          {playlist && (
            <button
              className="lib-remove"
              title="从歌单移除"
              aria-label={'从歌单移除 ' + song.name}
              onClick={() =>
                update((d) => ({
                  ...d,
                  playlists: d.playlists.map((p) =>
                    p.id === playlist.id
                      ? {
                          ...p,
                          tracks: p.tracks.filter((k) => k !== trackId(song)),
                        }
                      : p,
                  ),
                }))
              }
            >
              −
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
