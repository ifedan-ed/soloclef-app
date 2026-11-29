// The browser build's upload: the file the picker handed over (a blob: URL
// of the browser's File) sent as multipart form data by XMLHttpRequest,
// which reports progress and can be aborted. Only the tests run it.
import type { UploadHandle, UploadRequest } from "./uploadTransport";

export type { UploadHandle, UploadReply, UploadRequest } from "./uploadTransport";

export function startUpload(request: UploadRequest): UploadHandle {
  const xhr = new XMLHttpRequest();
  const done = new Promise<{ status: number; body: string }>((resolve, reject) => {
    fetch(request.uri)
      .then((r) => r.blob())
      .then((blob) => {
        const form = new FormData();
        for (const [key, value] of Object.entries(request.parameters)) form.append(key, value);
        form.append(request.fieldName, new File([blob], request.name, { type: request.mimeType }));
        xhr.open("POST", request.url);
        for (const [key, value] of Object.entries(request.headers)) xhr.setRequestHeader(key, value);
        xhr.upload.onprogress = (e) => request.onProgress(e.loaded, e.lengthComputable ? e.total : blob.size);
        xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText });
        xhr.onerror = () => reject(new Error("Network request failed"));
        xhr.onabort = () => reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
        xhr.send(form);
      }, reject);
  });
  return { done, cancel: () => xhr.abort() };
}

export function removeCachedFile(uri: string): void {
  try {
    URL.revokeObjectURL(uri);
  } catch {
    // Not a blob URL.
  }
}
