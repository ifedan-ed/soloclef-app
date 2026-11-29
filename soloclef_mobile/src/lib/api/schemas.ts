// The one answer the app checks at run time: the session. Everything else is
// typed from the backend's own OpenAPI document (openapi.d.ts, generated from
// ../../../openapi.json by `npm run api:types`). tests/api-contract.test.ts
// holds these schemas to the backend's RefreshTokenResponse and
// AppSessionResponse.
import { z } from "zod";

export const tokenResponseSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string().nullish(),
  token_type: z.string().default("bearer"),
  access_expires_at: z.number(),
  /** The refresh token's family, one per sign-in (B3): this phone's row in the signed-in devices list. */
  session_id: z.string().nullish(),
  /**
   * The phone's known-device token for this server (soloclef_api
   * internal/knowndevice), in a sign-in's answer, never a refresh's: the
   * client keeps it (KnownDeviceStore) and sends it with the next password
   * sign-in, so a stranger's wrong passwords elsewhere never hold this phone up.
   */
  known_device: z.string().nullish(),
});
export type TokenResponse = z.infer<typeof tokenResponseSchema>;

/** The app's own sign-in (B1): the session, plus the single sign-on's sign-out page when it has one. */
export const appSessionSchema = tokenResponseSchema.extend({ end_session_url: z.string().nullish() });
export type AppSession = z.infer<typeof appSessionSchema>;
