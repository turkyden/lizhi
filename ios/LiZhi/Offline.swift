import Foundation
import UniformTypeIdentifiers
import WebKit

/// Offline use of the site. The app loads it as lizhi://lizhi.dengdengju.com/ and this store answers.
/// Foundation and WebKit only: ios/OfflineCheck builds it on the Mac as well.
@MainActor
final class OfflineStore: NSObject, WKURLSchemeHandler, WKScriptMessageHandlerWithReply {
    static let scheme = "lizhi"
    /// `from=pake` makes the site hide the player's own download button, as in the desktop apps.
    static let home = URL(string: "lizhi://lizhi.dengdengju.com/?from=pake")!
    typealias Fetch = @Sendable (URLRequest) async throws -> (Data, URLResponse)
    /// The site's song repo on jsDelivr (songs, song list, covers); nothing else there is fetched or kept.
    static let songRepo = "/gh/nj-lizhi/song@"

    private let root: URL
    private let fetch: Fetch
    private var running = Set<ObjectIdentifier>()
    private var downloading = false

    /// `root` holds the copies; it is created and kept out of iCloud backup (everything in it can be downloaded again).
    init(root: URL, fetch: @escaping Fetch = { try await URLSession.shared.data(for: $0) }) {
        self.root = root
        self.fetch = fetch
        super.init()
        try? FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        var folder = root
        try? folder.setResourceValues(values)
    }

