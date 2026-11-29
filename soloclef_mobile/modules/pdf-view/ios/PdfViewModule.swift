// The PDF module (plan §3.5 "PDF", spike S6): a PDF file on the phone shown
// with PDFKit, opened at a page, with the cited passage marked; and the two
// reads the app's matcher needs (src/lib/pdf/citedText.ts, the web's own
// rule): a page's text, and the boxes of a range of that text. Boxes are
// percentages of the page's crop box with a top-left origin, the same on
// Android and in the browser build's stand-in. Not run yet: the first native
// build is P1 (README, "Waiting for a phone").
import ExpoModulesCore
import PDFKit

struct HighlightRect: Record {
  @Field var left: Double = 0
  @Field var top: Double = 0
  @Field var width: Double = 0
  @Field var height: Double = 0
}

struct PageHighlight: Record {
  /// 1-based.
  @Field var page: Int = 1
  @Field var rects: [HighlightRect] = []
}

public class PdfViewModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PdfView")

    // A page's text as PDFKit reads it (nil: no such page, or not a PDF).
    // Offsets into it are UTF-16, as JavaScript counts them.
    AsyncFunction("pageText") { (source: URL, page: Int) -> String? in
      guard let document = PDFDocument(url: source), let pdfPage = document.page(at: page - 1) else { return nil }
      return pdfPage.string ?? ""
    }

    // The boxes of characters [start, end) of the page's text, one per line.
    AsyncFunction("rangeBoxes") { (source: URL, page: Int, start: Int, end: Int) -> [[String: Double]]? in
      guard let document = PDFDocument(url: source), let pdfPage = document.page(at: page - 1) else { return nil }
      return PdfBoxes.boxes(on: pdfPage, start: start, end: end)
    }

    View(PdfView.self) {
      Events("onLoad", "onPageChange", "onError")

      // A file:// address (the app downloads the original into its cache first).
      Prop("source") { (view: PdfView, source: URL?) in
        view.source = source
      }

      // The page to show (1-based); a new value moves the view there.
      Prop("page") { (view: PdfView, page: Int?) in
        view.targetPage = page
      }

      // Passages to mark, by page; the view scrolls to the first box of the target page.
      Prop("highlights") { (view: PdfView, highlights: [PageHighlight]?) in
        view.highlights = highlights ?? []
      }

      OnViewDidUpdateProps { (view: PdfView) in
        view.apply()
      }
    }
  }
}

enum PdfBoxes {
  /// The crop box is what PDFView draws; boxes are measured against it.
  static func box(of page: PDFPage) -> CGRect {
    page.bounds(for: .cropBox)
  }

  static func boxes(on page: PDFPage, start: Int, end: Int) -> [[String: Double]] {
    guard let text = page.string else { return [] }
    let length = (text as NSString).length
    guard start >= 0, end > start, end <= length, let selection = page.selection(for: NSRange(location: start, length: end - start)) else { return [] }
    let box = box(of: page)
    guard box.width > 0, box.height > 0 else { return [] }
    return selection.selectionsByLine().map { line -> [String: Double] in
      let r = line.bounds(for: page)
      return [
        "left": Double((r.minX - box.minX) / box.width * 100),
        // PDF space grows upwards; the app's boxes are measured from the top.
        "top": Double((box.maxY - r.maxY) / box.height * 100),
        "width": Double(r.width / box.width * 100),
        "height": Double(r.height / box.height * 100),
      ]
    }
  }

  /// A percentage box back into the page's own space.
  static func pageRect(_ rect: HighlightRect, on page: PDFPage) -> CGRect {
    let box = box(of: page)
    let width = box.width * CGFloat(rect.width) / 100
    let height = box.height * CGFloat(rect.height) / 100
    let x = box.minX + box.width * CGFloat(rect.left) / 100
    let y = box.maxY - box.height * CGFloat(rect.top) / 100 - height
    return CGRect(x: x, y: y, width: width, height: height)
  }
}
