import GithubLink from '@/components/githubLink';
import MusicSearch from '@/components/musicSearch';
import SidebarItem from '@/components/sidebarItem';
import PlayerContext from '@/contexts/playerContext';
import { LibraryProvider, SongActions } from '@/library/Library';
import type { SongList } from '@/types';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { useEffect, useRef, useState } from 'react';
import { useHandleOpenCommandPalette } from 'react-cmdk/src/index';
import ReactJkMusicPlayer, {
  type ReactJkMusicPlayerAudioListProps,
  type ReactJkMusicPlayerInstance,
  type ReactJkMusicPlayerProps,
} from 'react-jinke-music-player';
import 'react-jinke-music-player/assets/index.css';
import { NavLink, useOutlet } from 'umi';
import './index.css';

import ZhuangB from '@/assets/lizhi.png';

const songList = (window as unknown as { list: SongList }).list || [];

const toAudioList = (songs: SongList): ReactJkMusicPlayerAudioListProps[] =>
  songs.map((v) => {
    return {
      name: `${v.name} · ${v.artist}`.replace('专辑-', ''),
      musicSrc: v.url,
      song: v,
      cover: v.cover,
      singer: '李志',
    };
  });

const options: Omit<ReactJkMusicPlayerProps, 'audioLists'> = {
  theme: 'dark',
  locale: 'zh_CN',
  showMediaSession: false,
  autoPlay: false,
  toggleMode: false,
  mode: 'full',
  showLyric: false,
  showThemeSwitch: false,
  showReload: false,
  showDownload: !window.location.href.includes('from=pake'),
};

export default function Layout() {
  const [open, setOpen] = useState<boolean>(false);
  const [queue, setQueue] = useState(() => ({
    audio: toAudioList(songList),
    start: 0,
    revision: 0,
    volume: 1,
  }));
  const liveQueue = useRef(songList);
  const [currentSong, setCurrentSong] = useState<SongList[number] | undefined>(
    songList[0],
  );
  const playerInstance = useRef<ReactJkMusicPlayerInstance | null>(null);
  const outlet = useOutlet();

  useHandleOpenCommandPalette(setOpen);

  function play(tracks: SongList, index: number) {
    const song = tracks[index];
    if (!song) return;
    const player = playerInstance.current;
    const sameQueue =
      tracks.length === liveQueue.current.length &&
      tracks.every((track, i) => track.url === liveQueue.current[i].url);
    if (sameQueue && player) {
      if (
        (player.currentSrc || player.src) ===
        new URL(song.url, document.baseURI).href
      ) {
        if (player.paused) player.togglePlay?.();
      } else player.playByIndex?.(index);
      return;
    }
    liveQueue.current = tracks;
    setCurrentSong(song);
    setQueue((previous) => ({
      audio: toAudioList(tracks),
      start: index,
      revision: previous.revision + 1,
      volume: player?.volume ?? previous.volume,
    }));
  }

  function playSearchResult(index: number) {
    const current = liveQueue.current.findIndex(
      (song) => song.url === songList[index].url,
    );
    if (current >= 0) play(liveQueue.current, current);
    else play(songList, index);
  }

  useEffect(() => {
    // @ts-ignore
    document
      .querySelector('.music-player-panel')
      .classList.add('backdrop-blur-md');
    // @ts-ignore
    document
      .querySelector('.audio-lists-panel')
      .classList.add('backdrop-blur-md');
  }, []);

  return (
    <LibraryProvider>
      <div className="w-screen h-screen bg-black text-white pl-64">
        <SpeedInsights />
        <Analytics />
        <div className="lib-scroll fixed top-0 left-0 w-64 h-screen p-10 pb-0 flex flex-col justify-between">
          <div>
            <h2 className="text-white text-3xl mb-4 font-bold">李志</h2>

            <button
              type="button"
              onClick={() => setOpen(true)}
              className="w-full bg-gray-900 mb-4 relative pointer-events-auto cursor-pointer"
            >
              <div className="w-full flex items-center text-sm leading-6 text-gray-400 rounded-md ring-1 ring-gray-900/10 shadow-sm py-1.5 pl-2 pr-3 hover:ring-gray-600 bg-gray-800 highlight-white/5 hover:bg-gray-700">
                <svg
                  width="24"
                  height="24"
                  fill="none"
                  aria-hidden="true"
                  className="mr-3 flex-none"
                >
                  <path
                    d="m19 19-3.5-3.5"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  ></path>
                  <circle
                    cx="11"
                    cy="11"
                    r="6"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  ></circle>
                </svg>
                搜索音乐
                <span className="ml-auto pl-3 flex-none text-xs font-semibold">
                  ⌘K
                </span>
              </div>
            </button>

            <nav className="lib-sidebar" aria-label="我的音乐">
              <NavLink to="/library/daily">
                <i aria-hidden="true">✦</i>今日 10 首
              </NavLink>
              <NavLink to="/library/liked">
                <i aria-hidden="true">♥</i>我喜欢
              </NavLink>
              <NavLink to="/library/playlists">
                <i aria-hidden="true">♫</i>我的歌单
              </NavLink>
            </nav>
            <div className="space-y-4">
              <SidebarItem emoji="💿" text="专辑" to="/" />
              <SidebarItem emoji="🔥" text="Live" to="/video" />
              <SidebarItem emoji="🧑" text="自传" to="/about" />
              <SidebarItem emoji="📦" text="APP" to="/download" />
              <SidebarItem emoji="🌟" text="赞助" to="/star" />
            </div>

            {/* <br />

          <h3 className="text-gray-500 text-sm mt-8 mb-4">友情赞助</h3>
          <div className="space-y-2">
            <SidebarItem emoji='🧡' text='好物' to='/star'/>
          </div> */}
          </div>

          <img className="w-36 opacity-50" src={ZhuangB} alt="" />
        </div>

        <div className="w-[100% - 256px] h-screen overflow-y-auto px-8 py-10">
          <PlayerContext.Provider
            value={{ player: playerInstance.current, songList, play }}
          >
            {outlet}
          </PlayerContext.Provider>
        </div>
        <ReactJkMusicPlayer
          {...options}
          key={queue.revision}
          audioLists={queue.audio}
          defaultPlayIndex={queue.start}
          defaultVolume={queue.volume}
          autoPlay={queue.revision > 0}
          onAudioListsChange={(_, items) => {
            liveQueue.current = items.map((item) => item.song);
            if (!items.length) setCurrentSong(undefined);
          }}
          onPlayIndexChange={(index) =>
            setCurrentSong(liveQueue.current[index])
          }
          extendsContent={currentSong && <SongActions song={currentSong} />}
          getAudioInstance={(instance) => {
            playerInstance.current = instance;
          }}
        />

        <GithubLink />

        {open && (
          <MusicSearch
            songs={songList}
            onPlay={playSearchResult}
            onClose={() => setOpen(false)}
          />
        )}
      </div>
    </LibraryProvider>
  );
}
