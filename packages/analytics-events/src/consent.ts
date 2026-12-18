/**
 * The version of the privacy notice the consent banner and the account settings show (architecture
 * doc, "Privacy and consent"). Bump it whenever the notice changes materially: the web app then
 * asks again, and the API counts only a choice made under this version as consent
 * (`Consents.isGranted`), so nothing reaches PostHog under words the person never saw.
 */
export const CONSENT_POLICY_VERSION = '2026-12-18';
