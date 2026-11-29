// The PDF itself (PdfViewModule.swift): PDFKit's PDFView, pages in one
// continuous column, pinch to zoom, VoiceOver reading the text as PDFKit
// offers it. It opens at `page`, marks `highlights` with PDFKit highlight
// annotations (yellow, see-through, the web's cited mark), and scrolls the
// first marked line of the target page a little below the top. Says
// onLoad { pageCount }, onPageChange { page } and onError { message }.
import ExpoModulesCore
import PDFKit
import UIKit

class PdfView: ExpoView {
  private let pdfView = PDFView()
  let onLoad = EventDispatcher()
  let onPageChange = EventDispatcher()
  let onError = EventDispatcher()

  var source: URL?
  var targetPage: Int?
  var highlights: [PageHighlight] = []

  private var loadedSource: URL?
  private var shownTarget: Int?
  private var drawn: [(PDFPage, PDFAnnotation)] = []
  private var drawnKey: String = ""

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    pdfView.autoScales = true
    pdfView.displayMode = .singlePageContinuous
    pdfView.displayDirection = .vertical
    pdfView.pageShadowsEnabled = true
    pdfView.backgroundColor = .clear
    addSubview(pdfView)
    NotificationCenter.default.addObserver(self, selector: #selector(pageChanged), name: .PDFViewPageChanged, object: pdfView)
  }

  deinit {
    NotificationCenter.default.removeObserver(self)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    pdfView.frame = bounds
  }

  /// After every prop change: open the file if it changed, go to the page, mark the passage.
  func apply() {
    if source != loadedSource {
      loadedSource = source
      shownTarget = nil
      drawnKey = ""
      drawn = []
      guard let source = source else {
        pdfView.document = nil
        return
      }
      guard let document = PDFDocument(url: source) else {
        pdfView.document = nil
        onError(["message": "This PDF couldn't be opened."])
        return
      }
      if document.isLocked {
        onError(["message": "This PDF is protected with a password."])
      }
      pdfView.document = document
      onLoad(["pageCount": document.pageCount])
    }
    guard let document = pdfView.document else { return }
    let marked = mark(document)
    // A new page, or new marks on it: go there (laid out first, so the move lands where it should).
    if let target = targetPage, target != shownTarget || marked, target >= 1, target <= document.pageCount, let page = document.page(at: target - 1) {
      shownTarget = target
      DispatchQueue.main.async { [weak self] in
        self?.go(to: page, number: target)
      }
    }
  }

  /// The first marked line of the page a line and a half below the top, else the page's top.
  private func go(to page: PDFPage, number: Int) {
    let first = highlights.first(where: { $0.page == number })?.rects.first
    if let rect = first {
      let r = PdfBoxes.pageRect(rect, on: page)
      pdfView.go(to: PDFDestination(page: page, at: CGPoint(x: r.minX, y: r.maxY + r.height * 1.5)))
    } else {
      pdfView.go(to: page)
    }
  }

  /// Draws the marks; true when they changed.
  private func mark(_ document: PDFDocument) -> Bool {
    let key = highlights.map { h in "\(h.page):" + h.rects.map { "\($0.left),\($0.top),\($0.width),\($0.height)" }.joined(separator: ";") }.joined(separator: "|")
    if key == drawnKey { return false }
    drawnKey = key
    for (page, annotation) in drawn { page.removeAnnotation(annotation) }
    drawn = []
    for highlight in highlights {
      guard highlight.page >= 1, highlight.page <= document.pageCount, let page = document.page(at: highlight.page - 1) else { continue }
      for rect in highlight.rects {
        let annotation = PDFAnnotation(bounds: PdfBoxes.pageRect(rect, on: page), forType: .highlight, withProperties: nil)
        annotation.color = UIColor.systemYellow.withAlphaComponent(0.45)
        page.addAnnotation(annotation)
        drawn.append((page, annotation))
      }
    }
    return true
  }

  @objc private func pageChanged() {
    guard let document = pdfView.document, let page = pdfView.currentPage else { return }
    onPageChange(["page": document.index(for: page) + 1])
  }
}
