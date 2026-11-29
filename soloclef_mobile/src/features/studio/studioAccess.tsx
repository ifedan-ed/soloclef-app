// How the Studio viewers reach an output's files: with this phone's session
// (the default, a notebook's Studio), or through a public link, signed out
// (features/public: a shared output), where the
// link in each file's address is the only key and nothing is sent with it.
// A viewer reads the context instead of calling the session client itself,
// so the same viewers draw both, as the website feeds its ArtifactRenderer
// a shared output's manifest. In public mode nothing is written back: study
// progress stays on the page (studyMutations.ts), Open in… is the public
// Download (DocumentViewer.tsx), audio and video play from the public
// address directly.
import { createContext, useContext, type ReactNode } from "react";

import { api } from "../../lib/api/instance";
import { serverUrl } from "../../lib/api/server";

export type StudioAccess = {
  /** Signed out, through a public link. */
  public: boolean;
  /** A file's bytes (a GET of its content_url). */
  fetchFile: (contentUrl: string, signal?: AbortSignal) => Promise<Response>;
  /** A file's address a player or a downloader can open by itself (public mode only). */
  directUrl: (contentUrl: string) => string | null;
};

export const ACCOUNT_ACCESS: StudioAccess = {
  public: false,
  fetchFile: (contentUrl, signal) => api.fetchAuthed(contentUrl, { signal }),
  directUrl: () => null,
};

const absolute = (contentUrl: string) => (/^https?:\/\//i.test(contentUrl) ? contentUrl : `${serverUrl()}${contentUrl.startsWith("/") ? "" : "/"}${contentUrl}`);

export const PUBLIC_ACCESS: StudioAccess = {
  public: true,
  fetchFile: (contentUrl, signal) => fetch(absolute(contentUrl), { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", signal }),
  directUrl: absolute,
};

const Ctx = createContext<StudioAccess>(ACCOUNT_ACCESS);

/** Wrap the viewers of a public page: they read its files without a session and write nothing back. */
export function PublicStudioAccess({ children }: { children: ReactNode }) {
  return <Ctx.Provider value={PUBLIC_ACCESS}>{children}</Ctx.Provider>;
}

export function useStudioAccess(): StudioAccess {
  return useContext(Ctx);
}
