// Phone layout for the iPhone app: the site is desktop-only, so restyle it in place.
(() => {
  if (location.hostname !== 'lizhi.dengdengju.com') return;

  // The player switches to a full-screen mobile UI on this query; keep its desktop bottom bar instead.
  const PLAYER_MOBILE_QUERY = '(max-width: 768px) and (orientation : portrait)';
  const matchMedia = window.matchMedia.bind(window);
  window.matchMedia = (query) => matchMedia(query === PLAYER_MOBILE_QUERY ? 'not all' : query);

  const css = `
    /* Page frame: the left sidebar becomes a top bar, content takes the full width. */
    #root .pl-64 { padding-left: 0 !important; }
    #root > div > a { display: none !important; } /* GitHub corner badge, overlaps the top bar */
    #root .fixed.w-64 {
      inset: 0 0 auto 0 !important; width: auto !important; height: auto !important;
      padding: 0 8px 0 16px !important; z-index: 50;
      background: rgb(0 0 0 / 0.85); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px);
    }
    #root .fixed.w-64 > img, #root .fixed.w-64 h3 { display: none !important; }
    #root .fixed.w-64 > div { display: flex; align-items: center; gap: 4px; overflow-x: auto; scrollbar-width: none; }
    #root .fixed.w-64 h2 { font-size: 20px !important; margin: 0 8px 0 0 !important; flex: none; }
    #root .fixed.w-64 .space-y-4 { display: flex; flex: none; }
    #root .fixed.w-64 .space-y-4 > * { margin: 0 !important; }
    #root .fixed.w-64 .space-y-4 a {
      display: flex !important; align-items: center; min-height: 44px; padding: 0 10px !important; white-space: nowrap;
      font-size: 0; /* hides the emoji, a bare text node */
    }
    #root .fixed.w-64 .space-y-4 a .pl-4 { padding-left: 0 !important; font-size: 16px; }
    /* Search: the site's ⌘K palette only lists three pages and never shows (its CSS is missing): hide it. */
    #root .fixed.w-64 .bg-gray-900 { display: none !important; }

    /* Scrolling content: clear the top bar and the player bar. */
    #root .h-screen.overflow-y-auto { width: 100% !important; padding: 64px 16px 140px !important; }

    /* Home: two-column album grid, the featured video full width. */
    #root .flex.flex-wrap { gap: 20px 12px; }
    #root .flex.flex-wrap > a { margin: 0 !important; width: calc((100% - 12px) / 2); }
    #root .flex.flex-wrap > a img.w-48 { width: 100% !important; height: auto !important; aspect-ratio: 1; }
    #root .flex.flex-wrap > a:has(> [class*="w-[410px]"]) { width: 100%; }
    #root .flex.flex-wrap [class*="w-[410px]"] { width: 100% !important; }

    /* Album page header. */
    #root .overflow-y-auto > .flex > img.w-48 { width: 120px !important; height: 120px !important; flex: none; }
    #root .overflow-y-auto > .flex > .pl-10 { padding-left: 16px !important; }
    #root .overflow-y-auto h3.text-3xl { font-size: 22px !important; margin-bottom: 4px !important; }
    #root .overflow-y-auto .space-x-10.pt-10 { padding-top: 20px !important; }
    #root .overflow-y-auto .pt-8 { padding-top: 8px !important; }

    /* Song rows: title takes the room, the artist column (always 李志) goes, icons get 44pt targets. */
    #root .overflow-y-auto .group > .w-3\\/5 { flex: 1; min-width: 0; padding-left: 0 !important; }
    #root .overflow-y-auto .group > .w-1\\/5.text-gray-500 { display: none; }
    #root .overflow-y-auto .group > .w-1\\/5.flex { width: auto !important; gap: 0; }
    #root .overflow-y-auto .group > .w-1\\/5.flex > * { margin: 0 !important; min-width: 44px; min-height: 44px; display: flex; align-items: center; justify-content: center; }
    #root .overflow-y-auto .group.py-4 { padding-top: 4px !important; padding-bottom: 4px !important; }

    /* Player bar: two rows, title and progress on top, controls below; volume goes (use the side buttons). */
    /* Match the library selectors: its own phone rules use !important. */
    .react-jinke-music-player-main .music-player-panel {
      left: 0 !important; width: 100% !important; height: auto !important; background-color: #000 !important;
    }
    .react-jinke-music-player-main .music-player-panel .panel-content {
      display: grid !important; grid-template-columns: 48px minmax(0, 1fr); column-gap: 12px; align-items: center;
      height: auto !important; padding: 8px 12px 10px !important;
    }
    .react-jinke-music-player-main .music-player-panel .panel-content .img-content { grid-row: 1 / span 2; width: 48px !important; height: 48px !important; margin: 0 !important; }
    .react-jinke-music-player-main .music-player-panel .panel-content .progress-bar-content {
      display: block !important; grid-column: 2; width: auto !important; max-width: none !important; padding: 0 !important;
    }
    .react-jinke-music-player-main .music-player-panel .panel-content .player-content {
      grid-column: 2; width: auto !important; padding: 0 !important; display: flex !important; justify-content: space-between;
    }
    .react-jinke-music-player-main .music-player-panel .panel-content .play-sounds { display: none !important; }
    .react-jinke-music-player-main .music-player-panel .panel-content .player-content .group { min-width: 44px; min-height: 44px; margin: 0 !important; justify-content: center; }
    .react-jinke-music-player-main .music-player-panel .panel-content .player-content .play-btn svg { font-size: 36px !important; flex: none; width: 1em !important; }
    /* Play list: full-width sheet above the bar. */
    .react-jinke-music-player-main .audio-lists-panel {
      left: 0 !important; right: 0 !important; width: auto !important; max-height: 60vh; bottom: 130px !important;
      background-color: rgb(18 18 18) !important;
    }
  `;
  // At document start there is no <html> element yet, so adopt a constructed sheet instead of appending <style>.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
})();
