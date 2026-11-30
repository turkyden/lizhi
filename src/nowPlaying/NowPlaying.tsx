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
    const controller = new AbortController();
    let active = true;
    setState({ status: 'loading', lines: [] });
    const timer = window.setTimeout(() => controller.abort(), 12000);
    lookup(song, duration, controller.signal)
      .then((lines) => {
        if (active)
          setState({ status: lines.length ? 'ready' : 'missing', lines });
      })
      .catch(() => {
        if (active) setState({ status: 'error', lines: [] });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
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
          ) : duration ? (
            '正在查找歌词…'
          ) : (
            '等待音频时长…'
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
  onClose,
}: {
  audio: ReactJkMusicPlayerInstance;
  songs: SongList;
  initial: SongInfo;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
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
      paused: audio.paused,
    };
  }
  const [frame, setFrame] = useState(read);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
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
    update();
    return () => events.forEach((e) => audio.removeEventListener(e, update));
  }, [audio, songs, initial]);
  const { song, time, duration, paused } = frame;
  return (
    <dialog
      ref={dialog}
      className="np-dialog"
      aria-labelledby="np-title"
      onClose={onClose}
    >
      <button
        type="button"
        className="np-close"
        aria-label="关闭播放详情"
        onClick={() => dialog.current?.close()}
      >
        ×
      </button>
      <div className="np-record">
        <img
          src={song.cover}
          alt={song.artist.replace(/^专辑-/, '') + '专辑封面'}
        />
        <h1 id="np-title">{song.name}</h1>
        <p>{song.artist.replace(/^专辑-/, '')}</p>
        <input
          aria-label="播放进度"
          type="range"
          min={0}
          max={duration || 1}
          step="0.1"
          disabled={!duration}
          value={Math.min(time, duration)}
          onChange={(e) => {
            audio.currentTime = Number(e.target.value);
          }}
        />
        <div className="np-times">
          <span>{clock(time)}</span>
          <span>{duration ? clock(duration) : '–:––'}</span>
        </div>
        <div className="np-controls">
          <button onClick={() => audio.playPrev?.()} aria-label="上一首">
            ❮
          </button>
          <button
            onClick={() => audio.togglePlay?.()}
            aria-label={paused ? '播放' : '暂停'}
          >
            {paused ? '▶' : 'Ⅱ'}
          </button>
          <button onClick={() => audio.playNext?.()} aria-label="下一首">
            ❯
          </button>
        </div>
      </div>
      <Lyrics key={song.url} song={song} duration={duration} time={time} />
    </dialog>
  );
}
