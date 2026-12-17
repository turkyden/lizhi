// End-to-end check of offline use (Offline.swift + offline.js) in a real WKWebView on this Mac.
// Run: zsh offline_check.sh   (the online half needs network; it downloads one 29 MB album)
// Autoplay is allowed here so the script can start playback; the app keeps WebKit's default.
import AppKit
import WebKit

let folder = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true) // ios/
// Same scripts, same order as SiteView.scripts in the app.
let scripts = ["LiZhi/fix.js", "LiZhi/media.js", "LiZhi/mobile.js", "LiZhi/offline.js"]
let album = "专辑-我们也爱南京" // the smallest album, 29 MB
let root = FileManager.default.temporaryDirectory.appending(path: "lizhi-offline-check-\(UUID().uuidString)")

@MainActor enum State {
    static var failures = 0
    static var window: NSWindow?
    static var posts: [String] = [] // bodies of POST requests the store passed on
}

/// The network, except that POST requests are recorded and answered here (nothing is sent to the site).
let network: OfflineStore.Fetch = { request in
    guard request.httpMethod == "POST" else { return try await URLSession.shared.data(for: request) }
    let body = request.httpBody.flatMap { String(data: $0, encoding: .utf8) } ?? ""
    await MainActor.run { State.posts.append(body) }
    return (Data(), HTTPURLResponse(url: request.url!, statusCode: 204, httpVersion: nil, headerFields: nil)!)
}

@MainActor func check(_ name: String, _ ok: Bool, _ detail: Any? = nil) {
    print("\(ok ? "PASS" : "FAIL") \(name) \(detail.map { "\($0)" } ?? "")")
    if !ok { State.failures += 1 }
}

/// A fresh web view (empty website data, like a cold start) showing the app's home page.
@MainActor func launch(_ store: OfflineStore, blockNetwork: Bool = false) async -> WKWebView {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.mediaTypesRequiringUserActionForPlayback = []
    store.install(in: config)
    for path in scripts {
        let source = try! String(contentsOf: folder.appending(path: path), encoding: .utf8)
        config.userContentController.addUserScript(
            WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
    if blockNetwork {
        // Airplane mode for the page's own https loads too (analytics, songs that were not downloaded).
        let rules = #"[{"trigger":{"url-filter":"^https?://"},"action":{"type":"block"}}]"#
        let list = try! await WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "offline", encodedContentRuleList: rules)!
        config.userContentController.add(list)
    }
    let webView = WKWebView(frame: NSRect(x: 0, y: 0, width: 393, height: 852), configuration: config)
    let window = NSWindow(contentRect: webView.frame, styleMask: [.titled], backing: .buffered, defer: false)
    window.contentView = webView
    window.orderFrontRegardless()
    State.window = window
    webView.load(URLRequest(url: OfflineStore.home))
    return webView
}

@MainActor func js(_ webView: WKWebView, _ body: String) async -> Any? {
    do { return try await webView.callAsyncJavaScript(body, contentWorld: .page) } catch { return "\(error)" }
}

@MainActor func waitFor(_ webView: WKWebView, _ condition: String, seconds: Double) async -> Bool {
    let end = Date().addingTimeInterval(seconds)
    while Date() < end {
        if await js(webView, "return !!(\(condition))") as? Bool == true { return true }
        try? await Task.sleep(for: .milliseconds(250))
    }
    return false
}

let siteReady = "window.list?.length > 0 && document.querySelector('.react-jinke-music-player-main')"
let albumSongs = "window.list.filter(s => s.artist === '\(album)')"
let playAll = "[...document.querySelectorAll('#root span.pl-2')].find(s => s.textContent === '播放全部')"
let openAlbum = "location.hash = '#/album/' + encodeURIComponent('\(album)')"

@MainActor func run() async {
    // Online: open the site and the album (their files are kept), then download the album.
    let online = await launch(OfflineStore(root: root, fetch: network))
    check("online_start", await waitFor(online, siteReady, seconds: 90))
    // The site's analytics POST to /_vercel/insights/…: the store must pass the method and body on, and keep no copy.
    let status = await js(online, "return (await fetch('/lizhi-check', {method: 'POST', body: 'ping'})).status")
    let kept = FileManager.default.fileExists(atPath: root.appending(path: "lizhi.dengdengju.com/lizhi-check").path)
    check("post_forwarded", State.posts == ["ping"] && !kept, "status=\(status ?? "nil") posts=\(State.posts) kept=\(kept)")
    // The download handler takes songs of the site's song repo from the page's main frame only.
    let refused = await js(online, """
        const ask = (handlers, url) => handlers
          ? handlers.postMessage({op: 'download', url}).then(() => 'accepted', (e) => String(e?.message ?? e))
          : 'no handler';
        const frame = document.createElement('iframe');
        document.body.append(frame);
        return {
          foreign: await ask(webkit.messageHandlers.offline, 'https://testingcf.jsdelivr.net/npm/jquery@3.7.1/dist/x.mp3'),
          iframe: await ask(frame.contentWindow.webkit?.messageHandlers?.offline,
                            'https://testingcf.jsdelivr.net/gh/nj-lizhi/song@main/audio/108个关键词/倒影.mp3'),
        };
        """) as? [String: String]
    check("download_guard", refused?["foreign"] == "bad request" && ["bad request", "no handler"].contains(refused?["iframe"] ?? ""),
          refused ?? [:])
    _ = await js(online, openAlbum)
    _ = await waitFor(online, playAll, seconds: 90)
    var saved = false
    if await waitFor(online, "document.querySelector('.lizhi-download')", seconds: 10) {
        _ = await js(online, "document.querySelector('.lizhi-download').click()")
        saved = await waitFor(online, "document.querySelector('.lizhi-download').textContent === '已下载'", seconds: 300)
    }
    check("download_album", saved, await js(online, "return document.querySelector('.lizhi-download')?.textContent ?? 'no button'"))
    online.removeFromSuperview()

    // Offline: no network for the store or the page.
    let offline = await launch(OfflineStore(root: root) { _ in throw URLError(.notConnectedToInternet) }, blockNetwork: true)
    check("offline_start", await waitFor(offline, siteReady, seconds: 60),
          await js(offline, "return {list: window.list?.length, title: document.title}"))
    _ = await js(offline, openAlbum)
    _ = await waitFor(offline, playAll, seconds: 30)
    let marks = await js(offline, "return [document.querySelectorAll('#root .group[data-offline]').length, \(albumSongs).length]") as? [Int]
    check("offline_marks", marks?.count == 2 && marks?[0] == marks?[1], "marked, songs: \(marks ?? [])")
    let firstSong = await js(offline, "return \(albumSongs)[0].url") as? String ?? "?"
    _ = await js(offline, "\(playAll)?.parentElement.click()")
    try? await Task.sleep(for: .seconds(6))
    let audio = await js(offline, """
        const a = document.querySelector('audio');
        return {t: a.currentTime, err: a.error && a.error.code, src: decodeURI(a.currentSrc), loaded: a.getAttribute('src')};
        """) as? [String: Any]
    let t = audio?["t"] as? Double ?? 0
    let src = audio?["src"] as? String ?? ""
    check("offline_play", t > 0 && audio?["err"] is NSNull && src == firstSong, audio ?? [:])

    try? FileManager.default.removeItem(at: root)
    exit(State.failures == 0 ? 0 : 1)
}

NSApplication.shared.setActivationPolicy(.accessory)
Task { @MainActor in await run() }
NSApplication.shared.run()
