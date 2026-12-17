// LiZhi playback fix, injected at document start by the Mac app (Pake) and the iPhone app.
// It works around four bugs in the site lizhi.dengdengju.com (github.com/turkyden/lizhi, issues #37 to #40).
(() => {
  if (location.hostname !== 'lizhi.dengdengju.com') return;

  // Bug 1: the player's playlist is built once from window.list when its chunk runs.
  // window.list comes from list-v2.js (jsDelivr), a classic script at the end of <body>.
  // When jsDelivr is slow the chunk runs first and the playlist stays empty.
  // Classic scripts all run before DOMContentLoaded, so hold the site's async chunks until then.
  const append = Node.prototype.appendChild;
  Node.prototype.appendChild = function (node) {
    if (document.readyState === 'loading' && node instanceof HTMLScriptElement && /\.async\.js$/.test(node.src)) {
      document.addEventListener('DOMContentLoaded', () => append.call(this, node), { once: true });
      return node;
    }
    return append.call(this, node);
  };

  // Bug 2: the layout hands the player to the album page through a React context that
  // reads a ref at render time. The ref is filled only after the first render, so a page
  // opened straight on an album (for example after Cmd+R) gets no player and its play
  // buttons do nothing until the next navigation. Once the player is in the page, send one
  // popstate so the router renders the layout again with the player.
  new MutationObserver((_, observer) => {
    if (!document.querySelector('.react-jinke-music-player-main')) return;
    observer.disconnect();
    setTimeout(() => dispatchEvent(new PopStateEvent('popstate', { state: history.state })));
  }).observe(document, { childList: true, subtree: true });

  // Bug 3: the player's playByIndex(i) does nothing when i is the song already loaded, so while
  // that song is paused "播放全部" and its play icon stay silent (on every cold start: 倒影, the
  // first song of 108个关键词). The player fixes the method on the <audio> element with
  // Object.defineProperty, read-only, so wrap it there: the loaded, paused song resumes.
  const define = Object.defineProperty;
  Object.defineProperty = function (target, key, descriptor) {
    if (key === 'playByIndex' && target instanceof HTMLAudioElement && typeof descriptor?.value === 'function') {
      const playByIndex = descriptor.value;
      const value = (index) => {
        const song = (window.list || [])[index];
        if (song && target.paused && decodeURI(target.currentSrc) === song.url) return target.play();
        return playByIndex(index);
      };
      return define(target, key, { ...descriptor, value });
    }
    return define(target, key, descriptor);
  };

  // Bug 4: a song that fails to load (no network, as in airplane mode) leaves the player paused with a
  // spinner in place of the play button, and nothing retries it once the network is back. Retry then.
  // shortcut: retries only on the browser's `online` event; a failure without a connectivity change
  // (weak signal) still needs next / previous, upgrade to a timed retry if that shows up.
  addEventListener('online', () => {
    const audio = document.querySelector('audio');
    if (!audio?.error) return;
    audio.load();
    audio.play();
  });
})();
