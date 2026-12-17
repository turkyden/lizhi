"""Playback checks for lizhi.dengdengju.com as LiZhi.app loads it.

Usage (in ios/): uv run --with playwright python -I test_lizhi.py [--fix LiZhi/fix.js ...] [--browser webkit|chromium] [--phone]
Exit 0 = every check passes.

1. slow_list: list-v2.js (jsDelivr) arrives 3 s late; the playlist must still hold every song.
2. direct_album: the page is opened straight on an album (as after Cmd+R there);
   "播放全部" must start the album's first song.
3. loaded_first: on a cold start the loaded (paused) song is 倒影, the first song of 108个关键词;
   "播放全部" on that album must play it.
4. offline_recovery: skip to the next song while offline (it fails, as in airplane mode), then go back
   online; the player must load that song and play it without a tap.
5. phone_layout (--phone): iPhone size with the desktop UA, as the iOS app loads it; the player bar must
   span the screen with its title and progress shown, and tapping an album and "播放全部" must play.
6. phone_download (--phone, needs LiZhi/offline.js among the fixes): on an album page the 下载 button
   sits inside the screen, apart from "播放全部", and both labels stay on one line, also with its longest
   label (after a failed download); tapping it again with the app's native side stubbed to succeed ends on
   "已下载" and marks every song without making its row taller.
"""
import argparse
import asyncio
import re
import sys
from playwright.async_api import async_playwright

HOME = "https://lizhi.dengdengju.com/?from=pake"
ALBUM = HOME + "#/album/%E4%B8%93%E8%BE%91-%E5%8C%97%E4%BA%AC%E4%B8%8D%E6%8F%92%E7%94%B5"  # 专辑-北京不插电
# The iOS app sends a desktop Safari UA: the site refuses phone UAs.
DESKTOP_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15"
# How many lines the text of each selector's first element takes.
LINES = """selectors => selectors.map(s => { const r = document.createRange(); r.selectNodeContents(document.querySelector(s));
  return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size; })"""
AUDIO = "(() => { const a = document.querySelector('audio'); return {src: decodeURI(a.currentSrc), t: a.currentTime, err: a.error && a.error.code}; })()"


# Stands in for the app's native download handler (Offline.swift): downloads fail until the test sets
# window.stubOnline, then succeed at once.
NATIVE_STUB = """window.webkit = {messageHandlers: {offline: {postMessage: async () => {
  if (!window.stubOnline) throw 'The Internet connection appears to be offline.';
  return true; }}}};"""


async def new_page(browser, fixes, stub=None, **options):
    ctx = await browser.new_context(**options)  # fresh context: empty cache
    if stub:
        await ctx.add_init_script(script=stub)
    for fix in fixes:
        await ctx.add_init_script(path=fix)
    page = await ctx.new_page()
    # The site serves the album page's script chunk in 1 to 25 s on a cold cache (measured 2026-12-17).
    page.set_default_timeout(60000)
    return ctx, page


async def playlist_count(page):
    head = await page.locator("h2", has_text="播放列表").first.text_content()
    return int(re.search(r"(\d+)", head).group(1))


async def slow_list(browser, fix):
    ctx, page = await new_page(browser, fix)

    async def slow(route):
        await asyncio.sleep(3)
        await route.continue_()

    await ctx.route("**/list-v2.js", slow)
    await page.goto(HOME, wait_until="load", timeout=60000)
    await page.wait_for_timeout(1500)
    total = await page.evaluate("window.list.length")
    count = await playlist_count(page)
    await ctx.close()
    return count == total, f"playlist={count} songs={total}"


async def direct_album(browser, fix):
    ctx, page = await new_page(browser, fix)
    await page.goto(ALBUM, wait_until="load", timeout=60000)
    await page.wait_for_timeout(2000)
    await page.get_by_text("播放全部").click()
    await page.wait_for_timeout(6000)
    audio = await page.evaluate(AUDIO)
    await ctx.close()
    ok = audio["t"] > 0 and audio["err"] is None and audio["src"].endswith("北京不插电/关于郑州的记忆.mp3")
    return ok, f"audio={audio}"


async def loaded_first(browser, fix):
    ctx, page = await new_page(browser, fix)
    await page.goto(HOME, wait_until="load", timeout=60000)
    await page.wait_for_timeout(1500)
    await page.get_by_text("108个关键词", exact=True).first.click()
    await page.wait_for_timeout(1000)
    await page.get_by_text("播放全部").click()
    await page.wait_for_timeout(5000)
    audio = await page.evaluate(AUDIO)
    await ctx.close()
    ok = audio["t"] > 0 and audio["err"] is None and audio["src"].endswith("108个关键词/倒影.mp3")
    return ok, f"audio={audio}"


