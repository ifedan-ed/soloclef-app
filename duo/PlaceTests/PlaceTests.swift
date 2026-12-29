// The app's main screens looked at, and the phone turned on its side and back
// with a screen open, which changes the window's width as opening and closing
// a folding phone does (only a hand can fold the simulator). What was read or
// typed must still be there. Each test waits for what it needs on the screen.
import XCTest

/// How long a page may take to show its contents on a busy runner, in seconds.
let PATIENCE = 90.0

final class PlaceTests: XCTestCase {
  static var signedIn = false
  let app = XCUIApplication(bundleIdentifier: "com.danvics.soloclef")
  var part: String { ProcessInfo.processInfo.environment["PART"] ?? "" }
  /// Closed, the Duo's clock stands in a strip down the right side.
  var strip: CGFloat { app.windows.firstMatch.frame.width == 466 ? 84 : 0 }

  /// Signed in once: each test then starts the app on its own link, so the home never opens the last notebook on top.
  override func setUp() {
    continueAfterFailure = true
    XCUIDevice.shared.orientation = .portrait
    app.terminate()
    if Self.signedIn { return }
    open("e2e-signin?token=sample")
    Self.signedIn = element("tab-index").waitForExistence(timeout: PATIENCE)
    XCTAssertTrue(Self.signedIn, "signed in")
    settle()
    app.terminate()
  }
  override func tearDown() {
    if let failures = testRun?.failureCount, failures > 0 { shot("failed-\(name.filter(\.isLetter))") }
    XCUIDevice.shared.orientation = .portrait
  }

