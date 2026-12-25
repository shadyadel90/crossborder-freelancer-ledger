/// Every sentence the app shows, in both languages, side by side.
///
/// The raw value is the key the web page uses for the same thing, and the key the server sends for
/// tax parts and deadlines. Wording that both have is kept the same in both.
public enum Message: String, CaseIterable, Sendable {
    case appName = "app.name"
    case appSample = "app.sample"
    case homeSub = "home.sub"
    case navOverview = "nav.overview"
    case homeNone = "home.none"
    case homeMade = "home.made"
    case overFresh = "over.fresh"
    case docsAdd = "docs.add"
    case lineAsk = "line.ask"
    case calNext = "cal.next"
    case navDocuments = "nav.documents"
    case navLedger = "nav.ledger"
    case navCalendar = "nav.calendar"
    case countryEG = "country.EG"
    case countryGB = "country.GB"
    case countryUS = "country.US"
    case countryPick = "country.pick"
    case langPick = "lang.pick"
    case commonLoading = "common.loading"
    case commonRetry = "common.retry"
    case commonDone = "common.done"
    case commonClose = "common.close"
    case commonCopy = "common.copy"
    case commonCopied = "common.copied"
    case commonMore = "common.more"
    case commonStale = "common.stale"
    case authSignup = "auth.signup"
    case authSignin = "auth.signin"
    case authRecover = "auth.recover"
    case authInvited = "auth.invited"
    case authName = "auth.name"
    case authEmail = "auth.email"
    case authPassword = "auth.password"
    case authPasswordNew = "auth.password.new"
    case authPasswordRule = "auth.password.rule"
    case authCountryNote = "auth.country.note"
    case authNomail = "auth.nomail"
    case authInviteCode = "auth.invite.code"
    case authInviteNote = "auth.invite.note"
    case authRecoverNote = "auth.recover.note"
    case authEnded = "auth.ended"
    case authStarting = "auth.starting"
    case authLocked = "auth.locked"
    case codeTitle = "code.title"
    case codeNote = "code.note"
    case codeSaved = "code.saved"
    case docsTitle = "docs.title"
    case docsSub = "docs.sub"
    case docsLocked = "docs.locked"
    case docsToread = "docs.toread"
    case docsWaiting = "docs.waiting"
    case docsNothing = "docs.nothing"
    case docsPaper = "docs.paper"
    case docsRead = "docs.read"
    case docsReading = "docs.reading"
    case docsSettled = "docs.settled"
    case kindCsv = "kind.csv"
    case kindPdf = "kind.pdf"
    case kindPhoto = "kind.photo"
    case docsCamera = "docs.camera"
    case docsLibrary = "docs.library"
    case docsFiles = "docs.files"
    case docsByhand = "docs.byhand"
    case docsPhone = "docs.phone"
    case docsPhoneNote = "docs.phone.note"
    case docsServer = "docs.server"
    case docsEmpty = "docs.empty"
    case docsEmptyViewer = "docs.empty.viewer"
    case docsDeleted = "docs.deleted"
    case docsKeep = "docs.keep"
    case docsCount = "docs.count"
    case docsPage = "docs.page"
    case docsNext = "docs.next"
    case docsPrevious = "docs.previous"
    case docsZoom = "docs.zoom"
    case docsKeeping = "docs.keeping"
    case docsNotsaved = "docs.notsaved"
    case docsNotopened = "docs.notopened"
    case docsNocamera = "docs.nocamera"
    case queueWaiting = "queue.waiting"
    case queueSending = "queue.sending"
    case queueSend = "queue.send"
    case queueRemove = "queue.remove"
    case queueRemoveAsk = "queue.remove.ask"
    case fieldsTitle = "fields.title"
    case fieldsNone = "fields.none"
    case fieldsNote = "fields.note"
    case fieldsFlag = "fields.flag"
    case fieldDate = "field.date"
    case fieldDescription = "field.description"
    case fieldDirection = "field.direction"
    case fieldAmount = "field.amount"
    case fieldCurrency = "field.currency"
    case fieldIn = "field.in"
    case fieldOut = "field.out"
    case fieldChoose = "field.choose"
    case blankDate = "blank.date"
    case blankDirection = "blank.direction"
    case blankAmount = "blank.amount"
    case blankCurrency = "blank.currency"
    case actConfirm = "act.confirm"
    case actLock = "act.lock"
    case actEdit = "act.edit"
    case actLocked = "act.locked"
    case lineRate = "line.rate"
    case lineSame = "line.same"
    case lineHome = "line.home"
    case lineEffect = "line.effect"
    case homePreview = "home.preview"
    case homeKeeps = "home.keeps"
    case lineTitle = "line.title"
    case lineCopied = "line.copied"
    case lineConfirmed = "line.confirmed"
    case lineRateTitle = "line.rate.title"
    case lineRateValue = "line.rate.value"
    case lineRateSource = "line.rate.source"
    case lineRateReason = "line.rate.reason"
    case lineSetaside = "line.setaside"
    case lineUnsure = "line.unsure"
    case lineByhandNote = "line.byhand.note"
    case lineOwner = "line.owner"
    case traceTitle = "trace.title"
    case traceMock = "trace.mock"
    case traceRaw = "trace.raw"
    case traceAgain = "trace.again"
    case traceInjection = "trace.injection"
    case traceCache = "trace.cache"
    case traceProvider = "trace.provider"
    case traceValidation = "trace.validation"
    case traceRepair = "trace.repair"
    case traceGrounding = "trace.grounding"
    case traceQuota = "trace.quota"
    case traceCost = "trace.cost"
    case traceHuman = "trace.human"
    case traceHumanBody = "trace.human.body"
    case traceLive = "trace.live"
    case traceOk = "trace.ok"
    case traceWarn = "trace.warn"
    case traceFail = "trace.fail"
    case setSub = "set.sub"
    case setRates = "set.rates"
    case setReceipts = "set.receipts"
    case setExpenses = "set.expenses"
    case setProfit = "set.profit"
    case setYours = "set.yours"
    case setHow = "set.how"
    case setBand = "set.band"
    case setBandtop = "set.bandtop"
    case setPack = "set.pack"
    case setChecked = "set.checked"
    case setShare = "set.share"
    case bucketEgIncome = "bucket.eg.income"
    case bucketEgSocial = "bucket.eg.social"
    case bucketGbIncome = "bucket.gb.income"
    case bucketGbNi = "bucket.gb.ni"
    case bucketUsSe = "bucket.us.se"
    case bucketUsFederal = "bucket.us.federal"
    case ledgerTitle = "ledger.title"
    case ledgerSub = "ledger.sub"
    case ledgerRate = "ledger.rate"
    case ledgerSource = "ledger.source"
    case ledgerSourceIdentity = "ledger.source.identity"
    case ledgerAsof = "ledger.asof"
    case ledgerCaptured = "ledger.captured"
    case ledgerAssist = "ledger.assist"
    case ledgerAssistNone = "ledger.assist.none"
    case ledgerCorrect = "ledger.correct"
    case ledgerNewamount = "ledger.newamount"
    case ledgerSave = "ledger.save"
    case ledgerCancel = "ledger.cancel"
    case ledgerReplaced = "ledger.replaced"
    case ledgerCorrection = "ledger.correction"
    case ledgerEntry = "ledger.entry"
    case ledgerEmpty = "ledger.empty"
    case ledgerReason = "ledger.reason"
    case ledgerSample = "ledger.sample"
    case ledgerCorrectNote = "ledger.correct.note"
    case checkTitle = "check.title"
    case checkNone = "check.none"
    case checkChecked = "check.checked"
    case checkQuestion = "check.question"
    case checkBy = "check.by"
    case checkNote = "check.note"
    case checkSave = "check.save"
    case calTitle = "cal.title"
    case calDaysOne = "cal.days.one"
    case calDaysTwo = "cal.days.two"
    case calDaysFew = "cal.days.few"
    case calDaysOther = "cal.days.other"
    case calToday = "cal.today"
    case calMoved = "cal.moved"
    case calSource = "cal.source"
    case calUnconfirmed = "cal.unconfirmed"
    case calYear = "cal.year"
    case calFrom = "cal.from"
    case calNoremind = "cal.noremind"
    case calEmpty = "cal.empty"
    case deadlineEgReturn = "deadline.eg.return"
    case deadlineGbRegister = "deadline.gb.register"
    case deadlineGbReturn = "deadline.gb.return"
    case deadlineGbPoa = "deadline.gb.poa"
    case deadlineGbMtd = "deadline.gb.mtd"
    case deadlineUsEstimated = "deadline.us.estimated"
    case deadlineUs1099 = "deadline.us.1099"
    case deadlineUsReturn = "deadline.us.return"
    case overWaitOne = "over.wait.one"
    case overWaitOther = "over.wait.other"
    case overNone = "over.none"
    case overSub = "over.sub"
    case overQuestions = "over.questions"
    case overUnread = "over.unread"
    case overUnreadable = "over.unreadable"
    case overNowait = "over.nowait"
    case overBlank = "over.blank"
    case overMore = "over.more"
    case overAside = "over.aside"
    case overOf = "over.of"
    case overDetail = "over.detail"
    case overIncome = "over.income"
    case overDot = "over.dot"
    case overFigures = "over.figures"
    case overNothing = "over.nothing"
    case overDates = "over.dates"
    case overDatesAll = "over.dates.all"
    case overFx = "over.fx"
    case overFxAll = "over.fx.all"
    case overIncomeHome = "over.income.home"
    case overFxNote = "over.fx.note"
    case overFxNone = "over.fx.none"
    case accountTitle = "account.title"
    case accountRegion = "account.region"
    case accountViewer = "account.viewer"
    case accountPassword = "account.password"
    case accountPasswordCurrent = "account.password.current"
    case accountPasswordDone = "account.password.done"
    case accountCsv = "account.csv"
    case accountCsvGet = "account.csv.get"
    case accountCsvShare = "account.csv.share"
    case accountCsvNote = "account.csv.note"
    case accountInvite = "account.invite"
    case accountInviteNote = "account.invite.note"
    case accountInviteMake = "account.invite.make"
    case accountInviteUntil = "account.invite.until"
    case accountSignout = "account.signout"
    case accountSignoutWaiting = "account.signout.waiting"
    case accountClose = "account.close"
    case accountCloseNote = "account.close.note"
    case notice = "notice"
    case errBadDate = "err.BAD_DATE"
    case errBadCurrency = "err.BAD_CURRENCY"
    case errBadAmount = "err.BAD_AMOUNT"
    case errBadDirection = "err.BAD_DIRECTION"
    case errFutureDate = "err.FUTURE_DATE"
    case errRateNeeded = "err.RATE_NEEDED"
    case errBadRate = "err.BAD_RATE"
    case errRateSource = "err.RATE_SOURCE"
    case errBadRateDate = "err.BAD_RATE_DATE"
    case errRateReason = "err.RATE_REASON"
    case errOldReading = "err.OLD_READING"
    case errAlreadyDone = "err.ALREADY_DONE"
    case errFirstSaved = "err.FIRST_SAVED"
    case errAlreadyCorrected = "err.ALREADY_CORRECTED"
    case errSecondPerson = "err.SECOND_PERSON"
    case errNoteNeeded = "err.NOTE_NEEDED"
    case errTooManyInvitations = "err.TOO_MANY_INVITATIONS"
    case errSuspended = "err.SUSPENDED"
    case errEmpty = "err.EMPTY"
    case errTooLarge = "err.TOO_LARGE"
    case errUnknownType = "err.UNKNOWN_TYPE"
    case errTypeMismatch = "err.TYPE_MISMATCH"
    case errEmailTaken = "err.EMAIL_TAKEN"
    case errWrongSignIn = "err.WRONG_SIGN_IN"
    case errWrongPassword = "err.WRONG_PASSWORD"
    case errWrongCode = "err.WRONG_CODE"
    case errWrongInvitation = "err.WRONG_INVITATION"
    case errWait = "err.WAIT"
    case errWaitLong = "err.WAIT_LONG"
    case errBusy = "err.BUSY"
    case errReadOnly = "err.READ_ONLY"
    case errNotFound = "err.NOT_FOUND"
    case errBadRequest = "err.BAD_REQUEST"
    case errOffline = "err.OFFLINE"
    case errNoReply = "err.NO_REPLY"
    case errFailed = "err.FAILED"

