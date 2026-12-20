# Installing the sideload builds

Download only from this repository's GitHub Releases. Compare each download to the attached `SHA256SUMS.txt` before using it. Physical installs were not verified for this release.

## Android

Download `laylat-mafia-0.1.0.apk` and open it on your Android phone. If Android prompts, allow the browser or file manager you are using to install this one file, then turn that permission off again. The APK contains its JavaScript bundle and does not need Metro.

This APK is a test build signed with the Android debug key, not a private publisher key. Do not treat the debug signature as proof of publisher identity. A private signing key is needed for longer-term distribution: create and back it up in your own secure storage, then configure your local Android build to use it. Do not commit a keystore or passwords. An APK signed with a different key cannot update the debug-signed install in place. Uninstalling removes the app's saved game access, so do it between games.

## iPhone

The `-unsigned.ipa` is an unsigned device archive, not a tap-to-install download. The free official route is to build and run on your own iPhone using Xcode on a Mac:

1. Check out the same mobile release tag. In `mobile`, run `npm ci` and `npx expo prebuild --platform ios`, then open the generated `.xcworkspace` in Xcode.
2. Sign in to Xcode with your Apple Account. Under Signing & Capabilities select your Personal Team and use automatic signing. If Xcode requires a locally unique bundle ID, choose one unique to your Personal Team.
3. Connect your iPhone, set it as the run target, and build/run. Follow Xcode's instructions if the iPhone asks for Developer Mode. Keep the same bundle ID for an in-place reinstall; changing it creates a different install.
4. The free Personal Team profile expires after seven days. Rebuild and reinstall from Xcode to renew it. This process is for your personal device and is not a public distribution method.

[Apple's Personal Team limits](https://developer.apple.com/help/account/basics/about-your-developer-account/) · [Xcode's on-device signing instructions](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices)

## بالعربية

على أندرويد: نزّل ملف APK من إصدار GitHub وافتحه. هذا إصدار تجريبي بتوقيع التصحيح؛ لا تستخدم مفتاحه للنشر. على آيفون: ملف IPA غير موقّع ولا يُثبّت بمجرد فتحه. استخدم Xcode على جهاز Mac وحساب Apple المجاني ضمن Personal Team لتثبيته على هاتفك. تنتهي صلاحية التوقيع بعد سبعة أيام ويجب إعادة البناء والتثبيت.
