// Draws a file the way Quick Look does, without a window and without installing anything, and saves
// a picture of it. scripts/quicklook.sh --check builds and runs it.

import AppKit
import WebKit

@main
@MainActor
enum Check {
  static func main() async throws {
    let paths = CommandLine.arguments.dropFirst().map { URL(fileURLWithPath: $0) }
    guard paths.count == 2 else { fatalError("Usage: Check <file.md> <picture.png>") }
    _ = NSApplication.shared
    NSApp.setActivationPolicy(.prohibited)
    let controller = PreviewController()
    controller.loadView()
    try await controller.preparePreviewOfFile(at: paths[0])
    let web = controller.view.subviews[0] as! WKWebView
    let words = try await web.evaluateJavaScript("document.body.innerText.trim().length") as? Int ?? 0
    guard words > 0 else { throw PreviewError.page("The page is empty.") }
    let picture = try await web.takeSnapshot(configuration: nil)
    let bitmap = NSBitmapImageRep(data: picture.tiffRepresentation!)!
    try bitmap.representation(using: .png, properties: [:])!.write(to: paths[1])
    print("The preview of \(paths[0].lastPathComponent) shows \(words) letters.")
  }
}
