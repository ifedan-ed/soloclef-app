// A write from a settings screen: runs it, refreshes what it changed, says
// what happened in a toast (the server's own sentence when it refused), and
// keeps a busy flag for the button meanwhile. Nothing here is queued: these
// writes need the server (plan §3.3 lists what the outbox takes).
import { useCallback, useState } from "react";

import { errorMessage } from "../../lib/api/errors";
import { useToast } from "../../ui/Toast";
import { useInvalidateSettings } from "./queries";

export function useAction<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
  options: {
    /** Said when it worked (or a function of the answer). */
    done?: string | ((result: R, ...args: A) => string | void);
    /** Said when it failed and the server gave no sentence. */
    failed: string;
    /** The reads to refresh afterwards (keys under the account). */
    refresh?: (string | number)[][];
    after?: (result: R, ...args: A) => void | Promise<void>;
  },
) {
  const toast = useToast();
  const invalidate = useInvalidateSettings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(
    async (...args: A): Promise<R | undefined> => {
      setBusy(true);
      setError(null);
      try {
        const result = await fn(...args);
        for (const key of options.refresh ?? []) void invalidate(...key);
        const said = typeof options.done === "function" ? options.done(result, ...args) : options.done;
        if (said) toast(said);
        await options.after?.(result, ...args);
        return result;
      } catch (e) {
        const message = errorMessage(e, options.failed);
        setError(message);
        toast(message, { error: true });
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    // The options are read at call time; a screen passes them as literals.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fn, toast, invalidate],
  );
  return { run, busy, error, clearError: () => setError(null) };
}
