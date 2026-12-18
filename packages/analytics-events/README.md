# @vet/analytics-events

What the web app and the API send PostHog, typed in one place (architecture doc, "Analytics").

- `ClientEvents` / `ServerEvents`: the event catalog. The browser sends only `ClientEvents`, and
  only after the visitor accepted analytics; orders reach PostHog only as `ServerEvents`, from
  the API, without amounts. A `Track` function rejects unknown names, server events and unknown
  properties at build time. Properties are only ever added.
- `scrubSearchTerm`, `scrubCampaignValue`, `scrubDomain`: the one scrub function. Terms and
  campaign values are trimmed, lower-cased and their Arabic letter forms unified; anything over
  100 characters or holding an email, a phone number or a run of 6 or more digits that is not a
  whole barcode is dropped. Digits alone stay only as a barcode of 12 to 14 digits with a valid
  check digit that does not start with `00` or `20`, the way phone numbers are written in full;
  an 8-digit EAN never stays, since a Cairo landline has 8 digits too. Referring sites keep their
  host name only.
- `CONSENT_POLICY_VERSION`: the version of the privacy notice. Bump it when the notice changes
  materially: the web app's banner asks again, and the API counts only a choice made under this
  version as consent for analytics.
- `firstTouchFromLanding`, `serializeFirstTouch`, `parseFirstTouch`: where a visitor first came
  from (UTM source, medium, campaign and the referring domain). The web app keeps it in memory,
  then in a first-party cookie for 90 days once the visitor accepts analytics, and sends it with
  a sign-up in the `X-First-Touch` header; Identity puts it on `identity.UserRegistered`.

```ts
import { scrubSearchTerm, type Track } from '@vet/analytics-events';

scrubSearchTerm('  فِيتامين للقطّة '); // 'فيتامين للقطه'
scrubSearchTerm('mahdy@example.com'); // null
```
