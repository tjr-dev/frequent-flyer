# Signing and notarizing the Mac app

Downloads from a browser get a "Frequent Flyer can't be opened because Apple cannot check it for malicious software" warning until the app is **notarized** by Apple. That needs an [Apple Developer Program](https://developer.apple.com/programs/) membership ($99/year). Until then, friends can use the [one-line installer](../README.md#mac) or the Control-click → Open steps.

The release workflow already signs and notarizes the Mac builds. It switches on as soon as these five repository secrets exist (GitHub → Settings → Secrets and variables → Actions):

| Secret | What it is |
|---|---|
| `MACOS_CERT_P12` | Your **Developer ID Application** certificate and private key, exported from Keychain Access as a `.p12`, then base64-encoded: `base64 -i cert.p12 \| pbcopy` |
| `MACOS_CERT_PASSWORD` | The password you set when exporting the `.p12` |
| `APPLE_ID` | The Apple ID email of your developer account |
| `APPLE_TEAM_ID` | Your 10-character Team ID ([developer.apple.com/account](https://developer.apple.com/account) → Membership) |
| `APPLE_APP_PASSWORD` | An app-specific password from [account.apple.com](https://account.apple.com) → Sign-In and Security → App-Specific Passwords |

To get the certificate: in Xcode → Settings → Accounts → Manage Certificates → **+** → *Developer ID Application*, then export it from Keychain Access (it's under *My Certificates*).

Then push a new tag (e.g. `v0.3.2`). The Mac jobs sign every binary with the hardened runtime, submit the app to Apple's notary service, wait for approval, and staple the ticket, so the downloaded app opens without the warning.