  func open(_ link: String) { app.open(URL(string: "soloclef://\(link)")!) }
  func element(_ id: String) -> XCUIElement { app.descendants(matching: .any).matching(identifier: id).firstMatch }
  /// What says these words, or begins with them.
  func words(_ text: String) -> XCUIElement { app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@ OR value BEGINSWITH %@", text, text)).firstMatch }
  func appears(_ e: XCUIElement, _ what: String) { XCTAssertTrue(e.waitForExistence(timeout: PATIENCE), what) }

  /// Until two looks at the screen are the same, at most some seconds (something may be spinning).
  func settle() {
    var last = Data()
    for _ in 0..<8 {
      let now = app.screenshot().pngRepresentation
      if now == last { return }
      last = now
      usleep(400_000)
    }
  }

  /// Every display the phone has: a black one is one that is off.
  func shot(_ name: String) {
    guard let folder = ProcessInfo.processInfo.environment["SHOTS"] else { return }
    for (n, screen) in XCUIScreen.screens.enumerated() {
      try? screen.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(folder)/\(name)\(n == 0 ? "" : "-screen\(n)").png"))
    }
  }

  /// Turned on its side and back; `check` after each.
  func turn(_ name: String, _ check: (String) -> Void) {
    shot("\(name)-0-before")
    for (n, way) in [("1-side", UIDeviceOrientation.landscapeLeft), ("2-back", .portrait)] {
      let was = app.windows.firstMatch.frame.width
      XCUIDevice.shared.orientation = way
      for _ in 0..<20 where app.windows.firstMatch.frame.width == was { usleep(250_000) }
      settle()
      print("PLACE \(name) \(n) window \(app.windows.firstMatch.frame.size)")
      shot("\(name)-\(n)")
      check(n)
    }
  }

  /// The number of the paragraph ("P12. …") at the top of `scroller`.
  func topParagraph(_ scroller: String) -> Int {
    var best = (y: CGFloat.infinity, n: -1)
    guard let page = try? app.snapshot() else { return best.n }
    // One picture of the whole page's elements: asked one by one they take minutes.
    let top = element(scroller).frame.minY
    var rest: [XCUIElementSnapshot] = [page]
    while let e = rest.popLast() {
      rest += e.children
      let words = e.label.hasPrefix("P") ? e.label : (e.value as? String ?? "")
      let digits = words.dropFirst().prefix(while: \.isNumber)
      guard words.hasPrefix("P"), words.dropFirst(1 + digits.count).hasPrefix(". "), let n = Int(digits) else { continue }
      if e.frame.maxY > top + 1, e.frame.height > 0, e.frame.minY < best.y { best = (e.frame.minY, n) }
    }
    return best.n
  }

  func keepsParagraph(_ name: String, _ scroller: String) {
    settle()
    let before = topParagraph(scroller)
    XCTAssertGreaterThan(before, 3)
    turn(name) { when in
      let now = self.topParagraph(scroller)
      print("PLACE \(name) \(when): P\(before) was at the top, now P\(now)")
      XCTAssertLessThanOrEqual(abs(now - before), 2, "\(name) \(when)")
    }
  }

  func testChat() {
    open("notebook/12")
    appears(words("P60. "), "the chat's end")
    for _ in 0..<4 { element("chat-list-scroll").swipeDown() }
    keepsParagraph("chat", "chat-list-scroll")
  }

  func testNote() {
    open("note/90")
    appears(words("P1. "), "the note")
    for _ in 0..<5 { element("note-preview").swipeUp() }
    keepsParagraph("note", "note-preview")
  }

  func testTyping() {
    open("notebook/12")
    appears(words("P60. "), "the chat")
    let box = element("composer-input")
    box.tap()
    box.typeText("Which infants need")
    turn("typing") { when in
      let box = self.element("composer-input")
      print("PLACE typing \(when): \(box.value ?? "nothing"), keyboard \(self.app.keyboards.count)")
      XCTAssertEqual(box.value as? String, "Which infants need")
      XCTAssertEqual(box.value(forKey: "hasKeyboardFocus") as? Bool, true)
    }
  }

  func testPanes() {
    open("notebook/11")
    for pane in ["studio", "sources"] {
      appears(element("pane-tab-\(pane)"), pane)
      element("pane-tab-\(pane)").tap()
      turn(pane) { when in
        if when == "2-back" { XCTAssertTrue(self.element("pane-tab-\(pane)").isSelected, pane) }
      }
    }
  }

  func testSheets() {
    for (link, button, sheet) in [("notebook/11", "notebook-menu-open", "notebook-menu"), ("notebook/11/output/43", "report-contents", "report-contents-sheet")] {
      open(link)
      appears(element(button), button)
      settle()
      element(button).tap()
      let close = element("\(sheet)-close")
      appears(close, sheet)
      settle()
      XCTAssertLessThanOrEqual(close.frame.maxX, app.windows.firstMatch.frame.width - strip, "\(sheet) is clear of the clock")
      turn("sheet-\(sheet)") { when in XCTAssertTrue(close.isHittable, "\(sheet) \(when)") }
      close.tap()
      XCTAssertTrue(close.waitForNonExistence(timeout: 10), "\(sheet) closed")
    }
  }

  func testPdf() {
    open("notebook/11/pdf/101")
    let line = words("Page 1 of 12")
    let asked = Date()
    appears(line, "the PDF")
    print("PLACE pdf open after \(Int(Date().timeIntervalSince(asked))) s")
    for _ in 0..<6 { element("pdf-view").swipeUp() }
    settle()
    let page = app.descendants(matching: .any).matching(NSPredicate(format: "label MATCHES %@", "Page [0-9]+ of 12")).firstMatch
    let before = page.label
    XCTAssertNotEqual(before, "Page 1 of 12")
    turn("pdf") { when in
      print("PLACE pdf \(when): \(before), now \(page.label)")
      XCTAssertEqual(page.label, before)
    }
  }

  /// A picture of every main screen, light and dark, and the tab bar beside the clock.
  func testScreens() throws {
    try XCTSkipIf(part != "duo", "pictures of the Duo only")
    let screens: [(String, String, XCUIElement)] = [
      ("more", "more", words("Connectors")), ("home", "", element("notebook-11")), ("chat", "notebook/11", element("chat-list-scroll")),
      ("automations", "automations", words("Weekly bronchiolitis digest")), ("report", "notebook/11/output/43", element("report-contents")),
      ("map", "notebook/11/output/47", element("mindmap-canvas")), ("pdf", "notebook/11/pdf/101", words("Page 1 of 12")),
      ("note", "note/10", element("note-preview")), ("notes", "notes", words("Ward round, bay 3")),
      ("builder", "automation/builder", element("builder-name")), ("inbox", "inbox", element("inbox-read-all")),
    ]
    for (look, appearance) in [("light", XCUIDevice.Appearance.light), ("dark", .dark)] {
      XCUIDevice.shared.appearance = appearance
      for (name, link, there) in screens {
        open(link)
        appears(there, name)
        settle()
        shot("\(look)-\(name)")
        if name == "home" {
          let first = element("tab-index").frame, last = element("tab-more").frame
          print("PLACE tab bar from \(first.minX) to \(last.maxX), window \(app.windows.firstMatch.frame.width)")
          XCTAssertLessThan(first.minX, 8)
          XCTAssertGreaterThan(last.maxX, app.windows.firstMatch.frame.width - strip - 8)
        }
      }
    }
    XCUIDevice.shared.appearance = .light
  }
}
