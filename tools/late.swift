// Is a photograph painted when it arrives after the reader has pointed at "The real one"? In the WebKit of this Mac, with nothing that makes it repaint:
// the pictures a browser test takes do, and so hide this fault. A window opens for a few seconds; it photographs only itself.
// tools/late.sh runs it.
import AppKit
import WebKit

let address = CommandLine.arguments[1]
typealias Shot = @convention(c) (CGRect, UInt32, UInt32, UInt32) -> Unmanaged<CGImage>?
let shot = unsafeBitCast(dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGWindowListCreateImage")!, to: Shot.self)

// WebKit hears the mouse only in the window in front.
class Front: NSWindow {
  override var isKeyWindow: Bool { true }
  override var isMainWindow: Bool { true }
  override var canBecomeKey: Bool { true }
}
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let frame = NSRect(x: 80, y: 80, width: 1280, height: 800)
let window = Front(contentRect: frame, styleMask: [.titled], backing: .buffered, defer: false)
let settings = WKWebViewConfiguration()
settings.websiteDataStore = .nonPersistent()
let web = WKWebView(frame: NSRect(origin: .zero, size: frame.size), configuration: settings)
window.contentView = web
window.acceptsMouseMovedEvents = true
window.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
NotificationCenter.default.post(name: NSWindow.didBecomeKeyNotification, object: window)

func run(_ s: String) async -> Any? { try? await web.evaluateJavaScript(s) }
func wait(_ ms: UInt64) async { try? await Task.sleep(nanoseconds: ms * 1_000_000) }
func point(_ x: Double, _ y: Double) {
  let moved = #selector(NSResponder.mouseMoved(with:))
  let e = NSEvent.mouseEvent(with: .mouseMoved, location: NSPoint(x: x, y: 800 - y), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                             windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 0, pressure: 0)!
  let ear = web.trackingAreas.compactMap { $0.owner as? NSObject }.first { $0 !== web && $0.responds(to: moved) }
  _ = (ear ?? web).perform(moved, with: e)
}
/// What is on the glass, in grey.
func glass() -> [UInt8] {
  guard let image = shot(.null, 8, UInt32(window.windowNumber), 1)?.takeRetainedValue() else { return [] }
  var grey = [UInt8](repeating: 0, count: 640 * 400)
  CGContext(data: &grey, width: 640, height: 400, bitsPerComponent: 8, bytesPerRow: 640, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0)!
    .draw(image, in: CGRect(x: 0, y: 0, width: 640, height: 400))
  return grey
}
func end(_ say: String, _ code: Int32) -> Never { print(address.split(separator: "#").last!, say); exit(code) }

/// Whether the photograph has come. The page puts it in only then, or has it there from the start.
let here = "(() => { const i = document.querySelector('.is-real image'); return !!i && performance.getEntriesByName(new URL(i.href.baseVal, document.baseURI).href).some((e) => e.responseEnd > 0); })()"

Task { @MainActor in
  web.load(URLRequest(url: URL(string: address)!))
  // Where the button is, once it stands still.
  var (spot, last): ([Double]?, [Double]?)
  for _ in 0..<20 where spot == nil || spot != last {
    await wait(100)
    last = spot
    spot = await run("(() => { const b = [...document.querySelectorAll('.write')].find((b) => b.textContent === 'The real one' && b.checkVisibility()); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()") as? [Double]
  }
  guard let spot else { end("has no button", 1) }
  // A window that has only just opened may miss the first try.
  var heard = false
  for _ in 0..<4 where !heard {
    for i in 0...8 { point(spot[0], spot[1] - 40 + Double(i) * 5); await wait(15) }
    await wait(200)
    heard = await run("!!document.querySelector('.is-real')") as? Bool == true
  }
  if !heard { end("did not hear the mouse", 1) }
  await wait(600)
  let before = glass()
  if await run(here) as? Bool == true { end("its photograph was there before the mouse: nothing tested", 1) }
  var left = 150
  while left > 0, await run(here) as? Bool != true { await wait(100); left -= 1 }
  if left == 0 { end("its photograph never came", 1) }
  await wait(1500)
  let after = glass()
  // Now make it paint everything afresh. Nothing may change by that.
  _ = await run("document.querySelectorAll('.is-real').forEach((e) => { e.style.transition = 'none'; e.style.opacity = '.5'; }); 0")
  await wait(200)
  _ = await run("document.querySelectorAll('.is-real').forEach((e) => { e.style.opacity = '1'; }); 0")
  await wait(400)
  let fresh = glass()
  let differ = { (a: [UInt8], b: [UInt8]) in zip(a, b).filter { abs(Int($0) - Int($1)) > 24 }.count }
  if before.isEmpty { end("could not be photographed", 1) }
  if differ(before, fresh) < 500 { end("shows nothing new", 1) }
  let missing = differ(after, fresh)
  end(missing > 500 ? "NOT PAINTED when it arrived (\(missing) dots)" : "fine", missing > 500 ? 1 : 0)
}
app.run()