async def offline_recovery(browser, fix):
    ctx, page = await new_page(browser, fix)
    await page.goto(HOME, wait_until="load", timeout=60000)
    await page.wait_for_timeout(1500)
    await page.locator(".music-player-panel .play-btn").click()
    await page.wait_for_timeout(4000)
    await ctx.set_offline(True)
    await page.locator(".music-player-panel .next-audio").click()
    await page.wait_for_timeout(3000)
    failed = await page.evaluate(AUDIO)
    await ctx.set_offline(False)
    await page.wait_for_timeout(8000)
    audio = await page.evaluate(AUDIO)
    await ctx.close()
    ok = failed["err"] is not None and audio["err"] is None and audio["t"] > 0 and audio["src"] == failed["src"]
    return ok, f"offline={failed} online={audio}"


def size(box):
    return box and f"x={box['x']:.0f} w={box['width']:.0f}"


async def phone_layout(browser, fix, device):
    ctx, page = await new_page(browser, fix, **{**device, "user_agent": DESKTOP_UA})
    await page.goto(HOME, wait_until="load", timeout=60000)
    await page.wait_for_timeout(1500)
    width = device["viewport"]["width"]
    # Without the phone layout the player is in its full-screen mode and has no bar, so a missing box is a FAIL.
    box = "s => { const e = document.querySelector(s); return e && e.getBoundingClientRect().toJSON(); }"
    bar = await page.evaluate(box, ".music-player-panel")
    progress = await page.evaluate(box, ".music-player-panel .progress-bar-content")
    full_bar = bar is not None and abs(bar["x"]) < 1 and abs(bar["width"] - width) < 1
    if not (full_bar and progress and progress["width"] > 0):
        await ctx.close()  # the page is covered or squeezed: tapping an album would only time out
        return False, f"bar=({size(bar)}) progress=({size(progress)})"
    await page.get_by_text("北京不插电", exact=True).first.tap()
    await page.wait_for_timeout(1000)
    await page.get_by_text("播放全部").tap()
    await page.wait_for_timeout(6000)
    audio = await page.evaluate(AUDIO)
    await ctx.close()
    return audio["t"] > 0, f"bar=({size(bar)}) progress=({size(progress)}) audio_t={audio['t']:.2f}"


async def phone_download(browser, fix, device):
    ctx, page = await new_page(browser, fix, NATIVE_STUB, **{**device, "user_agent": DESKTOP_UA})
    await page.goto(HOME, wait_until="load", timeout=60000)
    await page.wait_for_timeout(1500)
    await page.get_by_text("我们也爱南京", exact=True).first.tap()
    play_all = page.locator("#root span.pl-2", has_text="播放全部").locator("..")
    await play_all.wait_for()
    button = page.locator(".lizhi-download")
    if not await button.count():
        await ctx.close()
        return False, "no 下载 button"
    width = device["viewport"]["width"]
    await button.tap()
    await page.wait_for_function("document.querySelector('.lizhi-download').textContent.includes('失败')")
    a, b = await play_all.bounding_box(), await button.bounding_box()
    inside = b["x"] >= 0 and b["x"] + b["width"] <= width
    apart = b["x"] >= a["x"] + a["width"] or b["y"] >= a["y"] + a["height"]
    lines = await page.evaluate(LINES, ["#root span.pl-2", ".lizhi-download"])
    row = page.locator("#root .overflow-y-auto .group:has(.select-none)").first
    before = (await row.bounding_box())["height"]
    await page.evaluate("window.stubOnline = true")
    await button.tap()
    await page.wait_for_function("document.querySelector('.lizhi-download').textContent === '已下载'")
    marks = await page.locator("#root .group[data-offline]").count()
    songs = await page.evaluate("window.list.filter(s => s.artist === '专辑-我们也爱南京').length")
    after = (await row.bounding_box())["height"]
    await ctx.close()
    info = f"button=(x={b['x']:.0f} w={b['width']:.0f}) inside={inside} apart={apart} lines={lines} marks={marks}/{songs} row_h={before:.0f}->{after:.0f}"
    return inside and apart and lines == [1, 1] and marks == songs and abs(after - before) < 1, info


async def main(args):
    failed = 0
    async with async_playwright() as p:
        browser = await getattr(p, args.browser).launch()
        checks = [lambda: slow_list(browser, args.fix), lambda: direct_album(browser, args.fix),
                  lambda: loaded_first(browser, args.fix), lambda: offline_recovery(browser, args.fix)]
        names = ["slow_list", "direct_album", "loaded_first", "offline_recovery"]
        if args.phone:
            checks.append(lambda: phone_layout(browser, args.fix, p.devices["iPhone 15"]))
            checks.append(lambda: phone_download(browser, args.fix, p.devices["iPhone 15"]))
            names += ["phone_layout", "phone_download"]
        for name, check in zip(names, checks):
            ok, info = await check()
            failed += not ok
            print(f"{'PASS' if ok else 'FAIL'} {name} [{args.browser}, fix={args.fix}] {info}")
        await browser.close()
    return 1 if failed else 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--fix", action="append", default=[])
    ap.add_argument("--browser", default="webkit")
    ap.add_argument("--phone", action="store_true")
    sys.exit(asyncio.run(main(ap.parse_args())))
