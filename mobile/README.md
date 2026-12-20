# Laylat Mafia mobile · ليلة المافيا للجوال

Expo / React Native app in its own npm package. The web app stays at the repository root and owns the rules and API. The app stores the last seat on the phone with the operating system's secure storage. The room code lets you join; it does not transfer a saved seat across phones or between the browser and the app.

- Player: type the room code or scan the room QR, reconnect to the saved seat, reveal or hide your role, and vote when the storyteller opens it.
- Storyteller: create a game, share the room QR or link, start and manage a round, control voting, and open the TV in a browser. Advanced deck editing, profiles, and owner dashboards remain on the web.
- Arabic and English, with navy and gold throughout. Connection polling stops in the background. Writes are not replayed automatically after a lost response.

```sh
cd mobile
npm ci
npm run typecheck
npm test
npx expo prebuild
npm run android  # with Android Studio and an emulator or attached phone
npm run ios      # with Xcode and a simulator or attached phone
```

The native release line uses `mobile-vX.Y.Z`, independently of the web release and its version footer. See [Signing and installing](SIGNING.md). Use dummy games for testing.

## العربية

تطبيق أندرويد وآيفون منفصل في مجلد `mobile` ويستخدم قواعد اللعبة وخادم الويب نفسيهما. انضم بالرمز أو بمسح QR، وافتح مكانك المحفوظ من الهاتف نفسه، واكشف دورك وصوّت عند فتح التصويت. يمكن للراوي إنشاء اللعبة ومشاركة الرابط وإدارة الجولة وسجل الليل والتصويت. تُفتح شاشة التلفاز في المتصفح. تبقى الإعدادات المتقدّمة والملفات الشخصية ولوحة المالك على الويب.

احفظ الوصول على الهاتف نفسه؛ رمز الغرفة وحده لا ينقل دورك إلى جهاز آخر. عند انقطاع الاتصال قبل الرد، حدّث اللعبة قبل تكرار الإجراء. راجع [تعليمات التثبيت والتوقيع](SIGNING.md).
