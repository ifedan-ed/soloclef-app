// Download as PDF under an answer: the server typesets the saved answer
// (soloclef_api, GET /api/v1/threads/{thread}/messages/{message}/pdf) with
// its question as the title, its maths drawn and its sources listed, and the
// app offers the file to the share sheet (lib/files/download.ts,
// fetchAndShare). The website's button does the same.

/** The route for one saved answer, dated in the phone's time zone when it has one. */
export function answerPdfPath(threadId: number, messageId: number, timeZone: string | null): string {
  const path = `/api/v1/threads/${threadId}/messages/${messageId}/pdf`;
  return timeZone ? `${path}?time_zone=${encodeURIComponent(timeZone)}` : path;
}

/** What the share sheet is told the file is, and what is said when the server gives no reason. */
export const PDF_FILE = { mimeType: "application/pdf", uti: "com.adobe.pdf", failed: "Couldn't make the PDF. Try again." } as const;
