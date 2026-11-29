// The signed-in devices list (B3, GET /auth/devices): how each row reads.
import type { Schemas } from "../../lib/api/typed";
import { formatDateTime } from "../../lib/format/dates";

export type Device = Schemas["DeviceRead"];

/** What to call a device: its own label, else what kind of session it is. */
export function deviceName(d: Pick<Device, "device_label" | "kind">): string {
  if (d.device_label) return d.device_label;
  return d.kind === "app" ? "A phone" : "A browser or the desktop app";
}

/** The line under the name. */
export function deviceDetail(d: Pick<Device, "signed_in_at" | "last_used_at" | "expires_at" | "kind">, locale: string): string {
  const parts = [`Signed in ${formatDateTime(d.signed_in_at, locale)}`, `last used ${formatDateTime(d.last_used_at, locale)}`];
  if (d.kind === "app") parts.push(`ends ${formatDateTime(d.expires_at, locale)}`);
  return parts.join(" · ");
}
