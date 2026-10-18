# UBC Access Map for iOS

A native SwiftUI app for the same campus map, data and API as the website.
The map uses MapLibre Native and the shared style in
`packages/shared/map-style.json`, so it looks the same as the web map.

## Requirements

- Xcode 26 or newer, with an iOS simulator
- [XcodeGen](https://github.com/yonaskolb/XcodeGen): `brew install xcodegen`
- iOS 17 or newer on the phone

The Xcode project is generated from `project.yml` and isn't committed.

## Run in the simulator

```bash
cd apps/ios
xcodegen
open UBCAccessMap.xcodeproj
```

Pick an iPhone simulator and press Run. To try "nearest washroom", set a
location on campus with Features → Location → Custom Location
(e.g. 49.2665, -123.2500).

The app uses the live API at `https://www.ubcaccessmap.xyz`. To use a local
API, set `UAM_API_BASE=http://localhost:4000` in the scheme's environment
variables.

## Run on your iPhone (free Apple ID)

1. In Xcode, go to Settings → Accounts and add your Apple ID.
2. Select the **UBCAccessMap** target, then Signing & Capabilities, and set
   Team to "(Personal Team)". If the bundle ID is taken, change it to
   something unique, e.g. `xyz.ubcaccessmap.app.<yourname>`.
3. Connect the iPhone by cable and choose it as the run destination.
4. On the phone, turn on Settings → Privacy & Security → **Developer Mode**
   and restart when asked.
5. Press Run. The first time, the phone may ask you to trust the developer:
   Settings → General → VPN & Device Management → your Apple ID → Trust.

Apps installed with a free Apple ID stop opening after 7 days. Press Run
again to reinstall.

### If code signing fails with "resource fork, Finder information, or similar detritus"

This happens when the build output is inside an iCloud-synced folder such
as `~/Documents`. Xcode's default build location (`~/Library/Developer/Xcode/DerivedData`)
avoids it, so don't set a custom derived-data path inside the repo.

## Tests

```bash
xcodebuild test -project UBCAccessMap.xcodeproj -scheme UBCAccessMap \
  -destination 'platform=iOS Simulator,name=iPhone 17'
```

- Unit tests decode trimmed copies of real API responses
  (`UBCAccessMapTests/Fixtures`), and check filters, nearest sorting, the
  offline cache and the Keychain.
- The UI test launches the app against the live API and opens the nearest
  washroom. It needs a simulated location on campus.

## Layout

| Folder | What's there |
|---|---|
| `Models/` | Codable mirrors of `packages/shared/src/schemas.ts` |
| `API/` | `APIClient` (async/await), with the session token in the Keychain |
| `Stores/` | `MapStore` (data, filters, selection, offline), `AuthStore`, `LocationStore`, `Filters`, `OfflineCache` |
| `Design/` | Colours and type matching the website |
| `Map/` | The MapLibre map and its overlays |
| `Views/` | Results sheet, building and washroom screens, sign-in, account |

## Not yet

These need the paid Apple Developer Program or App Store work:
- the home-screen widget;
- opening the emailed link straight into the app (Universal Links);
- TestFlight and the App Store;
- account deletion and a privacy page.

Signing in uses a 6-digit code from the email, which needs the API change on
the `ios-api` branch.
