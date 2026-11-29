// The Sources track's files in the session: the upload queue
// (lib/uploads/uploadQueue.ts) carries on with what was waiting once someone
// is signed in (after a restart), and signing out cancels and forgets it at
// the first step, before the token it was sending with is revoked; the
// downloaded originals (lib/files/download.ts) go at the files step
// (plan §4.4, features/auth/signOutSteps.ts).
import { useEffect } from "react";

import { clearDownloads } from "../../../lib/files/download";
import { clearUploads, resumeUploads } from "../../../lib/uploads/uploadQueue";
import { onSignOut } from "../../auth/signOutSteps";

onSignOut("streams", () => clearUploads());
onSignOut("files", () => clearDownloads());

/** Mounted once behind sign-in (src/app/(app)/_layout.tsx). */
export function useResumeUploads(): void {
  useEffect(() => {
    void resumeUploads();
  }, []);
}
