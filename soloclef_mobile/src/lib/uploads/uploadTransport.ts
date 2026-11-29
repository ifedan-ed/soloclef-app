// One file, sent as one multipart request by the phone's own transfer
// service (plan §5 "One background multipart upload per file"):
// expo-file-system 57's UploadTask, whose iOS session is 'background' by
// default, so a 500 MB file keeps going with the app suspended. The browser
// build has its own (uploadTransport.web.ts). The queue (uploadQueue.ts)
// decides what to send and when; this only sends.
import { File, UploadType } from "expo-file-system";

export type UploadRequest = {
  url: string;
  /** The file on this phone (file://). */
  uri: string;
  name: string;
  mimeType: string;
  /** The multipart field the server reads the file from ("files"). */
  fieldName: string;
  headers: Record<string, string>;
  /** The other multipart fields. */
  parameters: Record<string, string>;
  onProgress: (sent: number, total: number) => void;
};

export type UploadReply = { status: number; body: string };

export type UploadHandle = { done: Promise<UploadReply>; cancel: () => void };

export function startUpload(request: UploadRequest): UploadHandle {
  const task = new File(request.uri).createUploadTask(request.url, {
    httpMethod: "POST",
    uploadType: UploadType.MULTIPART,
    fieldName: request.fieldName,
    mimeType: request.mimeType,
    headers: request.headers,
    parameters: request.parameters,
    sessionType: "background",
    onProgress: ({ bytesSent, totalBytes }) => request.onProgress(bytesSent, totalBytes),
  });
  const done = task.uploadAsync().then((result) => ({ status: result.status, body: result.body }));
  return { done, cancel: () => task.cancel() };
}

/** Deletes a file this app made in its cache (a picker's copy), once it is uploaded. */
export function removeCachedFile(uri: string): void {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Already gone, or not ours to delete.
  }
}
