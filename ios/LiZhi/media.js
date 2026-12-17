// Lock-screen "Now Playing" and remote controls for the iPhone app.
// The site turns the player's own media session off, so fill it in from the song list
// and route the remote commands to the <audio> element and the player's buttons.
(() => {
  if (location.hostname !== 'lizhi.dengdengju.com' || !('mediaSession' in navigator)) return;
  const session = navigator.mediaSession;
  const audio = () => document.querySelector('audio');
  const click = (selector) => document.querySelector(selector)?.click();

  function updateMetadata(el) {
    const src = decodeURI(el.currentSrc || el.src || '');
    const song = (window.list || []).find((s) => s.url === src);
    if (!song) return;
    session.metadata = new MediaMetadata({
      title: song.name,
      artist: '李志',
      album: song.artist.replace('专辑-', ''),
      // The app loads covers through lizhi:// (Offline.swift); the lock screen keeps the https address.
      artwork: [{ src: song.cover.replace(/^lizhi:/, 'https:') }],
    });
  }

  // Media events do not bubble, so listen in the capture phase.
  document.addEventListener('play', (e) => {
    if (!(e.target instanceof HTMLAudioElement)) return;
    updateMetadata(e.target);
    session.playbackState = 'playing';
  }, true);
  document.addEventListener('pause', (e) => {
    if (e.target instanceof HTMLAudioElement) session.playbackState = 'paused';
  }, true);

  const handlers = {
    play: () => audio()?.play(),
    pause: () => audio()?.pause(),
    previoustrack: () => click('.prev-audio'),
    nexttrack: () => click('.next-audio'),
    seekto: (d) => { const a = audio(); if (a && d.seekTime != null) a.currentTime = d.seekTime; },
  };
  for (const [action, handler] of Object.entries(handlers)) {
    try {
      session.setActionHandler(action, handler);
    } catch {
      // shortcut: an action this WebKit does not support is skipped; nothing else depends on it.
    }
  }
})();
