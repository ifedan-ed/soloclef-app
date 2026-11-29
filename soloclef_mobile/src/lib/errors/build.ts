// Which build a report to the server came from (the client-error route's
// `build`): its own file so the API layer's contract reports can use it
// without importing the API client's instance (lib/errors/contractReports.ts).
import Constants from "expo-constants";

export function buildLabel(): string {
  const version = Constants.expoConfig?.version ?? "0";
  return `app-${version}`.slice(0, 64);
}
