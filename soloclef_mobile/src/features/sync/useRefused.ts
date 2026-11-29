// The outbox's refused changes (lib/outbox/outbox.ts), as a screen reads
// them: kept until the person dismisses them, each with its text to copy.
import { useEffect, useState } from "react";

import { onChange, refused, type Refused } from "../../lib/outbox/outbox";

export function useRefused(): Refused[] {
  const [list, setList] = useState<Refused[]>(() => refused());
  useEffect(() => onChange(() => setList(refused())), []);
  return list;
}
