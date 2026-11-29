// A page's text and the boxes of a range of it (PdfViewModule.kt), from
// PdfRenderer's text API: Android 15 (API 35) and later. Each call opens the
// file and closes it again: PdfRenderer is not to be shared across threads,
// and these run on the module's queue, apart from the view's renderer.
package expo.modules.pdfview

import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import androidx.annotation.RequiresApi
import java.io.File

object PdfText {
  fun fileOf(source: String): File? {
    val path = if (source.startsWith("file:")) Uri.parse(source).path else source
    return path?.let { File(it) }?.takeIf { it.isFile }
  }

  private inline fun <T> withPage(source: String, page: Int, read: (PdfRenderer.Page) -> T): T? {
    val file = fileOf(source) ?: return null
    return try {
      ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { fd ->
        PdfRenderer(fd).use { renderer ->
          if (page < 1 || page > renderer.pageCount) return null
          renderer.openPage(page - 1).use { read(it) }
        }
      }
    } catch (e: Exception) {
      null
    }
  }

  fun pageText(source: String, page: Int): String? = if (Build.VERSION.SDK_INT >= 35) pageText35(source, page) else null

  fun rangeBoxes(source: String, page: Int, start: Int, end: Int): List<Map<String, Double>>? = if (Build.VERSION.SDK_INT >= 35) rangeBoxes35(source, page, start, end) else null

  @RequiresApi(35)
  private fun pageText35(source: String, page: Int): String? = withPage(source, page) { p -> p.textContents.joinToString("") { it.text } }

  @RequiresApi(35)
  private fun rangeBoxes35(source: String, page: Int, start: Int, end: Int): List<Map<String, Double>>? {
    return withPage(source, page) { p ->
      val text = p.textContents.joinToString("") { it.text }
      if (start < 0 || end <= start || end > text.length) return@withPage emptyList()
      val needle = text.substring(start, end)
      val matches = p.searchText(needle)
      // The match at the range itself; the same words earlier on the page are not the cited ones.
      val match = matches.firstOrNull { it.textStartIndex == start } ?: matches.firstOrNull() ?: return@withPage emptyList()
      val width = p.width.toDouble()
      val height = p.height.toDouble()
      if (width <= 0 || height <= 0) return@withPage emptyList()
      match.bounds.map { r ->
        mapOf(
          "left" to r.left / width * 100,
          "top" to r.top / height * 100,
          "width" to (r.right - r.left) / width * 100,
          "height" to (r.bottom - r.top) / height * 100,
        )
      }
    }
  }
}