    /// A switch and not a dictionary, so a sentence without its Arabic does not compile.
    var words: (en: String, ar: String) {
        switch self {
        case .appName: ("Keepside",
            "Keepside")
        case .appSample: ("Demo with invented people, companies and money. Do not enter your own data.",
            "عرض تجريبي بأشخاص وشركات ومبالغ غير حقيقية. يُرجى عدم إدخال بيانات شخصية.")
        case .homeSub: ("Check copied statement lines, then set aside the tax due at home.",
            "راجع الأسطر المنسوخة من الكشف، ثم جنّب الضريبة في بلدك.")
        case .navOverview: ("Home",
            "الرئيسية")
        case .homeNone: ("No income yet",
            "لا يوجد دخل بعد")
        case .homeMade: ("What it's made of",
            "مم يتكوّن")
        case .overFresh: ("Photograph a bank statement. We read it, and you check it.",
            "صوّر كشف حساب البنك. نقرؤه نحن، وتراجعه أنت.")
        case .docsAdd: ("Photograph a statement",
            "صوّر كشف حساب")
        case .lineAsk: ("Is this right?",
            "هل هذا صحيح؟")
        case .calNext: ("Next date {when}",
            "الموعد القادم {when}")
        case .navDocuments: ("Statements",
            "الكشوف")
        case .navLedger: ("Ledger",
            "الدفتر")
        case .navCalendar: ("Calendar",
            "المواعيد")
        case .countryEG: ("Egypt",
            "مصر")
        case .countryGB: ("United Kingdom",
            "المملكة المتحدة")
        case .countryUS: ("United States",
            "الولايات المتحدة")
        case .countryPick: ("Country",
            "الدولة")
        case .langPick: ("Language",
            "اللغة")
        case .commonLoading: ("Loading",
            "جارٍ التحميل")
        case .commonRetry: ("Try again",
            "إعادة المحاولة")
        case .commonDone: ("Done",
            "تم")
        case .commonClose: ("Close",
            "إغلاق")
        case .commonCopy: ("Copy",
            "نسخ")
        case .commonCopied: ("Copied. The copy is cleared after 10 minutes.",
            "نُسخ. تُمسح النسخة بعد 10 دقائق.")
        case .commonMore: ("Show more",
            "عرض المزيد")
        case .commonStale: ("This is what was loaded last.",
            "هذا آخر ما تم تحميله.")
        case .authSignup: ("Create account",
            "إنشاء حساب")
        case .authSignin: ("Sign in",
            "تسجيل الدخول")
        case .authRecover: ("Use a recovery code",
            "استخدام رمز الاسترداد")
        case .authInvited: ("I have an invitation",
            "لديّ دعوة")
        case .authName: ("Name",
            "الاسم")
        case .authEmail: ("Email",
            "البريد الإلكتروني")
        case .authPassword: ("Password",
            "كلمة المرور")
        case .authPasswordNew: ("New password",
            "كلمة المرور الجديدة")
        case .authPasswordRule: ("10 characters or more",
            "10 أحرف أو أكثر")
        case .authCountryNote: ("The country sets the home currency, the rules and the region your data is kept in. It cannot be changed here later.",
            "تحدد الدولة عملة الدفتر والقواعد ومنطقة البيانات. لا يمكن تغييرها هنا لاحقًا.")
        case .authNomail: ("No email is sent. If you forget the password, the recovery code is the only way back in.",
            "لا تُرسل أي رسائل بريد. عند نسيان كلمة المرور يكون رمز الاسترداد هو الطريقة الوحيدة للدخول.")
        case .authInviteCode: ("Invitation code",
            "رمز الدعوة")
        case .authInviteNote: ("An invitation lets you read someone else's ledger and leave a check on its entries. You cannot change anything in it.",
            "تتيح الدعوة الاطلاع على دفتر شخص آخر وترك مراجعة على قيوده، دون تغيير أي شيء فيه.")
        case .authRecoverNote: ("This ends every other session and gives you a new code.",
            "يُنهي هذا كل الجلسات الأخرى ويعطي رمزًا جديدًا.")
        case .authEnded: ("You were signed out. Files waiting on this phone are kept.",
            "انتهت الجلسة. الملفات المنتظرة على هذا الهاتف محفوظة.")
        case .authStarting: ("Opening the ledger",
            "جارٍ فتح الدفتر")
        case .authLocked: ("The sign-in kept on this phone could not be read. Unlock the phone and try again.",
            "تعذرت قراءة بيانات الدخول المحفوظة على الهاتف. يلزم فتح قفل الهاتف ثم إعادة المحاولة.")
        case .codeTitle: ("Your recovery code",
            "رمز الاسترداد")
        case .codeNote: ("It is shown once. It gets you back in if you forget the password. If you lose both, the account is lost.",
            "يظهر مرة واحدة، ويتيح الدخول عند نسيان كلمة المرور. من يفقد الاثنين معًا يفقد الحساب.")
        case .codeSaved: ("I have saved it",
            "حفظت الرمز")
        case .docsTitle: ("Statements",
            "الكشوف")
        case .docsSub: ("Read a file, check what was read, then lock it into the ledger",
            "قراءة الملف، ثم مراجعة ما قُرئ، ثم قفله في الدفتر")
        case .docsLocked: ("Locked",
            "مقفل")
        case .docsToread: ("Not read yet",
            "لم يُقرأ بعد")
        case .docsWaiting: ("Waiting for you",
            "بانتظار المراجعة")
        case .docsNothing: ("Nothing readable",
            "لا شيء مقروء")
        case .docsPaper: ("The page",
            "الصفحة")
        case .docsRead: ("Read this document",
            "قراءة المستند")
        case .docsReading: ("Reading",
            "جارٍ القراءة")
        case .docsSettled: ("A line from this page is in the ledger, so the page is not read again.",
            "في الدفتر سطر من هذه الصفحة، ولذلك لا تُقرأ مرة أخرى.")
        case .kindCsv: ("CSV export",
            "ملف CSV")
        case .kindPdf: ("PDF",
            "ملف PDF")
        case .kindPhoto: ("Photo",
            "صورة")
        case .docsCamera: ("Take a photo",
            "التقاط صورة")
        case .docsLibrary: ("Choose from photos",
            "اختيار من الصور")
        case .docsFiles: ("Choose a file",
            "اختيار ملف")
        case .docsByhand: ("Enter by hand",
            "إدخال يدوي")
        case .docsPhone: ("On this phone",
            "على هذا الهاتف")
        case .docsPhoneNote: ("These are not on the server yet. They are sent when there is a connection and this app is open.",
            "هذه الملفات ليست على الخادم بعد. تُرسل عند توفر الاتصال والتطبيق مفتوح.")
        case .docsServer: ("On the server",
            "على الخادم")
        case .docsEmpty: ("No pages yet. Take a photo of a statement or a receipt, or choose a file.",
            "لا توجد مستندات بعد. يمكن تصوير كشف حساب أو إيصال، أو اختيار ملف.")
        case .docsEmptyViewer: ("No pages yet.",
            "لا توجد مستندات بعد.")
        case .docsDeleted: ("This file passed its date and was deleted. Its entries are still in the ledger.",
            "انتهت مدة حفظ الملف وحُذف. قيوده باقية في الدفتر.")
        case .docsKeep: ("Kept until {date}",
            "يُحفظ حتى {date}")
        case .docsCount: ("{done} of {all} lines in the ledger",
            "في الدفتر {done} من {all}")
        case .docsPage: ("Page {n} of {all}",
            "صفحة {n} من {all}")
        case .docsNext: ("Next page",
            "الصفحة التالية")
        case .docsPrevious: ("Previous page",
            "الصفحة السابقة")
        case .docsZoom: ("Show the page larger",
            "تكبير الصفحة")
        case .docsKeeping: ("Saving on this phone",
            "جارٍ الحفظ على الهاتف")
        case .docsNotsaved: ("This file could not be saved on the phone. Try again.",
            "تعذر حفظ الملف على الهاتف. يمكن إعادة المحاولة.")
        case .docsNotopened: ("This file could not be opened.",
            "تعذر فتح الملف.")
        case .docsNocamera: ("The camera is not available. Allow it in Settings, or choose a photo.",
            "الكاميرا غير متاحة. يمكن السماح بها من الإعدادات، أو اختيار صورة.")
        case .queueWaiting: ("Waiting to be sent",
            "بانتظار الإرسال")
        case .queueSending: ("Sending",
            "جارٍ الإرسال")
        case .queueSend: ("Send now",
            "إرسال الآن")
        case .queueRemove: ("Delete from this phone",
            "حذف من الهاتف")
        case .queueRemoveAsk: ("This file is not on the server. Deleting it cannot be undone.",
            "هذا الملف ليس على الخادم. لا يمكن التراجع عن الحذف.")
        case .fieldsTitle: ("What was read",
            "ما قُرئ من الصفحة")
        case .fieldsNone: ("Nothing on this page could be read, so nothing is proposed. Enter it by hand or take a clearer photo.",
            "تعذرت قراءة أي معاملة في هذه الصفحة، لذلك لا يوجد اقتراح. يمكن الإدخال يدويًا أو التقاط صورة أوضح.")
        case .fieldsNote: ("Blue means copied by the reader and not checked yet. The blue goes once you confirm.",
            "الأزرق قيمة نسخها القارئ الآلي ولم تُراجَع بعد، ويزول اللون بعد التأكيد.")
        case .fieldsFlag: ("This page contains a sentence that gives orders to a machine. It was not followed. Check the amounts against the page.",
            "في هذه الصفحة جملة تعطي أوامر للآلة. لم تُنفَّذ. تلزم مراجعة المبالغ على الصفحة.")
        case .fieldDate: ("Date",
            "التاريخ")
        case .fieldDescription: ("Description",
            "البيان")
        case .fieldDirection: ("In or out",
            "وارد أم صادر")
        case .fieldAmount: ("Amount",
            "المبلغ")
        case .fieldCurrency: ("Currency",
            "العملة")
        case .fieldIn: ("Money in",
            "وارد")
        case .fieldOut: ("Money out",
            "صادر")
        case .fieldChoose: ("Choose",
            "اختيار")
        case .blankDate: ("The page does not settle this date",
            "الصفحة لا تحسم هذا التاريخ")
        case .blankDirection: ("Did this come in or go out?",
            "هل المبلغ وارد أم صادر؟")
        case .blankAmount: ("No amount the page supports",
            "لا يوجد مبلغ تؤيده الصفحة")
        case .blankCurrency: ("The page does not say which currency",
            "الصفحة لا تذكر العملة")
        case .actConfirm: ("Confirm line",
            "تأكيد السطر")
        case .actLock: ("Lock in ledger",
            "قفل في الدفتر")
        case .actEdit: ("Change",
            "تعديل")
        case .actLocked: ("Locked in ledger",
            "مقفل في الدفتر")
        case .lineRate: ("{amount} at {rate}",
            "{amount} بسعر {rate}")
        case .lineSame: ("Home currency, no conversion",
            "بالعملة المحلية، دون تحويل")
        case .lineHome: ("In your ledger",
            "في الدفتر")
        case .lineEffect: ("Set-aside changes by {amount}",
            "التغير في المُجنَّب {amount}")
        case .homePreview: ("What it would add",
            "ما سيُضاف إلى الدفتر")
        case .homeKeeps: ("The rate is stored with the entry and does not change later.",
            "يُحفظ السعر مع القيد ولا يتغير بعد ذلك.")
        case .lineTitle: ("Line {n}",
            "السطر {n}")
        case .lineCopied: ("Copied, not checked yet",
            "منسوخ ولم يُراجَع")
        case .lineConfirmed: ("Confirmed, not locked yet",
            "مؤكد ولم يُقفل")
        case .lineRateTitle: ("Exchange rate",
            "سعر الصرف")
        case .lineRateValue: ("{home} for one {currency}",
            "قيمة 1 {currency} بعملة {home}")
        case .lineRateSource: ("Where the rate comes from",
            "مصدر السعر")
        case .lineRateReason: ("Reason for a different rate",
            "سبب اختلاف السعر")
        case .lineSetaside: ("Set aside after this entry",
            "المُجنَّب بعد هذا القيد")
        case .lineUnsure: ("No answer came, so this entry may already be saved. Lock it again: it cannot be saved twice.",
            "لم يصل رد، وقد يكون القيد محفوظًا بالفعل. يمكن قفله مرة أخرى، ولن يُحفظ مرتين.")
        case .lineByhandNote: ("You typed these values. No page stands behind them.",
            "هذه القيم مُدخلة يدويًا، دون صفحة تؤيدها.")
        case .lineOwner: ("Only the owner of the ledger can confirm this line.",
            "تأكيد هذا السطر متاح لصاحب الدفتر فقط.")
        case .traceTitle: ("How it was read",
            "كيف تمت القراءة")
        case .traceMock: ("Offline mock, no model was called",
            "قارئ بديل دون اتصال، لم يُستدعَ أي نموذج")
        case .traceRaw: ("Raw text",
            "النص الخام")
        case .traceAgain: ("Read again",
            "إعادة القراءة")
        case .traceInjection: ("Orders hidden in the page",
            "أوامر مخفية في الصفحة")
        case .traceCache: ("Seen before",
            "قراءة سابقة")
        case .traceProvider: ("Reader reply",
            "رد القارئ")
        case .traceValidation: ("Shape check",
            "فحص الشكل")
        case .traceRepair: ("One repair",
            "إصلاح واحد")
        case .traceGrounding: ("Match with the page",
            "المطابقة مع الصفحة")
        case .traceQuota: ("Daily limit",
            "الحد اليومي")
        case .traceCost: ("Cost",
            "التكلفة")
        case .traceHuman: ("Your confirmation",
            "التأكيد البشري")
        case .traceHumanBody: ("The reader stops here. It has no way to confirm a field, lock an entry or work out a tax.",
            "دور القارئ ينتهي هنا. لا يملك وسيلة لتأكيد حقل أو قفل قيد أو حساب ضريبة.")
        case .traceLive: ("Read by {name}",
            "قرأه {name}")
        case .traceOk: ("Fine",
            "سليم")
        case .traceWarn: ("Look at this",
            "يحتاج انتباهًا")
        case .traceFail: ("Failed",
            "لم ينجح")
        case .setSub: ("Tax year {year}, from {n} locked entries",
            "السنة الضريبية {year}، القيود المقفلة {n}")
        case .setRates: ("Illustrative rates, not the official ones",
            "نسب توضيحية وليست النسب الرسمية")
        case .setReceipts: ("Money in",
            "الوارد")
        case .setExpenses: ("Expenses",
            "المصروفات")
        case .setProfit: ("Profit",
            "الربح")
        case .setYours: ("Yours to keep",
            "المتبقي لك")
        case .setHow: ("How each part was worked out",
            "طريقة حساب كل جزء")
        case .setBand: ("Profit from {from} to {to}",
            "الربح من {from} إلى {to}")
        case .setBandtop: ("Profit above {from}",
            "الربح فوق {from}")
        case .setPack: ("Rule pack {id}, version {version}",
            "حزمة القواعد {id}، الإصدار {version}")
        case .setChecked: ("Checked {date}",
            "رُوجع في {date}")
        case .setShare: ("{rate} of {amount}",
            "{rate} من {amount}")
        case .bucketEgIncome: ("Income tax",
            "ضريبة الدخل")
        case .bucketEgSocial: ("Social insurance",
            "التأمينات الاجتماعية")
        case .bucketGbIncome: ("Income tax",
            "ضريبة الدخل")
        case .bucketGbNi: ("National Insurance",
            "التأمين الوطني")
        case .bucketUsSe: ("Self-employment tax",
            "ضريبة العمل الحر")
        case .bucketUsFederal: ("Federal income tax",
            "ضريبة الدخل الفيدرالية")
        case .ledgerTitle: ("Ledger",
            "الدفتر")
        case .ledgerSub: ("Locked entries are never edited. A correction adds a new one.",
            "القيود المقفلة لا تُعدَّل. التصحيح يضيف قيدًا جديدًا.")
        case .ledgerRate: ("Rate",
            "السعر")
        case .ledgerSource: ("Rate source",
            "مصدر السعر")
        case .ledgerSourceIdentity: ("Home currency, no rate needed",
            "العملة المحلية، دون سعر")
        case .ledgerAsof: ("Rate applies to",
            "تاريخ السعر")
        case .ledgerCaptured: ("Stored",
            "وقت الحفظ")
        case .ledgerAssist: ("Read by",
            "قرأه")
        case .ledgerAssistNone: ("Entered by hand",
            "إدخال يدوي")
        case .ledgerCorrect: ("Correct this entry",
            "تصحيح القيد")
        case .ledgerNewamount: ("Right amount in {currency}",
            "المبلغ الصحيح بعملة {currency}")
        case .ledgerSave: ("Add correction",
            "إضافة التصحيح")
        case .ledgerCancel: ("Cancel",
            "إلغاء")
        case .ledgerReplaced: ("Replaced by a correction",
            "حل محله تصحيح")
        case .ledgerCorrection: ("Correction",
            "تصحيح")
        case .ledgerEntry: ("Entry",
            "القيد")
        case .ledgerEmpty: ("The ledger is empty. A line gets here once it is confirmed and locked.",
            "الدفتر فارغ. يدخل السطر هنا بعد تأكيده وقفله.")
        case .ledgerReason: ("Reason for the rate",
            "سبب السعر")
        case .ledgerSample: ("Sample rate",
            "سعر تجريبي")
        case .ledgerCorrectNote: ("The old entry stays on record. The correction keeps its rate.",
            "يبقى القيد القديم محفوظًا، ويحتفظ التصحيح بسعره.")
        case .checkTitle: ("Accountant's check",
            "مراجعة المحاسب")
        case .checkNone: ("Not checked yet",
            "لم يُراجَع بعد")
        case .checkChecked: ("Checked",
            "رُوجع")
        case .checkQuestion: ("Question",
            "استفسار")
        case .checkBy: ("{name}, {time}",
            "{name}، {time}")
        case .checkNote: ("Note",
            "ملاحظة")
        case .checkSave: ("Save check",
            "حفظ المراجعة")
        case .calTitle: ("Dates to keep",
            "مواعيد مهمة")
        case .calDaysOne: ("in {n} day",
            "بعد يوم")
        case .calDaysTwo: ("in {n} days",
            "بعد يومين")
        case .calDaysFew: ("in {n} days",
            "بعد {n} أيام")
        case .calDaysOther: ("in {n} days",
            "بعد {n} يومًا")
        case .calToday: ("today",
            "اليوم")
        case .calMoved: ("Moved from {date}, a weekend or a holiday",
            "منقول من {date} لأنه يوم عطلة")
        case .calSource: ("Source",
            "المصدر")
        case .calUnconfirmed: ("Not confirmed for this year",
            "غير مؤكد لهذا العام")
        case .calYear: ("Tax year {year}",
            "السنة الضريبية {year}")
        case .calFrom: ("Counted from {date}",
            "محسوبة من {date}")
        case .calNoremind: ("This app sends no reminders.",
            "لا يرسل هذا التطبيق أي تذكير.")
        case .calEmpty: ("No dates ahead",
            "لا توجد مواعيد قادمة")
        case .deadlineEgReturn: ("File the annual income tax return",
            "تقديم إقرار ضريبة الدخل السنوي")
        case .deadlineGbRegister: ("Register for Self Assessment",
            "التسجيل في التقييم الذاتي")
        case .deadlineGbReturn: ("File online and pay",
            "تقديم الإقرار إلكترونيًا والسداد")
        case .deadlineGbPoa: ("Second payment on account",
            "الدفعة الثانية تحت الحساب")
        case .deadlineGbMtd: ("Send the quarterly update",
            "إرسال التحديث ربع السنوي")
        case .deadlineUsEstimated: ("Pay estimated tax",
            "سداد الضريبة التقديرية")
        case .deadlineUs1099: ("Clients send Form 1099-NEC",
            "إرسال العملاء نموذج 1099-NEC")
        case .deadlineUsReturn: ("File Form 1040 with Schedule C",
            "تقديم نموذج 1040 مع Schedule C")
        case .overWaitOne: ("{n} line waits for you",
            "أسطر بانتظار المراجعة: {n}")
        case .overWaitOther: ("{n} lines wait for you",
            "أسطر بانتظار المراجعة: {n}")
        case .overNone: ("Nothing waits for you",
            "لا شيء بانتظار المراجعة")
        case .overSub: ("Tax year {year}. The figures count locked entries only.",
            "السنة الضريبية {year}. الأرقام من القيود المقفلة فقط.")
        case .overQuestions: ("Questions from your accountant: {n}",
            "أسئلة من المحاسب: {n}")
        case .overUnread: ("Statements not read yet: {n}",
            "كشوف لم تُقرأ بعد: {n}")
        case .overUnreadable: ("Statements that could not be read: {n}",
            "كشوف تعذرت قراءتها: {n}")
        case .overNowait: ("Every line read so far is in the ledger.",
            "كل سطر قُرئ حتى الآن موجود في الدفتر.")
        case .overBlank: ("No amount read",
            "لم يُقرأ مبلغ")
        case .overMore: ("More lines: {n}",
            "أسطر أخرى: {n}")
        case .overAside: ("Set aside for tax",
            "المُجنَّب للضريبة")
        case .overOf: ("out of {amount} received",
            "من إجمالي وارد {amount}")
        case .overDetail: ("How it was worked out",
            "طريقة الحساب")
        case .overIncome: ("Income by currency",
            "الدخل حسب العملة")
        case .overDot: ("A line read for this month waits for you",
            "سطر من هذا الشهر بانتظار المراجعة")
        case .overFigures: ("Show the figures",
            "عرض الأرقام")
        case .overNothing: ("No locked entry yet",
            "لا يوجد قيد مقفل بعد")
        case .overDates: ("Next dates",
            "المواعيد القادمة")
        case .overDatesAll: ("All dates",
            "كل المواعيد")
        case .overFx: ("Latest conversions",
            "آخر التحويلات")
        case .overFxAll: ("Open the ledger",
            "فتح الدفتر")
        case .overIncomeHome: ("In {currency}, from locked entries only",
            "بعملة {currency}، من القيود المقفلة فقط")
        case .overFxNote: ("Each rate is stored with its entry",
            "كل سعر محفوظ مع قيده")
        case .overFxNone: ("No entry in another currency yet",
            "لا يوجد قيد بعملة أخرى بعد")
        case .accountTitle: ("Account",
            "الحساب")
        case .accountRegion: ("Data region",
            "منطقة البيانات")
        case .accountViewer: ("You can read this ledger and check its entries. You cannot change it.",
            "يمكن الاطلاع على هذا الدفتر ومراجعة قيوده، دون تغييره.")
        case .accountPassword: ("Change password",
            "تغيير كلمة المرور")
        case .accountPasswordCurrent: ("Current password",
            "كلمة المرور الحالية")
        case .accountPasswordDone: ("The password is changed. Every other session was ended.",
            "تغيّرت كلمة المرور وانتهت كل الجلسات الأخرى.")
        case .accountCsv: ("The ledger as a CSV file",
            "الدفتر بملف CSV")
        case .accountCsvGet: ("Get the file",
            "تجهيز الملف")
        case .accountCsvShare: ("Share the file",
            "مشاركة الملف")
        case .accountCsvNote: ("Anyone who gets the file can read it. It is not encrypted.",
            "يمكن لأي شخص يصله الملف قراءته، فهو غير مشفّر.")
        case .accountInvite: ("Invite an accountant",
            "دعوة محاسب")
        case .accountInviteNote: ("The code works once. The accountant can read everything here and check entries, and cannot change anything.",
            "يعمل الرمز مرة واحدة. يمكن للمحاسب الاطلاع على كل شيء هنا ومراجعة القيود، دون تغيير أي شيء.")
        case .accountInviteMake: ("Make a code",
            "إنشاء رمز")
        case .accountInviteUntil: ("Works until {time}",
            "صالح حتى {time}")
        case .accountSignout: ("Sign out",
            "تسجيل الخروج")
        case .accountSignoutWaiting: ("Files not sent yet: {n}. They stay on this phone and are sent after you sign in here again.",
            "ملفات لم تُرسل بعد: {n}. تبقى على هذا الهاتف وتُرسل بعد تسجيل الدخول هنا مرة أخرى.")
        case .accountClose: ("Close account",
            "إغلاق الحساب")
        case .accountCloseNote: ("This clears your name, email and password and cannot be undone. The ledger stays on the server and nobody can open it, your accountant included. Files still waiting on this phone are deleted.",
            "يمسح هذا الاسم والبريد وكلمة المرور، ولا يمكن التراجع عنه. يبقى الدفتر على الخادم ولا يستطيع أحد فتحه، ولا محاسبك. تُحذف الملفات التي ما زالت على هذا الهاتف.")
        case .notice: ("Estimates only. NOT licensed tax, legal, or accounting advice. Verify every rule pack with a licensed accountant in your jurisdiction.",
            "تقديرات فقط. ليست استشارة ضريبية أو قانونية أو محاسبية مرخّصة. تلزم مراجعة كل حزمة قواعد مع محاسب مرخّص في بلدك.")
        case .errBadDate: ("Enter a real date as year-month-day, for example 2026-11-03",
            "يلزم تاريخ صحيح بصيغة سنة-شهر-يوم، مثل 2026-11-03")
        case .errBadCurrency: ("Choose a currency",
            "يلزم اختيار العملة")
        case .errBadAmount: ("Enter digits with a dot for decimals, above zero, and no more decimals than the currency has",
            "يلزم رقم أكبر من صفر بنقطة للكسور، دون كسور أكثر مما تسمح به العملة")
        case .errBadDirection: ("Choose money in or money out",
            "يلزم اختيار وارد أو صادر")
        case .errFutureDate: ("This date is in the future",
            "هذا التاريخ في المستقبل")
        case .errRateNeeded: ("This currency needs an exchange rate",
            "تحتاج هذه العملة إلى سعر صرف")
        case .errBadRate: ("Enter the rate in digits with a dot for decimals, above zero",
            "يلزم السعر بالأرقام وبنقطة للكسور، أكبر من صفر")
        case .errRateSource: ("Say where the rate comes from",
            "يلزم ذكر مصدر السعر")
        case .errBadRateDate: ("Choose the day the rate applied, no later than today",
            "يلزم اختيار يوم السعر، على ألا يكون بعد اليوم")
        case .errRateReason: ("Another entry for this currency and day uses a different rate. Say why this one differs.",
            "يوجد قيد بالعملة نفسها واليوم نفسه بسعر مختلف. يلزم ذكر سبب الاختلاف.")
        case .errOldReading: ("This page was read again since. Go back and open it again.",
            "قُرئت هذه الصفحة مرة أخرى بعد ذلك. يلزم الرجوع وفتحها من جديد.")
        case .errAlreadyDone: ("This is already in the ledger",
            "هذا موجود في الدفتر من قبل")
        case .errFirstSaved: ("The entry was saved as you first sent it. Correct it in the ledger if it is wrong.",
            "حُفظ القيد كما أُرسل أول مرة. يمكن تصحيحه في الدفتر إن كان فيه خطأ.")
        case .errSecondPerson: ("Someone who did not lock the entry has to check it",
            "يراجع القيد شخص غير الذي قفله")
        case .errNoteNeeded: ("Say what the question is",
            "يلزم كتابة السؤال")
        case .errTooManyInvitations: ("Ten invitations are open already. Wait until one is used or a week has passed.",
            "توجد عشر دعوات مفتوحة. يلزم الانتظار حتى تُستخدم إحداها أو يمر أسبوع.")
        case .errSuspended: ("This account is on hold. Contact support.",
            "هذا الحساب موقوف. يُرجى التواصل مع الدعم.")
        case .errAlreadyCorrected: ("This entry was already corrected. Correct the newest version of it.",
            "صُحِّح هذا القيد من قبل. يُصحَّح أحدث قيد فقط.")
        case .errEmpty: ("This file is empty",
            "الملف فارغ")
        case .errTooLarge: ("This file is larger than 10 MB",
            "حجم الملف أكبر من 10 ميجابايت")
        case .errUnknownType: ("This kind of file is not accepted. Send a PDF, PNG, JPEG or CSV.",
            "هذا النوع غير مقبول. المقبول ملفات PDF وPNG وJPEG وCSV.")
        case .errTypeMismatch: ("The name of this file does not match what is in it",
            "اسم الملف لا يطابق محتواه")
        case .errEmailTaken: ("There is already an account with this email",
            "يوجد حساب بهذا البريد من قبل")
        case .errWrongSignIn: ("Email or password is wrong",
            "البريد الإلكتروني أو كلمة المرور غير صحيحة")
        case .errWrongPassword: ("The password is wrong",
            "كلمة المرور غير صحيحة")
        case .errWrongCode: ("Email or recovery code is wrong",
            "البريد الإلكتروني أو رمز الاسترداد غير صحيح")
        case .errWrongInvitation: ("This invitation does not work. It may be mistyped, used already or too old.",
            "هذه الدعوة لا تعمل. قد يكون الرمز مكتوبًا خطأ أو استُخدم من قبل أو انتهت مدته.")
        case .errWait: ("Too many tries. Wait {n} seconds.",
            "محاولات كثيرة. يلزم الانتظار {n} ثانية.")
        case .errWaitLong: ("Too many tries. Wait about {n} minutes.",
            "محاولات كثيرة. يلزم الانتظار نحو {n} دقيقة.")
        case .errBusy: ("The server is busy. Try again shortly.",
            "الخادم مشغول. يمكن إعادة المحاولة بعد قليل.")
        case .errReadOnly: ("This account can look but not change anything",
            "هذا الحساب للاطلاع فقط")
        case .errNotFound: ("This was not found",
            "غير موجود")
        case .errBadRequest: ("The server did not accept this. Check what was entered.",
            "لم يقبل الخادم هذا. تلزم مراجعة ما أُدخل.")
        case .errOffline: ("No connection",
            "لا يوجد اتصال")
        case .errNoReply: ("No answer came from the server",
            "لم يصل رد من الخادم")
        case .errFailed: ("Something went wrong",
            "حدث خطأ")
        }
    }
}
