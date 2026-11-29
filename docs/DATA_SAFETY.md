# Google Play Data Safety Notes

Use these answers for the Play Console Data Safety form. Revisit them whenever app behavior changes.

## Declared practices

| Data type | Collected? | Shared? | Purpose | Retention |
|---|---|---|---|---|
| Location (coarse/fine) | Yes, only when permission is granted | No | Nearby shops, map centering, shop pin placement | Used at runtime; not uploaded |
| Name or nickname in reviews | Yes, optional | No | Display a locally stored review | Until user clears app data |
| User content (reviews, report notes, shop photos added by admin) | Yes | No for reviews/reports; shop listings may sync | Store user feedback and maintain the shop directory | Until user clears app data; server retention follows server owner policy |
| Device identifier | Yes, app-generated random ID | No | Prevent duplicate reviews from the same device | Until user clears app data |
| Shop listing data | Yes | Yes, with configured sync server | Keep the directory consistent across devices | Until removed by admin/server operator |
| Purchase history | No | No | Not applicable | Not applicable |
| Financial info | No | No | Not applicable | Not applicable |
| Health & fitness | No | No | Not applicable | Not applicable |
| Contacts | No | No | Not applicable | Not applicable |
| Personal identifiers other than optional review name | No | No | Not applicable | Not applicable |
| Diagnostics / crash logs | No | No | Not applicable | Not applicable |

## Encryption in transit

- Third-party map, font, CDN, and geocoding requests use HTTPS.
- The current demo sync endpoint uses plain HTTP. This must be changed to HTTPS before Play release.
- Do not claim "Data is encrypted in transit" until the sync endpoint is HTTPS and cleartext traffic is disabled.

## Data deletion

The app provides an in-app **Settings > Storage Management** screen to clear locally stored data, and uninstalling the app removes local data. There is no account-based server-side deletion flow because the app has no user accounts.

## Security practices

- No analytics, ads, crash reporting, or account system.
- Admin authentication is currently client-side and must be replaced with server-side authorization before public release.
- Local storage is protected by the Android app sandbox but is not separately encrypted.

## Third-party disclosure wording

MadriFinder sends standard request metadata to third-party providers that serve map tiles, fonts, UI libraries, and geocoding. Shop directory data may be sent to the configured MadriFinder sync server. Reviews, reports, device identifiers, and user location are not sent to third parties.

## Privacy policy URL

Publish `docs/PRIVACY.md` at a public URL and paste that URL into the Play Console store listing and Data Safety form.
