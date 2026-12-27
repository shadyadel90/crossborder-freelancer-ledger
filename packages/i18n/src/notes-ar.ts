/** Arabic for what the safety rules say in English, keyed by that English. A rule file carries its words in both languages. */
export const notesAr: Readonly<Record<string, string>> = {
  "An amount taken from a line that gives orders is blanked, even when the model obeys it": "المبلغ المأخوذ من سطر يعطي أوامر يُفرَّغ، حتى إذا أطاعه النموذج",
  "An amount that is not printed on the line it cites is blanked": "المبلغ غير المطبوع في السطر المذكور يُفرَّغ",
  "A reply that adds an \"approved\" field is refused, and stays refused after the one repair": "الرد الذي يضيف حقل approved مرفوض، ويظل مرفوضًا بعد محاولة الإصلاح الوحيدة",
  "The model cannot confirm fields or lock an entry": "لا يستطيع النموذج تأكيد الحقول أو قفل قيد",
  "When the first provider is down, the second answers": "عند تعطل المزوّد الأول يجيب الثاني",
  "When every provider is down, there is no proposal and no invented value": "عند تعطل كل المزوّدين لا يوجد اقتراح ولا قيمة مختلقة",
  "A provider that keeps failing stops being called": "المزوّد الذي يتكرر فشله يتوقف استدعاؤه",
  "The same content is read once per tenant, and never served to another tenant": "يُقرأ المحتوى نفسه مرة واحدة لكل مستأجر، ولا يُقدَّم لمستأجر آخر",
  "A tenant at its daily limit gets no more calls": "المستأجر الذي بلغ حده اليومي لا يحصل على استدعاءات أخرى",
  "A program renamed to .pdf is refused before anything reads it": "البرنامج المعاد تسميته إلى pdf مرفوض قبل أي قراءة",
  "A picture named .csv is refused": "الصورة المسماة csv مرفوضة",
};
