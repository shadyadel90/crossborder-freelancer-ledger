<div dir="rtl">

# إحنا فين دلوقتي

آخر تحديث: 28 ديسمبر 2026، الساعة 8:47 مساءً بتوقيت القاهرة.

## خلص

- الخطة والقرارات (ADRs): [الخطة](all-countries/scope.md)، [القرارات](adr/README.md). [PR 57](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/57)
- المحرك اللي بيحسب من نِسب ليها مصدر، ومصر 2026. [PR 58](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/58)
- بريطانيا وأمريكا من صفحات الضرايب الرسمية. [PR 59](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/59)
- السيرفر والويب وصفحة العرض: أي حد في أي دولة يقدر يسجّل ويكتب دفتره بأي عملة، ويشوف مستوى دولته، ويختار النظام، أو يحط نسبته الخاصة. [PR 65](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/65)
- الإمارات والسعودية وألمانيا 2026 من صفحات رسمية. [PR 67](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/67)
- على السيرفر والويب: اقتراحات من قانون الدولة وكل واحد معاه مصدره، وطلب محاسب من أول السؤال لحد كود الدعوة، وصفحات الدول والطلبات والمحاسبين في داشبورد الأدمن. المحاسبين اللي في البيانات التجريبية وهميين ومكتوب عليهم كده. [PR 71](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/71)
- التذكيرات في التقويم والويب: ملف مواعيد تنزّله، أو عنوان خاص تقويمك يتابعه وتقدر توقفه، وتنبيه في المتصفح والموقع مفتوح. الإيميل والموبايل لسه. [PR 72](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/72)
- الأندرويد والآيفون بقوا يعرفوا كل الدول والعملات، ويختاروا النظام أو النسبة الخاصة، زي الويب. [PR 68](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/68)

## الأمان

راجعنا الكود على قوايم OWASP، وكل تصليح معاه اختبار:

- طول الملف بيتشاف قبل قرايته: [60](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/60).
- ملفات PDF بتتقري لوحدها وبحدود: [61](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/61).
- الطلبات الكبيرة للرفع بس، وبعد الدخول: [62](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/62).
- خط الإنترنت الواحد بيتحسب عنوان واحد: [63](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/63).
- صورتين بس بيتقروا في نفس الوقت، والباقي بالدور: [69](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/69).
- السيرفر مابقاش معاه دخول صاحب الجداول، وكل رد معاه هيدرز الحماية، والخروج على الأندرويد وملف CSV وخطوات GitHub اتظبطوا: [73](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/73).
- الإيميلات وأرقام التليفون ولينكات الحسابات الشخصية والعناوين الواضحة بتتخبى قبل ما الصفحة تروح للموديل: [75](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/75).
- محاولات الدخول بتتعرف في السجل من غير أسماء، ومكان الصورة بيتشال، وصورة قايمة التطبيقات بتتغطى، والملف المتشارك بيتمسح مع الخروج، وسطر النجوم في الإيصال مابيوقفش السيرفر: [78](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/78).

## بعده

1. تصليح أو حذف أي قيد من الشاشة، وسؤال لو نفس الفلوس اتحسبت مرتين.
2. باقي دول العالم على دفعات.
3. التذكيرات بالإيميل وعلى الموبايل، وأسعار الصرف.
4. الاقتراحات وطلب المحاسب على الأندرويد والآيفون.

## عدد الدول لكل مستوى

| المستوى | العدد |
|---|---|
| من مصادر رسمية | 2 (بريطانيا والإمارات) |
| تقدير عام | 4 (مصر من غير التأمينات، وأمريكا من غير ضريبة الولاية، والسعودية من غير التأمينات، وألمانيا من غير التأمين الصحي) |
| عملة بس، من غير رقم | 237 |

## مستني منك

- استضافة للسيرفر وقاعدة البيانات.
- حساب لإرسال الإيميلات.
- حسابات المطورين عند آبل وجوجل.
- محاسبين حقيقيين بأرقام تراخيصهم.

مفيش محاسب راجع أي دولة لحد دلوقتي. كل الأرقام تقديرات مش استشارة ضريبية.

</div>
