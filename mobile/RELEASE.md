# mobile-v0.1.0

The first Laylat Mafia app for Android and iPhone. Join by game code or QR, reopen your saved seat, view your role, and vote. Storytellers can create games, share invitations and TV links, run the night log and round controls, and manage voting. The TV stays in a browser. Arabic is the default; English is available in the app.

- **Android (`.apk`):** standalone test build with the Android debug signature. Install from the downloaded file; no app store or Metro server is needed. For private signing and future updates, see [mobile/SIGNING.md](https://github.com/ahmad-thabet/laylat-mafia/blob/main/mobile/SIGNING.md).
- **iPhone (`-unsigned.ipa`):** compiled for iPhone, but unsigned. It does not install directly. Use the free personal-device Xcode route and expect to reprovision every seven days, as [Apple documents](https://developer.apple.com/help/account/basics/about-your-developer-account/). The repository includes the steps.
- **Checksums (`SHA256SUMS.txt`):** verify the downloaded files before installing or signing.

Builds and automated checks passed. Physical installs, camera behavior, and party Wi-Fi remain unverified. Advanced deck editing, profiles/history, and owner tools stay on the web. This is not an App Store or Google Play release, and the web version did not change.

Issues: #137, #138, #139.
