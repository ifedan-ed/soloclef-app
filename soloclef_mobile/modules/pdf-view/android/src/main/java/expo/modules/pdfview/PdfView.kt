// The PDF itself on Android (PdfViewModule.kt): its pages drawn by
// PdfRenderer into bitmaps, in one column that scrolls, at the view's width
// times the zoom (pinch, 1× to 4×, sideways scrolling when wider than the
// view). Only the pages near the screen hold a bitmap (RENDER_AROUND before
// and after); one thread renders, since PdfRenderer is not to be shared.
// It opens at `page`, marks `highlights` (yellow, see-through, the web's
// cited mark) and scrolls the first marked line of the target page a little
// below the top. Says onLoad { pageCount }, onPageChange { page } and
// onError { message }. Each page is read out as "Page N of M" by TalkBack.
package expo.modules.pdfview

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.pdf.PdfRenderer
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.ViewGroup
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ScrollView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Pages kept drawn on either side of those on screen. */
private const val RENDER_AROUND = 2

/** A page bitmap is at most this wide (pixels), however far it is zoomed: memory. */
private const val MAX_BITMAP_WIDTH = 2400

private const val MIN_ZOOM = 1f
private const val MAX_ZOOM = 4f

class PdfView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onLoad by EventDispatcher()
  private val onPageChange by EventDispatcher()
  private val onError by EventDispatcher()

  var source: String? = null
  var targetPage: Int? = null
  var highlights: List<PageHighlight> = emptyList()

  private val main = Handler(Looper.getMainLooper())
  private val worker = Executors.newSingleThreadExecutor()
  private val vertical = ScrollView(context)
  private val horizontal = HorizontalScrollView(context)
  private val column = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
  private val pages = mutableListOf<PageView>()
  private val lock = Any()
  private var fd: ParcelFileDescriptor? = null
  private var renderer: PdfRenderer? = null
  private var loadedSource: String? = null
  private var shownTarget: Int? = null
  private var drawnKey = ""
  private var reportedPage = 0
  private var zoom = 1f

  private val scaler = ScaleGestureDetector(context, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
    override fun onScale(detector: ScaleGestureDetector): Boolean {
      setZoom(zoom * detector.scaleFactor)
      return true
    }

    override fun onScaleEnd(detector: ScaleGestureDetector) {
      renderVisible(force = true)
    }
  })

  init {
    setBackgroundColor(Color.TRANSPARENT)
    horizontal.isHorizontalScrollBarEnabled = false
    horizontal.addView(column, ViewGroup.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    vertical.addView(horizontal, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    addView(vertical, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    vertical.viewTreeObserver.addOnScrollChangedListener {
      renderVisible(force = false)
      reportPage()
    }
  }

  // The pages are native children React Native does not lay out: Android's own layout does (ExpoView).
  override val shouldUseAndroidLayout = true

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (w != oldw) {
      sizePages()
      post { renderVisible(force = true) }
    }
  }

  /** A pinch in progress: the scroll views get nothing until every finger is up. */
  private var pinching = false

  // Every touch goes past the pinch detector first, before the scroll views
  // (which stop a parent from intercepting once they scroll).
  override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
    scaler.onTouchEvent(ev)
    val ending = ev.actionMasked == MotionEvent.ACTION_UP || ev.actionMasked == MotionEvent.ACTION_CANCEL
    if (!pinching && (scaler.isInProgress || ev.pointerCount > 1)) {
      pinching = true
      val cancel = MotionEvent.obtain(ev).apply { action = MotionEvent.ACTION_CANCEL }
      super.dispatchTouchEvent(cancel)
      cancel.recycle()
    }
    if (pinching) {
      if (ending) pinching = false
      return true
    }
    return super.dispatchTouchEvent(ev)
  }

  /** After every prop change: open the file if it changed, go to the page, mark the passage. */
  fun apply() {
    if (source != loadedSource) open()
    val count = pages.size
    if (count == 0) return
    val marked = mark()
    val target = targetPage
    if (target != null && target in 1..count && (target != shownTarget || marked)) {
      shownTarget = target
      vertical.post { goTo(target) }
    }
  }

  private fun open() {
    loadedSource = source
    shownTarget = null
    drawnKey = ""
    closeDocument()
    val file = source?.let { PdfText.fileOf(it) }
    if (file == null) {
      if (source != null) onError(mapOf("message" to "This PDF couldn't be opened."))
      return
    }
    try {
      val descriptor = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
      val opened = PdfRenderer(descriptor)
      fd = descriptor
      renderer = opened
      for (i in 0 until opened.pageCount) {
        val aspect = synchronized(lock) { opened.openPage(i).use { it.height.toFloat() / max(1, it.width) } }
        val view = PageView(context, i, opened.pageCount, aspect)
        pages.add(view)
        column.addView(view)
      }
      sizePages()
      onLoad(mapOf("pageCount" to opened.pageCount))
      renderVisible(force = true)
    } catch (e: SecurityException) {
      onError(mapOf("message" to "This PDF is protected with a password."))
    } catch (e: Exception) {
      onError(mapOf("message" to "This PDF couldn't be opened."))
    }
  }

  private fun sizePages() {
    val width = (this.width * zoom).roundToInt()
    if (width <= 0) return
    for (page in pages) {
      val lp = page.layoutParams as? LinearLayout.LayoutParams ?: LinearLayout.LayoutParams(width, 0)
      lp.width = width
      lp.height = (width * page.aspect).roundToInt()
      lp.bottomMargin = (8 * resources.displayMetrics.density).roundToInt()
      page.layoutParams = lp
    }
    column.requestLayout()
  }

  private fun setZoom(next: Float) {
    val clamped = min(MAX_ZOOM, max(MIN_ZOOM, next))
    if (clamped == zoom) return
    // Keep what is in the middle of the screen in the middle.
    val ratio = clamped / zoom
    val centreY = vertical.scrollY + vertical.height / 2f
    val centreX = horizontal.scrollX + horizontal.width / 2f
    zoom = clamped
    sizePages()
    vertical.post {
      vertical.scrollTo(0, (centreY * ratio - vertical.height / 2f).roundToInt())
      horizontal.scrollTo((centreX * ratio - horizontal.width / 2f).roundToInt(), 0)
    }
  }

  /** Draws the marks; true when they changed. */
  private fun mark(): Boolean {
    val key = highlights.joinToString("|") { h -> "${h.page}:" + h.rects.joinToString(";") { "${it.left},${it.top},${it.width},${it.height}" } }
    if (key == drawnKey) return false
    drawnKey = key
    pages.forEach { it.marks = emptyList() }
    for (h in highlights) {
      val page = pages.getOrNull(h.page - 1) ?: continue
      page.marks = h.rects.map { RectF((it.left / 100).toFloat(), (it.top / 100).toFloat(), ((it.left + it.width) / 100).toFloat(), ((it.top + it.height) / 100).toFloat()) }
    }
    pages.forEach { it.invalidate() }
    return true
  }

  /** The page's top, or its first marked line a line and a half below the top of the screen. */
  private fun goTo(number: Int) {
    val page = pages.getOrNull(number - 1) ?: return
    val first = page.marks.firstOrNull()
    val y = if (first != null) page.top + (first.top * page.height - first.height() * page.height * 1.5f).roundToInt() else page.top
    val x = if (first != null && zoom > 1f) (first.left * page.width).roundToInt() else 0
    vertical.scrollTo(0, max(0, y))
    horizontal.scrollTo(max(0, x), 0)
    renderVisible(force = false)
  }

  private fun visibleRange(): IntRange {
    if (pages.isEmpty()) return IntRange.EMPTY
    val top = vertical.scrollY
    val bottom = top + vertical.height
    val first = pages.indexOfFirst { it.bottom >= top }.coerceAtLeast(0)
    val last = pages.indexOfLast { it.top <= bottom }.coerceAtLeast(first)
    return first..last
  }

  private fun reportPage() {
    if (pages.isEmpty()) return
    val middle = vertical.scrollY + vertical.height / 2
    val index = pages.indexOfFirst { middle >= it.top && middle <= it.bottom + 8 * resources.displayMetrics.density }
    val page = (if (index >= 0) index else visibleRange().first) + 1
    if (page != reportedPage) {
      reportedPage = page
      onPageChange(mapOf("page" to page))
    }
  }

  /** Bitmaps for the pages on screen and RENDER_AROUND either side; the others let go. */
  private fun renderVisible(force: Boolean) {
    val r = renderer ?: return
    val range = visibleRange()
    if (range.isEmpty()) return
    val keep = max(0, range.first - RENDER_AROUND)..min(pages.size - 1, range.last + RENDER_AROUND)
    pages.forEachIndexed { i, page -> if (i !in keep) page.release() }
    val width = min(MAX_BITMAP_WIDTH, (this.width * zoom).roundToInt())
    if (width <= 0) return
    for (i in keep) {
      val page = pages[i]
      if (!force && page.bitmapWidth >= width) continue
      if (page.pendingWidth == width) continue
      page.pendingWidth = width
      worker.execute {
        val bitmap = try {
          synchronized(lock) {
            if (renderer !== r) return@execute
            r.openPage(i).use { p ->
              val height = max(1, (width * p.height.toFloat() / max(1, p.width)).roundToInt())
              Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also {
                it.eraseColor(Color.WHITE)
                p.render(it, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
              }
            }
          }
        } catch (e: Exception) {
          null
        }
        main.post {
          if (page.pendingWidth == width) page.pendingWidth = 0
          if (bitmap != null && renderer === r) page.show(bitmap) else bitmap?.recycle()
        }
      }
    }
  }

  private fun closeDocument() {
    pages.forEach { it.release() }
    pages.clear()
    column.removeAllViews()
    synchronized(lock) {
      try {
        renderer?.close()
      } catch (_: Exception) {
      }
      renderer = null
      try {
        fd?.close()
      } catch (_: Exception) {
      }
      fd = null
    }
  }

  fun close() {
    closeDocument()
    worker.shutdownNow()
  }
}

/** One page: its bitmap scaled into the page's box, then the marks over it. */
@SuppressLint("ViewConstructor")
private class PageView(context: Context, index: Int, count: Int, val aspect: Float) : View(context) {
  private var bitmap: Bitmap? = null
  var pendingWidth = 0
  var marks: List<RectF> = emptyList()
  private val paper = Paint().apply { color = Color.WHITE }
  private val ink = Paint(Paint.FILTER_BITMAP_FLAG)
  private val mark = Paint().apply { color = Color.argb(115, 250, 204, 21) }
  private val box = RectF()

  val bitmapWidth: Int get() = bitmap?.width ?: 0

  init {
    contentDescription = "Page ${index + 1} of $count"
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
  }

  fun show(next: Bitmap) {
    bitmap?.recycle()
    bitmap = next
    invalidate()
  }

  fun release() {
    bitmap?.recycle()
    bitmap = null
    pendingWidth = 0
  }

  override fun onDraw(canvas: Canvas) {
    box.set(0f, 0f, width.toFloat(), height.toFloat())
    canvas.drawRect(box, paper)
    bitmap?.let { canvas.drawBitmap(it, null, box, ink) }
    for (m in marks) canvas.drawRect(m.left * width, m.top * height, m.right * width, m.bottom * height, mark)
  }
}
