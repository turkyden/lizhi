import PlayerContext from '@/contexts/playerContext';
import NowPlaying from '@/nowPlaying/NowPlaying';
import { useContext } from 'react';

export default function NowPlayingPage() {
  const { player, songList } = useContext(PlayerContext);
  return player && songList.length ? (
    <NowPlaying audio={player} songs={songList} initial={songList[0]} />
  ) : (
    <p className="np-status">暂无播放歌曲</p>
  );
}
