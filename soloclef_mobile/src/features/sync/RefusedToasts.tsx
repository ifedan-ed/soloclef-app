// Says at once when the server refuses a change made on this phone, wherever
// the person is (the outbox keeps it, with its text, under More → Not saved).
import { useEffect } from "react";

import { CONFLICT, onRefused } from "../../lib/outbox/outbox";
import { useToast } from "../../ui/Toast";

export function RefusedToasts() {
  const toast = useToast();
  useEffect(
    () =>
      onRefused((r) =>
        toast(r.status === CONFLICT ? `Not sent: ${r.what} was changed somewhere else. Yours is under More → Not saved.` : `Not saved: ${r.what}. ${r.reason}`, { error: true }),
      ),
    [toast],
  );
  return null;
}
