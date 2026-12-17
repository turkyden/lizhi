import AVFoundation
import SwiftUI
import WebKit

@main
struct LiZhiApp: App {
    init() {
        // .playback keeps the music going in the background, on the lock screen and with the silent switch on.
        do {
            try AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
        } catch {
            print("AVAudioSession setCategory failed: \(error)")
        }
    }

    var body: some Scene {
        WindowGroup {
            SiteView()
                .background(Color.black.ignoresSafeArea())
        }
    }
}

/// The site lizhi.dengdengju.com in a web view, with our page scripts injected.
/// It is loaded through OfflineStore (lizhi://), which keeps a copy for use without network.
struct SiteView: UIViewRepresentable {
    /// The site greets phone browsers with an "unsupported" alert, so present as desktop Safari.
    static let userAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15"
    /// Bundled scripts run at document start in this order.
    static let scripts = ["fix", "media", "mobile", "offline"]

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        OfflineStore(root: .applicationSupportDirectory.appending(path: "Offline", directoryHint: .isDirectory))
            .install(in: config)
        for name in Self.scripts {
            guard let url = Bundle.main.url(forResource: name, withExtension: "js"),
                  let source = try? String(contentsOf: url, encoding: .utf8) else {
                assertionFailure("missing bundled script \(name).js")
                continue
            }
            config.userContentController.addUserScript(
                WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.customUserAgent = Self.userAgent
        webView.isOpaque = false
        webView.backgroundColor = .black
        webView.scrollView.backgroundColor = .black
        webView.load(URLRequest(url: OfflineStore.home))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}
}
