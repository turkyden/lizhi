// Offline use in the iPhone app: download an album, then play it without network.
// Offline.swift answers lizhi:// and saves the songs; this script adds the 下载 button and the marks,
// and sends a downloaded song's <audio> to its saved copy.
(() => {
  if (location.hostname !== 'lizhi.dengdengju.com' || !window.webkit?.messageHandlers?.offline) return;
  const native = window.webkit.messageHandlers.offline;

  // Downloaded songs by their address in window.list. Offline.swift writes the list into the page,
  // which runs after this script, so read it on first use.
  let savedSongs;
  const saved = () => (savedSongs ??= new Set(window.lizhiDownloaded));

  // The player sets <audio src> to the song's https address: a downloaded song gets its lizhi:// copy instead,
  // and the page's scripts (the player, fix.js, media.js) still read the https address.
  const toLocal = (url) => (saved().has(url) ? url.replace(/^https:/, 'lizhi:') : url);
  const toRemote = (url) => url.replace(/^lizhi:/, 'https:');
  const setAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    const local = this instanceof HTMLMediaElement && name === 'src';
    return setAttribute.call(this, name, local ? toLocal(String(value)) : value);
  };
  for (const key of ['src', 'currentSrc']) {
    const { get, set } = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, key);
    Object.defineProperty(HTMLMediaElement.prototype, key, {
      configurable: true,
      enumerable: true,
      get() { return toRemote(get.call(this)); },
      set: set && function (value) { set.call(this, toLocal(String(value))); },
    });
  }

  // Album page: a 下载 button next to 播放全部 and a mark on every downloaded song.
  const album = () => {
    const match = location.hash.match(/^#\/album\/([^?]+)/);
    return match && decodeURIComponent(match[1]);
  };
  const songsOf = (artist) => (window.list || []).filter((song) => song.artist === artist);
  let job = null; // the album being downloaded: { artist, done, total }
  const failed = new Set(); // albums whose last download stopped on an error

  async function download(artist) {
    if (job || !artist) return;
    const songs = songsOf(artist).filter((song) => !saved().has(song.url));
    job = { artist, done: 0, total: songs.length };
    failed.delete(artist);
    render();
    for (const song of songs) {
      try {
        await native.postMessage({ op: 'download', url: song.url });
      } catch {
        failed.add(artist);
        break;
      }
      saved().add(song.url);
      job.done += 1;
      render();
    }
    job = null;
    render();
  }

  function label(artist) {
    if (job?.artist === artist) return `下载中 ${job.done}/${job.total}`;
    if (songsOf(artist).every((song) => saved().has(song.url))) return '已下载';
    if (job) return '等另一张下完';
    return failed.has(artist) ? '下载失败，点按重试' : '下载';
  }

  function render() {
    const artist = album();
    const playAll = [...document.querySelectorAll('#root span.pl-2')]
      .find((span) => span.textContent === '播放全部')?.parentElement;
    if (!artist || !playAll || !songsOf(artist).length) return;
    let button = playAll.parentElement.querySelector('.lizhi-download');
    if (!button) {
      button = document.createElement('button');
      button.className = 'lizhi-download';
      button.addEventListener('click', () => download(album()));
      playAll.after(button);
    }
    const text = label(artist);
    if (button.textContent !== text) button.textContent = text;
    for (const row of document.querySelectorAll('#root .overflow-y-auto .group')) {
      const name = row.querySelector('.select-none')?.textContent;
      const song = songsOf(artist).find((s) => s.name === name);
      row.toggleAttribute('data-offline', !!song && saved().has(song.url));
    }
  }

  // The album page is drawn by React after navigation: look again once per frame after the page changes.
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      render();
    });
  }).observe(document, { childList: true, subtree: true });

  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    /* A long label (下载中 3/7, 下载失败…) moves the button under 播放全部 instead of squeezing it. */
    #root div:has(> .lizhi-download) { flex-wrap: wrap; gap: 12px; }
    #root div:has(> .lizhi-download) > * { flex: none; margin: 0; }
    .lizhi-download {
      padding: 8px 20px; border-radius: 9999px; border: 1px solid rgb(255 255 255 / 0.4);
      background: none; color: #fff; font: inherit; white-space: nowrap; cursor: pointer;
    }
    #root .group[data-offline] .select-none::after {
      content: '↓'; /* iOS 17.0 to 17.3: no alternative text */
      content: '↓' / '已下载';
      display: inline-flex; align-items: center; justify-content: center;
      width: 14px; height: 14px; margin-left: 6px; vertical-align: 1px;
      border-radius: 50%; background: rgb(34 197 94); color: #000; font-size: 10px; font-weight: 700;
    }
  `);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
})();
