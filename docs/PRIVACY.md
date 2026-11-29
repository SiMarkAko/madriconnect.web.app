# MadriFinder Privacy Policy

Last updated: 2026-11-20

MadriFinder is a local services directory for Madridejos, Cebu. This policy explains what information the app stores, what it sends over the network, and what you can control.

## Summary

- The app has no accounts, advertising, analytics, or crash reporting.
- Shop listings, your preferences, ratings/reviews, and reports are stored on your device.
- Location access is optional and used only for nearby shops, directions, and setting a shop pin.
- Map tiles, fonts, and CDN assets come from third-party services that may see your IP address.
- Demo shop sync may send shop listing data to the configured server over plain HTTP. A public release must use HTTPS.

## Information stored on your device

MadriFinder uses browser `localStorage` and PouchDB/IndexedDB for:

- Shop listings, including any shop photos or coordinates added by an admin
- Your session role (admin or guest)
- Preferences such as theme and language
- Ratings and reviews you submit; these are tied to a locally generated device identifier
- Reports you submit about incorrect shop information
- Cached map coordinates and nearby-shop results

This data stays on the device until you clear it from **Settings > Storage Management** or uninstall the app.

## Location information

If you grant location permission, the app uses your device location to:

- Show nearby shops and distances
- Center the map near you
- Help an admin set a shop location

Your location is not sold, shared with advertisers, or uploaded as personal profile data. Denying location permission does not prevent you from browsing the directory.

## Network and third-party services

The app loads resources and may contact these services:

- OpenStreetMap / ArcGIS tile servers for map imagery
- Nominatim OpenStreetMap geocoding when an admin sets a shop location by address
- Google Fonts, jsDelivr, and unpkg for fonts and UI libraries
- A configured CouchDB-compatible sync server for shop listings

These services necessarily receive standard request data such as your IP address, user agent, and the resource requested. Their own privacy policies apply.

## Shop listing sync

When sync is enabled, shop listing changes may replicate between your device and the configured MadriFinder server. Sync payloads contain shop directory data, not your contacts, photos from your device, location history, reviews, or reports.

The current demo server URL uses plain HTTP on a local network. That traffic is not encrypted in transit. Before public release, the app must be configured with an HTTPS endpoint and cleartext traffic rules must be removed.

## Ratings, reviews, and reports

Ratings, reviews, and reports you create are stored only on the device where you create them. They are not uploaded to the sync server and are not visible to other users. A locally generated identifier prevents duplicate reviews from the same device.

## How information is used

Information is used only to:

- Display and filter local shop listings
- Provide map, directions, and nearby-shop features
- Remember app preferences and session state
- Let admins manage shop directory data
- Store your own reviews and reports locally

## Sharing

MadriFinder does not sell personal information. Shop listing data may be shared with the configured sync server so all users see the same directory. Third-party service providers receive only the technical data needed to serve map tiles, fonts, libraries, and geocoding requests.

## Security

Local app data is protected by the Android app sandbox but is not separately encrypted by MadriFinder. Anyone with physical access to an unlocked device or with root access may be able to read app data. Do not enter sensitive personal information in shop reviews or reports.

## Children's privacy

MadriFinder is not directed to children under 13. The app does not knowingly collect personal information from children.

## Your choices

- Use the app as a guest without logging in
- Deny location permission and use search/filters instead
- Disable sync if available in your build
- Clear local data from **Settings > Storage Management**
- Uninstall the app to remove all locally stored data

## Changes to this policy

Updates will be posted here with a new "Last updated" date and in the app's **Settings > Privacy Policy** screen.

## Contact

For privacy questions, use the developer contact information published with the release.
