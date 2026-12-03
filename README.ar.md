# ليلة المافيا (laylat-mafia)

[English](README.md) | [العربية](README.ar.md)

[![CI](https://github.com/ahmad-thabet/laylat-mafia/actions/workflows/ci.yml/badge.svg)](https://github.com/ahmad-thabet/laylat-mafia/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ahmad-thabet/laylat-mafia?label=release)](https://github.com/ahmad-thabet/laylat-mafia/releases/latest)
[![License: MIT](https://img.shields.io/github/license/ahmad-thabet/laylat-mafia)](LICENSE)

تطبيق ويب للهاتف لإدارة لعبة **المافيا** وجهاً لوجه. شخص واحد هو **الراوي** (المشرف، ولا يلعب). كل الآخرين ينضمون من هواتفهم برمز QR أو برمز من 4 خانات، ويحصل كل واحد على دوره السري كبطاقة لعب. اللغة الافتراضية هي العربية (من اليمين إلى اليسار) مع الإنجليزية. يفتح المسار الرئيسي بالعربية مهما كانت لغة المتصفح، وزر اللغة يبدّل ويتذكر اختيارك على كل جهاز. السمة فاتحة أو داكنة وتتبع الهاتف افتراضياً.

- Next.js 15 (App Router وTypeScript) وTailwind CSS v4
- `next-intl` (`/ar` و`/en`) وDrizzle ORM مع Postgres (Neon)
- بلا حسابات وبلا WebSockets: الرموز في `localStorage` والتحديث كل 2.5 ثانية

## لقطات الشاشة

بعرض 375 بكسل، بالعربية والإنجليزية وبالسمتين الفاتحة والداكنة.

| الرئيسية (داكنة) | الردهة ورمز QR | نص الراوي | بطاقة الدور |
| --- | --- | --- | --- |
| <img src="docs/screenshots/home-ar-dark.png" width="180" alt="الرئيسية"> | <img src="docs/screenshots/lobby-ar-dark.png" width="180" alt="الردهة"> | <img src="docs/screenshots/storyteller-ar-dark.png" width="180" alt="نص الراوي"> | <img src="docs/screenshots/card-ar-dark.png" width="180" alt="بطاقة الدور"> |

| الرئيسية (فاتحة، إنجليزي) | الأدوار والبطاقات | الراوي (فاتحة) | بطاقة الدور (إنجليزي) |
| --- | --- | --- | --- |
| <img src="docs/screenshots/home-en-light.png" width="180" alt="Home"> | <img src="docs/screenshots/roles-en-dark.png" width="180" alt="Roles"> | <img src="docs/screenshots/storyteller-en-light.png" width="180" alt="Storyteller"> | <img src="docs/screenshots/card-en-dark.png" width="180" alt="Role card"> |

## المزايا

- ينشئ الراوي لعبة، وينضم اللاعبون برمز QR أو رمز من 4 خانات، ويرون بطاقة دورهم السرية.
- الأدوار: مافيا ومواطن ومحقق وطبيب، إضافة إلى أدوار مخصصة بلغتين. حفظ وتحميل إعداد الأدوار على الجهاز.
- نص الليل وتتبع الأحياء والأموات وكشف الفائز تلقائياً وجولة جديدة دون إعادة الانضمام.
- يستطيع الراوي إنهاء اللعبة وحذفها من الردهة (مثلاً إن أنشأها بالخطأ).
- العربية افتراضياً، والإنجليزية، وسمة فاتحة وداكنة. الإصدار ورابط GitHub في أسفل الصفحة.

## التشغيل

```bash
pnpm install
cp .env.example .env.local        # DATABASE_URL, CRON_SECRET
pnpm db:migrate
pnpm dev
```

للتطوير بلا قاعدة بيانات: `DATABASE_URL=pglite:memory`. الاختبارات تستخدمه.

## الاختبارات والتكامل المستمر

يعمل [GitHub Actions](.github/workflows/ci.yml) عند دمج فرع الإصدار في `main` (وعلى طلبات الدمج إليه): فحص الأنواع، واختبارات الوحدات والـ API، ثم البناء وسيناريوهات اللعب الكاملة في متصفح حقيقي. الخدمة مجانية لأن المستودع عام.

- `pnpm test`: سيناريوهات لعب كاملة عبر الـ API وباقي اختبارات المنطق.
- `pnpm test:e2e`: Playwright بعرض 375 بكسل، يشمل العربية افتراضياً وتذكر اللغة وإنهاء اللعبة من الردهة.

## الترخيص

MIT
