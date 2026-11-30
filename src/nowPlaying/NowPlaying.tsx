import type { SongInfo, SongList } from '@/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactJkMusicPlayerInstance } from 'react-jinke-music-player';
import { lookup, type Line } from './lyrics';
import './style.css';

const clock = (s: number) =>
  Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
type LyricsState = {
  status: 'loading' | 'missing' | 'error' | 'ready';
  lines: Line[];
};

function Lyrics({
  song,
  duration,
  time,
}: {
  song: SongInfo;
  duration: number;
  time: number;
}) {
  const [state, setState] = useState<LyricsState>({
    status: 'loading',
    lines: [],
  });
  const [retry, setRetry] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!duration) return;

    let active = true;
    setState({ status: 'loading', lines: [] });

    lookup(song, duration)
      .then((lines) => {
        if (active)
          setState({ status: lines.length ? 'ready' : 'missing', lines });
      })
      .catch(() => {
        if (active) setState({ status: 'error', lines: [] });
      });
    return () => {
      active = false;
    };
  }, [song, duration, retry]);
  const index = state.lines.reduce(
    (i, line, j) => (line.time <= time ? j : i),
    -1,
  );
  useEffect(() => {
    const box = list.current;
    const line = box?.children[Math.max(0, index)] as HTMLElement | undefined;
    if (line && box)
      box.scrollTop =
        line.offsetTop - box.clientHeight / 2 + line.offsetHeight / 2;
  }, [index, state.lines]);
  return (
    <section className="np-lyrics" aria-label="歌词">
      {state.status === 'ready' ? (
        <div className="np-lines" ref={list}>
          {state.lines.map((line, i) => (
            <p key={line.time} aria-current={i === index ? 'true' : undefined}>
              {line.text}
            </p>
          ))}
        </div>
      ) : (
        <div className="np-status" role="status">
          {state.status === 'missing' ? (
            '该版本歌词缺失'
          ) : state.status === 'error' ? (
            <>
              歌词加载失败{' '}
              <button onClick={() => setRetry((x) => x + 1)}>重试</button>
            </>
          ) : (
            <span className="np-loading" aria-label="歌词加载中" />
          )}
        </div>
      )}
    </section>
  );
}

export default function NowPlaying({
  audio,
  songs,
  initial,
}: {
  audio: ReactJkMusicPlayerInstance;
  songs: SongList;
  initial: SongInfo;
}) {
  const dragging = useRef(false);
  const [preview, setPreview] = useState<number | null>(null);
  const bySource = useMemo(
    () =>
      new Map(
        songs.map((song) => [new URL(song.url, document.baseURI).href, song]),
      ),
    [songs],
  );
  function read() {
    const song = bySource.get(audio.currentSrc || audio.src) || initial;
    return {
      song,
      time: audio.currentTime || 0,
      duration: Number.isFinite(audio.duration) ? audio.duration : 0,
    };
  }
  const [frame, setFrame] = useState(read);
  useEffect(() => {
    const update = () => setFrame(read());
    const events = [
      'emptied',
      'loadstart',
      'loadedmetadata',
      'durationchange',
      'timeupdate',
      'seeking',
      'play',
      'pause',
      'ended',
    ];
    events.forEach((e) => audio.addEventListener(e, update));
    const reset = () => {
      dragging.current = false;
      setPreview(null);
      update();
    };
    audio.addEventListener('loadstart', reset);
    reset();
    return () => {
      events.forEach((e) => audio.removeEventListener(e, update));
      audio.removeEventListener('loadstart', reset);
    };
  }, [audio, songs, initial]);
  const { song, time, duration } = frame;
  const shown = preview ?? time;
  function seek(value: number) {
    audio.currentTime = value;
    setFrame((previous) => ({ ...previous, time: value }));
    setPreview(null);
  }
  return (
    <main className="np-stage" aria-labelledby="np-title">
      <img className="np-ambient" src={song.cover} alt="" aria-hidden="true" />
      <div className="np-record">
        <img
          src={song.cover}
          alt={song.artist.replace(/^专辑-/, '') + '专辑封面'}
        />
        <h1 id="np-title">{song.name}</h1>
        <p>{song.artist.replace(/^专辑-/, '')}</p>
        <div className="np-timeline">
          <input
            aria-label="播放进度"
            type="range"
            min={0}
            max={duration || 1}
            step="0.1"
            disabled={!duration}
            value={Math.min(shown, duration)}
            onPointerDown={(e) => {
              dragging.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerUp={(e) => {
              if (dragging.current) {
                dragging.current = false;
                seek(Number(e.currentTarget.value));
              }
            }}
            onLostPointerCapture={() => {
              dragging.current = false;
              setPreview(null);
            }}
            onChange={(e) => {
              const value = Number(e.target.value);
              if (dragging.current) setPreview(value);
              else seek(value);
            }}
          />
          <div className="np-times">
            <span>{clock(shown)}</span>
            <span>{duration ? clock(duration) : '–:––'}</span>
          </div>
        </div>
      </div>
      <Lyrics key={song.url} song={song} duration={duration} time={shown} />
    </main>
  );
}
