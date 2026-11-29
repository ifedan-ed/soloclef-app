// The app's PDF module (plan §3.5 "PDF", spike S6; docs/pdf.md): a PDF on
// the phone opened at a page with the cited passage marked. Native on the
// iPhone (PDFKit) and Android (PdfRenderer); a stand-in in the browser build
// (src/*.web.*). New native code: it needs a new build (RELEASING.md).
export { PdfView } from "./src/PdfView";
export { default as PdfViewModule } from "./src/PdfViewModule";
export type { PageHighlight, PdfViewProps, PercentRect } from "./src/PdfView.types";
