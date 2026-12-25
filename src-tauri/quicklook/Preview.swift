// What the Finder shows for a Markdown file when the space bar is pressed. The page is the one the
// app exports, in the theme and fonts chosen there. src/quicklook.ts draws it.

import AppKit
import QuickLookUI
import UniformTypeIdentifiers
import WebKit

@objc(PreviewController)
final class PreviewController: NSViewController, QLPreviewingController {
  private var web: WKWebView?
  private var waiting: CheckedContinuation<Void, any Error>?

  override func loadView() {
    view = NSView(frame: NSRect(x: 0, y: 0, width: 900, height: 700))
  }

  func preparePreviewOfFile(at url: URL) async throws {
    let files = try Files(document: url)
    let configuration = WKWebViewConfiguration()
    configuration.setURLSchemeHandler(files, forURLScheme: Files.scheme)
    configuration.websiteDataStore = .nonPersistent()
    configuration.userContentController.add(Relay(self), name: "done")
    let web = WKWebView(frame: view.bounds, configuration: configuration)
    web.autoresizingMask = [.width, .height]
    web.navigationDelegate = self
    web.underPageBackgroundColor = .clear
    switch files.appearance {
    case "light": web.appearance = NSAppearance(named: .aqua)
    case "dark": web.appearance = NSAppearance(named: .darkAqua)
    default: break
    }
    self.web?.removeFromSuperview()
    view.addSubview(web)
    self.web = web
    try await withCheckedThrowingContinuation { continuation in
      waiting = continuation
      web.load(URLRequest(url: URL(string: "\(Files.scheme)://localhost/quicklook.html")!))
      Task { [weak self] in
        try? await Task.sleep(for: .seconds(15))
        self?.finish(PreviewError.slow)
      }
    }
  }

  fileprivate func finish(_ error: (any Error)?) {
    guard let waiting else { return }
    self.waiting = nil
    if let error { waiting.resume(throwing: error) } else { waiting.resume() }
  }
}

enum PreviewError: LocalizedError {
  case slow
  case page(String)

  var errorDescription: String? {
    switch self {
    case .slow: "The page took too long to draw."
    case .page(let reason): reason
    }
  }
}

extension PreviewController: WKNavigationDelegate {
  /// The preview stays on its page. A link opens in the browser when it is clicked.
  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction
  ) async -> WKNavigationActionPolicy {
    guard let url = action.request.url else { return .cancel }
    if url.scheme == Files.scheme, action.navigationType == .other || url.fragment != nil { return .allow }
    if action.navigationType == .linkActivated, ["https", "http", "mailto"].contains(url.scheme) {
      NSWorkspace.shared.open(url)
    }
    return .cancel
  }

  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error
  ) {
    finish(error)
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    finish(PreviewError.page("The page closed."))
  }
}

/// The page keeps this alive, so it must not keep the controller alive in turn.
private final class Relay: NSObject, WKScriptMessageHandler {
  private weak var controller: PreviewController?

  init(_ controller: PreviewController) { self.controller = controller }

  func userContentController(_: WKUserContentController, didReceive message: WKScriptMessage) {
    let reason = message.body as? String ?? ""
    controller?.finish(reason.isEmpty ? nil : PreviewError.page(reason))
  }
}

/// Answers the page's addresses: its own files, the document, the media it shows and the styles the
/// user made. src-tauri/src/protocol.rs has the same rules for the app.
private final class Files: NSObject, WKURLSchemeHandler {
  static let scheme = "markyn"

  private static let policy = [
    "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'",
    "img-src 'self' https: data:", "media-src 'self' https: data:", "connect-src 'self'",
  ].joined(separator: "; ")

  private let document: Data
  private let page: URL
  private let config: URL
  private let home: URL
  let appearance: String?

  init(document url: URL) throws {
    // In the sandbox, the usual ways to ask for the home folder give the sandbox's own.
    home = URL(fileURLWithPath: getpwuid(getuid()).map { String(cString: $0.pointee.pw_dir) } ?? "/")
    config = home.appending(path: "Library/Application Support/Markyn")
    page = Bundle(for: PreviewController.self).resourceURL!.appending(path: "page")
    let saved = (try? Data(contentsOf: config.appending(path: "settings.json")))
      .flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]
    appearance = saved?["appearance"] as? String
    let themes = try? FileManager.default.contentsOfDirectory(atPath: config.appending(path: "themes").path)
    var text = String(decoding: try Data(contentsOf: url), as: UTF8.self)
    if text.hasPrefix("\u{FEFF}") { text.removeFirst() }
    document = try JSONSerialization.data(withJSONObject: [
      "text": text,
      "name": url.lastPathComponent,
      "dir": url.deletingLastPathComponent().path,
      "settings": saved ?? [:],
      "userThemes": (themes ?? []).filter { $0.hasSuffix(".css") }.map { String($0.dropLast(4)) },
      "hasUserCSS": FileManager.default.fileExists(atPath: config.appending(path: "user.css").path),
    ])
  }

  func webView(_: WKWebView, start task: any WKURLSchemeTask) {
    let url = task.request.url!
    let found = answer(url.path(percentEncoded: false))
    let headers = [
      "Content-Type": found?.type ?? "text/plain",
      "Content-Security-Policy": Files.policy,
      "Access-Control-Allow-Origin": "*",
    ]
    task.didReceive(
      HTTPURLResponse(url: url, statusCode: found == nil ? 404 : 200, httpVersion: nil, headerFields: headers)!)
    task.didReceive(found?.data ?? Data())
    task.didFinish()
  }

  func webView(_: WKWebView, stop task: any WKURLSchemeTask) {}

  private func answer(_ path: String) -> (data: Data, type: String)? {
    if path == "/document" { return (document, "application/json") }
    if let name = path.trimmed("/config/") {
      guard name.hasSuffix(".css") else { return nil }
      return read(name, in: config)
    }
    guard let path = path.trimmed("/file") else { return read(String(path.dropFirst()), in: page) }
    let file = path.trimmed("/~/").map { home.appending(path: $0) } ?? URL(fileURLWithPath: path)
    // Only what a page shows, so a document cannot read other files.
    guard let type = UTType(filenameExtension: file.pathExtension),
      type.conforms(to: .image) || type.conforms(to: .audiovisualContent),
      let mime = type.preferredMIMEType, let data = try? Data(contentsOf: file)
    else { return nil }
    return (data, mime)
  }

  private func read(_ name: String, in folder: URL) -> (data: Data, type: String)? {
    let file = folder.appending(path: name).standardizedFileURL
    guard file.path.hasPrefix(folder.standardizedFileURL.path + "/"), let data = try? Data(contentsOf: file)
    else { return nil }
    let types = ["js": "text/javascript", "css": "text/css", "html": "text/html", "woff2": "font/woff2"]
    return (data, types[file.pathExtension] ?? "application/octet-stream")
  }
}

extension String {
  /// The rest after a prefix, or nothing when it does not start with it.
  fileprivate func trimmed(_ prefix: String) -> String? {
    hasPrefix(prefix) ? String(dropFirst(prefix.count)) : nil
  }
}