    func install(in config: WKWebViewConfiguration) {
        config.setURLSchemeHandler(self, forURLScheme: Self.scheme)
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "offline")
    }

    // MARK: lizhi:// requests

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        let id = ObjectIdentifier(task)
        running.insert(id)
        Task {
            let (response, body) = await answer(task.request)
            guard running.remove(id) != nil else { return } // the page cancelled it meanwhile
            task.didReceive(response)
            task.didReceive(body)
            task.didFinish()
        }
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {
        running.remove(ObjectIdentifier(task))
    }

    private func answer(_ request: URLRequest) async -> (URLResponse, Data) {
        guard let url = request.url, let remote = Self.remote(url), let file = file(for: remote) else {
            return reply(request.url, 400)
        }
        if Self.isAudio(remote) { return audio(file, url: url, range: request.value(forHTTPHeaderField: "Range")) }
        // Network first so the site stays current; the kept copy when there is none. The page's method,
        // headers and body go along; a weak signal gives up after 10 s instead of URLSession's 60 s.
        var forward = request
        forward.url = remote
        forward.timeoutInterval = 10
        let fresh = try? await fetch(forward)
        let status = (fresh?.1 as? HTTPURLResponse)?.statusCode ?? 504
        guard (request.httpMethod ?? "GET") == "GET" else {
            // Not kept (the site's analytics POST): the answer goes back as it is.
            return reply(url, status, fresh?.0 ?? Data(), fresh?.1.mimeType ?? "text/plain")
        }
        var body: Data
        if let fresh, status == 200 {
            body = fresh.0
            try? save(body, to: file)
        } else if let copy = try? Data(contentsOf: file) {
            body = copy
        } else {
            return reply(url, 504)
        }
        let type = Self.mimeType(remote)
        if type.contains("html") || type.contains("javascript"), var text = String(data: body, encoding: .utf8) {
            text = Self.rewrite(text)
            // offline.js needs the downloaded songs before the player picks its first one.
            if type.contains("html"), let json = try? JSONEncoder().encode(downloaded()), let list = String(data: json, encoding: .utf8) {
                text = text.replacingOccurrences(of: "<head>", with: "<head><script>window.lizhiDownloaded=\(list)</script>")
            }
            body = Data(text.utf8)
        }
        return reply(url, 200, body, type)
    }

    /// A downloaded song, in the byte range the media player asks for.
    /// shortcut: a range is copied out of the mapped file (a whole song for "bytes=0-"); stream it if memory bites.
    private func audio(_ file: URL, url: URL, range: String?) -> (URLResponse, Data) {
        guard let data = try? Data(contentsOf: file, options: .alwaysMapped) else { return reply(url, 404) }
        let type = Self.mimeType(file)
        guard let range, let part = Self.bounds(range, count: data.count) else {
            return reply(url, 200, data, type, ["Accept-Ranges": "bytes"])
        }
        return reply(url, 206, data.subdata(in: part.0 ..< part.1 + 1), type,
                     ["Accept-Ranges": "bytes", "Content-Range": "bytes \(part.0)-\(part.1)/\(data.count)"])
    }

    /// The https addresses of the downloaded songs, spelled as in the site's song list.
    private func downloaded() -> [String] {
        let base = root.appending(path: "testingcf.jsdelivr.net", directoryHint: .isDirectory).resolvingSymlinksInPath()
        let files = FileManager.default.enumerator(at: base, includingPropertiesForKeys: nil)?.compactMap { $0 as? URL } ?? []
        let prefix = base.path(percentEncoded: false)
        return files.filter(Self.isAudio).map {
            "https://testingcf.jsdelivr.net/" + $0.resolvingSymlinksInPath().path(percentEncoded: false).dropFirst(prefix.count)
        }
    }

    // MARK: downloads asked for by offline.js

    /// {op: "download", url: <a song's https address>}: saves the song; replies true, or fails with the reason.
    /// Only the site's own page may ask (not an iframe, not a page it navigated to), one song at a time.
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == Self.scheme, origin.host == "lizhi.dengdengju.com",
              let body = message.body as? [String: Any], body["op"] as? String == "download",
              let address = body["url"] as? String, let remote = URL(string: address),
              remote.scheme == "https", Self.isAudio(remote), Self.remote(remote) != nil, let file = file(for: remote) else {
            return (nil, "bad request")
        }
        guard !downloading else { return (nil, "busy") }
        downloading = true
        defer { downloading = false }
        // shortcut: the whole song is held in memory (up to ~30 MB) and the download stops when iOS suspends the app;
        // move to a background URLSession download task if albums are downloaded with the app closed.
        do {
            let (data, response) = try await fetch(URLRequest(url: remote))
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            guard status == 200 else { return (nil, "HTTP \(status)") }
            try save(data, to: file)
            return (true, nil)
        } catch {
            return (nil, error.localizedDescription)
        }
    }

    // MARK: helpers

    /// root/host/path; a folder path means its index.html. Nil for a path that climbs out of root.
    private func file(for remote: URL) -> URL? {
        guard let host = remote.host() else { return nil }
        let path = remote.path(percentEncoded: false)
        let parts = path.split(separator: "/").map(String.init)
        guard !parts.contains(where: { $0 == ".." || $0 == "." }) else { return nil }
        let file = parts.reduce(root.appending(path: host, directoryHint: .isDirectory)) {
            $0.appending(path: $1, directoryHint: .notDirectory)
        }
        let result = path.isEmpty || path.hasSuffix("/") ? file.appending(path: "index.html") : file
        return result.standardizedFileURL.path.hasPrefix(root.standardizedFileURL.path + "/") ? result : nil
    }

    private func save(_ data: Data, to file: URL) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: file, options: .atomic)
    }

    static func isAudio(_ url: URL) -> Bool {
        ["mp3", "flac"].contains(url.pathExtension.lowercased())
    }

    /// "bytes=low-high", "bytes=low-" or "bytes=-count" as inclusive bounds; nil when it does not fit the file.
    static func bounds(_ header: String, count: Int) -> (Int, Int)? {
        guard header.hasPrefix("bytes=") else { return nil }
        let ends = header.dropFirst(6).split(separator: "-", omittingEmptySubsequences: false).map { Int($0) }
        guard ends.count == 2, ends[0] != nil || ends[1] != nil else { return nil }
        let low = ends[0] ?? max(0, count - ends[1]!)
        let high = ends[0] == nil ? count - 1 : min(ends[1] ?? count - 1, count - 1)
        return low <= high ? (low, high) : nil
    }

    /// lizhi://host/path to https://host/path, for the site and its song repo only.
    static func remote(_ url: URL) -> URL? {
        guard var parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              parts.port == nil, parts.user == nil, parts.password == nil,
              parts.host == "lizhi.dengdengju.com"
                || (parts.host == "testingcf.jsdelivr.net" && parts.path.hasPrefix(songRepo)) else { return nil }
        parts.scheme = "https"
        return parts.url
    }

    static func mimeType(_ url: URL) -> String {
        let ext = url.pathExtension.isEmpty || url.path().hasSuffix("/") ? "html" : url.pathExtension
        return UTType(filenameExtension: ext)?.preferredMIMEType ?? "application/octet-stream"
    }

    /// The site's jsDelivr code and pictures (song list, covers) go through this store too, so a copy is
    /// kept; songs keep their https address and play straight from the network unless downloaded.
    static func rewrite(_ text: String) -> String {
        guard text.contains("https://testingcf.jsdelivr.net/") else { return text }
        return text.replacing(#/https://testingcf\.jsdelivr\.net/[^"'`]*/#) { match in
            let url = match.output
            let ext = url.split(separator: ".").last.map { $0.lowercased() } ?? ""
            let kept = url.hasPrefix("https://testingcf.jsdelivr.net" + songRepo) && ["js", "png", "jpg", "jpeg", "webp"].contains(ext)
            return kept ? "lizhi" + url.dropFirst(5) : String(url)
        }
    }

    private func reply(_ url: URL?, _ status: Int, _ body: Data = Data(), _ type: String = "text/plain",
                       _ extra: [String: String] = [:]) -> (URLResponse, Data) {
        let contentType = type.hasPrefix("text/") ? "\(type); charset=utf-8" : type
        let headers = ["Content-Type": contentType, "Content-Length": String(body.count)].merging(extra) { $1 }
        return (HTTPURLResponse(url: url ?? Self.home, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!, body)
    }
}
