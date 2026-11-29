// The PDF module (plan §3.5 "PDF", spike S6) on Android: a PDF file on the
// phone drawn page by page with PdfRenderer, opened at a page, with the
// cited passage marked; and the two reads the app's matcher needs
// (src/lib/pdf/citedText.ts, the web's own rule): a page's text and the
// boxes of a range of it, which PdfRenderer offers from Android 15 (API 35)
// on. Earlier, both answer null and the app opens the page without the mark
// (docs/pdf.md). Boxes are percentages of the page with a top-left origin,
// as on the iPhone. Not run yet: the first native build is P1.
package expo.modules.pdfview

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class HighlightRect : Record {
  @Field val left: Double = 0.0
  @Field val top: Double = 0.0
  @Field val width: Double = 0.0
  @Field val height: Double = 0.0
}

class PageHighlight : Record {
  /** 1-based. */
  @Field val page: Int = 1
  @Field val rects: List<HighlightRect> = emptyList()
}

class PdfViewModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PdfView")

    // A page's text (null: Android before 15, no such page, or not a PDF). Offsets into it are UTF-16, as JavaScript counts them.
    AsyncFunction("pageText") { source: String, page: Int ->
      PdfText.pageText(source, page)
    }

    // The boxes of characters [start, end) of the page's text.
    AsyncFunction("rangeBoxes") { source: String, page: Int, start: Int, end: Int ->
      PdfText.rangeBoxes(source, page, start, end)
    }

    View(PdfView::class) {
      Events("onLoad", "onPageChange", "onError")

      // A file:// address (the app downloads the original into its cache first).
      Prop("source") { view: PdfView, source: String? ->
        view.source = source
      }

      // The page to show (1-based); a new value moves the view there.
      Prop("page") { view: PdfView, page: Int? ->
        view.targetPage = page
      }

      // Passages to mark, by page; the view scrolls to the first box of the target page.
      Prop("highlights") { view: PdfView, highlights: List<PageHighlight>? ->
        view.highlights = highlights ?: emptyList()
      }

      OnViewDidUpdateProps { view: PdfView ->
        view.apply()
      }

      OnViewDestroys { view: PdfView ->
        view.close()
      }
    }
  }
}
