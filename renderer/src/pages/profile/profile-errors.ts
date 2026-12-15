// What the profile page shows for a failed request: the server's text under its field for 422, the wait for 429,
// otherwise one sentence for the whole form.
import { isApiError } from "../../api/errors";
import { retryAfterText, type Text } from "../../i18n";

export interface ProfileError {
  /** First message of each field the server named. */
  fields: Record<string, string>;
  /** Message for the whole form, when no field is named. */
  form: string | null;
}

export function profileError(t: Text, error: unknown): ProfileError {
  if (isApiError(error, "validation")) {
    const fields: Record<string, string> = {};
    for (const [name, messages] of Object.entries(error.fieldErrors)) {
      if (messages[0]) fields[name] = messages[0];
    }
    return { fields, form: Object.keys(fields).length > 0 ? null : t.serverErrorText };
  }
  if (isApiError(error, "throttled")) return { fields: {}, form: `${t.throttledTitle}. ${retryAfterText(t, error.retryAfter)}` };
  if (isApiError(error, "session-refreshed")) return { fields: {}, form: t.sessionRefreshed };
  if (isApiError(error, "network")) return { fields: {}, form: t.networkErrorText };
  return { fields: {}, form: t.serverErrorText };
}

export const NO_ERROR: ProfileError = { fields: {}, form: null };
