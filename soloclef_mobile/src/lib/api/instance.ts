// The app's one API client: the server chosen now (lib/api/server.ts, read at
// each request) and this phone's session (lib/storage/session.ts), which is
// only ever sent to the server it belongs to.
import { contractReporter, driftReporter } from "../errors/contractReports";
import { localeHeaders } from "../i18n/locale";
import { secureKnownDeviceStore } from "../storage/knownDevice";
import { secureSessionStore } from "../storage/session";
import { onContractDrift, onContractError } from "./answers";
import { ApiClient } from "./client";
import { defaultServerUrl, serverUrl } from "./server";
import { endpoints } from "./endpoints";
import { typed } from "./typed";

export const api = new ApiClient({ baseUrl: serverUrl, legacyServer: defaultServerUrl, store: secureSessionStore, knownDevices: secureKnownDeviceStore, headers: localeHeaders });

export const backend = typed(api);

// Every answer the app refused (lib/api/answers.ts), the saved cache's included, leaves one line in the
// server's log per route and place (lib/errors/contractReports.ts).
onContractError(contractReporter(api));
// A value the app does not know (a new type or status) is no error: one line per route and field, to learn it.
onContractDrift(driftReporter(api));

/** The shell's calls (lib/api/endpoints.ts) over this client. */
export const calls = endpoints(backend);
