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
    case backCode = "back.code"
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
    case actRight = "act.right"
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
    case ledgerSave = "ledger.save"
    case ledgerCancel = "ledger.cancel"
    case ledgerReplaced = "ledger.replaced"
    case ledgerCorrection = "ledger.correction"
    case ledgerEntry = "ledger.entry"
    case ledgerEmpty = "ledger.empty"
    case ledgerReason = "ledger.reason"
    case ledgerSample = "ledger.sample"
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
    case upCountry = "up.country"
    case upPlace = "up.place"
    case levelOfficial = "level.official"
    case levelEstimate = "level.estimate"
    case pickOfficial = "pick.official"
    case pickEstimate = "pick.estimate"
    case pickBasic = "pick.basic"
    case taxUnchecked = "tax.unchecked"
    case taxBorrowed = "tax.borrowed"
    case taxReceived = "tax.received"
    case taxNone = "tax.none"
    case taxNoneGo = "tax.none.go"
    case taxClosed = "tax.closed"
    case taxClosedGo = "tax.closed.go"
    case taxWhich = "tax.which"
    case taxWhichGo = "tax.which.go"
    case taxGrouping = "tax.grouping"
    case taxChoose = "tax.choose"
    case taxUse = "tax.use"
    case taxInuse = "tax.inuse"
    case taxOwn = "tax.own"
    case taxOwnHint = "tax.own.hint"
    case taxOwnGo = "tax.own.go"
    case taxOwnOff = "tax.own.off"
    case taxOwnOn = "tax.own.on"
    case taxMissing = "tax.missing"
    case taxOpen = "tax.open"
    case taxWas = "tax.was"
    case taxWasGone = "tax.was.gone"
    case setSources = "set.sources"
    case calNone = "cal.none"
    case errBadPercent = "err.BAD_PERCENT"
    case errUnknownScheme = "err.UNKNOWN_SCHEME"
    case upFind = "up.find"
    case upNofind = "up.nofind"
    case navHelp = "nav.help"
    case admCountry = "adm.country"
    case ledgerNamed = "ledger.named"
    case tipHome = "tip.home"
    case tipTitle = "tip.title"
    case tipGeneral = "tip.general"
    case tipSource = "tip.source"
    case tipAway = "tip.away"
    case tipGone = "tip.gone"
    case tipAsk = "tip.ask"
    case tipAskWhy = "tip.ask.why"
    case tipSee = "tip.see"
    case tipSigned = "tip.signed"
    case helpGoes = "help.goes"
    case helpNobody = "help.nobody"
    case helpQuestion = "help.question"
    case helpSend = "help.send"
    case helpNone = "help.none"
    case helpAsked = "help.asked"
    case helpYear = "help.year"
    case helpState = "help.state"
    case helpStateOpen = "help.state.open"
    case helpStateOffered = "help.state.offered"
    case helpStateAccepted = "help.state.accepted"
    case helpWho = "help.who"
    case helpSample = "help.sample"
    case helpName = "help.name"
    case helpLicence = "help.licence"
    case helpIssuer = "help.issuer"
    case helpLanguages = "help.languages"
    case helpChecked = "help.checked"
    case helpMeans = "help.means"
    case helpAccept = "help.accept"
    case helpDecline = "help.decline"
    case helpClose = "help.close"
    case helpCode = "help.code"
    case helpLost = "help.lost"
    case errOneRequest = "err.ONE_REQUEST"
    case errTooManyRequests = "err.TOO_MANY_REQUESTS"
    case errHelpStep = "err.HELP_STEP"
    case remTitle = "rem.title"
    case remDays = "rem.days"
    case remOff = "rem.off"
    case remDOne = "rem.d.one"
    case remDFew = "rem.d.few"
    case remDOther = "rem.d.other"
    case helpShare = "help.share"
    case remPhone = "rem.phone"
    case remPhoneWhy = "rem.phone.why"
    case remPhoneNo = "rem.phone.no"
    case ledgerRemoved = "ledger.removed"
    case removeOpen = "remove.open"
    case removeWhat = "remove.what"
    case removeWhy = "remove.why"
    case removeGo = "remove.go"
    case offerTitle = "offer.title"
    case offerFrom = "offer.from"
    case offerEcb = "offer.ecb"
    case offerTreasury = "offer.treasury"
    case offerQuarterly = "offer.quarterly"
    case offerThrough = "offer.through"
    case offerUse = "offer.use"
    case sameTitle = "same.title"
    case sameWhy = "same.why"
    case sameWhyFix = "same.why.fix"
    case sameNew = "same.new"
    case sameOld = "same.old"
    case sameWhere = "same.where"
    case sameHand = "same.hand"
    case sameYes = "same.yes"
    case sameYesFix = "same.yes.fix"
    case sameNo = "same.no"
    case sameReason = "same.reason"
    case lineRepeat = "line.repeat"
    case errSamePayment = "err.SAME_PAYMENT"
    case errNothingChanged = "err.NOTHING_CHANGED"
    case errAlreadyVoided = "err.ALREADY_VOIDED"
    case errReasonNeeded = "err.REASON_NEEDED"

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
        case .navCalendar: ("Dates",
            "المواعيد")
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
        case .authSignup: ("Open an account",
            "افتح حسابًا")
        case .authSignin: ("Sign in",
            "تسجيل الدخول")
        case .authRecover: ("Get back in",
            "استرداد الحساب")
        case .authInvited: ("I have an invitation",
            "لدي دعوة")
        case .authName: ("Your name",
            "اسمك")
        case .authEmail: ("Email",
            "البريد الإلكتروني")
        case .authPassword: ("Password",
            "كلمة المرور")
        case .authPasswordNew: ("New password",
            "كلمة المرور الجديدة")
        case .authPasswordRule: ("At least 10 characters",
            "10 أحرف على الأقل")
        case .authCountryNote: ("This sets your home currency, the rules and dates we have, and the region that holds your data. It cannot be changed later.",
            "يحدد هذا عملتك والقواعد والمواعيد المتاحة لدينا والمنطقة التي تُحفظ فيها بياناتك، ولا يمكن تغييره لاحقًا.")
        case .authNomail: ("No email is sent. If you forget the password, the recovery code is the only way back in.",
            "لا تُرسل أي رسائل بريد. عند نسيان كلمة المرور يكون رمز الاسترداد هو الطريقة الوحيدة للدخول.")
        case .authInviteCode: ("Invitation code",
            "رمز الدعوة")
        case .authInviteNote: ("It lets you read one freelancer's ledger and leave checks on its entries.",
            "تتيح لك قراءة دفتر مستقل واحد وترك ملاحظات مراجعة على قيوده.")
        case .authRecoverNote: ("This ends every other session and gives you a new code.",
            "يُنهي هذا كل الجلسات الأخرى ويعطي رمزًا جديدًا.")
        case .authEnded: ("You were signed out. Files waiting on this phone are kept.",
            "انتهت الجلسة. الملفات المنتظرة على هذا الهاتف محفوظة.")
        case .authStarting: ("Opening the ledger",
            "جارٍ فتح الدفتر")
        case .authLocked: ("The sign-in kept on this phone could not be read. Unlock the phone and try again.",
            "تعذرت قراءة بيانات الدخول المحفوظة على الهاتف. يلزم فتح قفل الهاتف ثم إعادة المحاولة.")
        case .backCode: ("Recovery code",
            "رمز الاسترداد")
        case .codeTitle: ("Save this recovery code",
            "احفظ رمز الاسترداد")
        case .codeNote: ("It is the only way back in if you forget your password, because this app sends no email. You will not see it again.",
            "هو الطريق الوحيد للعودة إذا نسيت كلمة المرور، لأن التطبيق لا يرسل بريدًا. لن يظهر مرة أخرى.")
        case .codeSaved: ("I have saved it",
            "حفظته")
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
        case .docsEmpty: ("No pages yet",
            "لا مستندات بعد")
        case .docsEmptyViewer: ("No pages yet.",
            "لا توجد مستندات بعد.")
        case .docsDeleted: ("The file passed its date and was deleted. Its entries are still in the ledger.",
            "انتهت مدة حفظ الملف فحُذف. قيوده ما زالت في الدفتر.")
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
        case .actRight: ("That's right",
            "صحيح")
        case .actConfirm: ("Confirm line",
            "تأكيد السطر")
        case .actLock: ("Put in the ledger",
            "إضافة إلى الدفتر")
        case .actEdit: ("Edit",
            "تعديل")
        case .actLocked: ("In the ledger",
            "في الدفتر")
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
        case .lineRateValue: ("How many {quote} for 1 {base}",
            "كم {quote} مقابل 1 {base}")
        case .lineRateSource: ("Where the rate comes from",
            "مصدر السعر")
        case .lineRateReason: ("Why this rate is different",
            "سبب اختلاف هذا السعر")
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
        case .setRates: ("No accountant has checked these rules",
            "لم يراجع أي محاسب هذه القواعد")
        case .setReceipts: ("Money in",
            "الوارد")
        case .setExpenses: ("Expenses",
            "المصروفات")
        case .setProfit: ("Profit",
            "الربح")
        case .setYours: ("Left for you",
            "المتبقي لك")
        case .setHow: ("How each part was worked out",
            "طريقة حساب كل جزء")
        case .setBand: ("From {from} to {to}",
            "من {from} إلى {to}")
        case .setBandtop: ("Above {from}",
            "فوق {from}")
        case .setPack: ("Rule pack {id}, version {version}",
            "حزمة القواعد {id}، الإصدار {version}")
        case .setChecked: ("Read {date}",
            "قُرئ في {date}")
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
        case .ledgerEmpty: ("The ledger is empty. Lock a line from a page, or add an entry by hand.",
            "الدفتر فارغ. اقفل سطرًا من مستند، أو أضف قيدًا بنفسك.")
        case .ledgerReason: ("Why the rate differs",
            "سبب اختلاف السعر")
        case .ledgerSample: ("Sample rate",
            "سعر تجريبي")
        case .checkTitle: ("Accountant's check",
            "مراجعة المحاسب")
        case .checkNone: ("Not checked yet",
            "لم يُراجَع بعد")
        case .checkChecked: ("Checked",
            "تمت المراجعة")
        case .checkQuestion: ("Question",
            "سؤال")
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
        case .calNoremind: ("Email reminders do not exist yet.",
            "لا توجد تذكيرات بالبريد الإلكتروني بعد.")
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
            "أسئلة من محاسبك: {n}")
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
        case .overOf: ("of {amount} received in {year}",
            "من {amount} وارد في {year}")
        case .overDetail: ("The rates",
            "النسب")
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
            "غيّر كلمة المرور")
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
            "ادعُ محاسبًا")
        case .accountInviteNote: ("An accountant can read everything here and leave checks. They cannot change anything.",
            "يستطيع المحاسب قراءة كل شيء هنا وترك ملاحظات المراجعة، ولا يستطيع تغيير شيء.")
        case .accountInviteMake: ("Make a code",
            "إنشاء رمز")
        case .accountInviteUntil: ("Works until {time}",
            "صالح حتى {time}")
        case .accountSignout: ("Sign out",
            "تسجيل الخروج")
        case .accountSignoutWaiting: ("Files not sent yet: {n}. They stay on this phone and are sent after you sign in here again.",
            "ملفات لم تُرسل بعد: {n}. تبقى على هذا الهاتف وتُرسل بعد تسجيل الدخول هنا مرة أخرى.")
        case .accountClose: ("Close your account",
            "أغلق حسابك")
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
        case .errFutureDate: ("This date has not come yet",
            "هذا التاريخ لم يأتِ بعد")
        case .errRateNeeded: ("This currency needs a rate",
            "هذه العملة تحتاج إلى سعر صرف")
        case .errBadRate: ("Enter the rate in digits, above zero, for example 50.125",
            "اكتب السعر بالأرقام، أكبر من صفر، مثل 50.125")
        case .errRateSource: ("Say where the rate comes from",
            "اذكر مصدر السعر")
        case .errBadRateDate: ("Choose the day the rate applied, no later than today",
            "يلزم اختيار يوم السعر، على ألا يكون بعد اليوم")
        case .errRateReason: ("Give a short reason",
            "اكتب سببًا قصيرًا")
        case .errOldReading: ("This page was read again on another device. Open it again.",
            "قُرئ هذا المستند مرة أخرى على جهاز آخر. افتحه من جديد.")
        case .errAlreadyDone: ("This line is already in the ledger",
            "هذا السطر موجود في الدفتر بالفعل")
        case .errFirstSaved: ("The entry was saved as you first sent it. Correct it in the ledger if it is wrong.",
            "حُفظ القيد كما أرسلته أول مرة. صحّحه في الدفتر إن كان فيه خطأ.")
        case .errSecondPerson: ("Someone who did not lock the entry has to check it",
            "يراجع القيد شخص غير الذي قفله")
        case .errNoteNeeded: ("Say what the question is",
            "اكتب السؤال")
        case .errTooManyInvitations: ("Ten invitations are open already. Wait until one is used or a week has passed.",
            "توجد عشر دعوات مفتوحة. انتظر حتى تُستخدم إحداها أو يمر أسبوع.")
        case .errSuspended: ("This account is on hold. Contact support.",
            "هذا الحساب موقوف. تواصل مع الدعم.")
        case .errAlreadyCorrected: ("This entry was corrected already. Correct the newest one.",
            "صُحح هذا القيد من قبل. صحّح أحدث نسخة.")
        case .errEmpty: ("This file is empty",
            "الملف فارغ")
        case .errTooLarge: ("This file is over 10 MB",
            "حجم الملف أكبر من 10 ميجابايت")
        case .errUnknownType: ("This kind of file is not accepted. Send a PDF, PNG, JPEG or CSV.",
            "هذا النوع غير مقبول. المقبول ملفات PDF وPNG وJPEG وCSV.")
        case .errTypeMismatch: ("The name and the content of this file do not match",
            "اسم الملف لا يطابق محتواه")
        case .errEmailTaken: ("There is already an account with this email. Sign in instead.",
            "يوجد حساب بهذا البريد. سجّل الدخول به.")
        case .errWrongSignIn: ("The email or the password is wrong",
            "البريد أو كلمة المرور غير صحيحة")
        case .errWrongPassword: ("The password is wrong",
            "كلمة المرور غير صحيحة")
        case .errWrongCode: ("The email or the recovery code is wrong",
            "البريد أو رمز الاسترداد غير صحيح")
        case .errWrongInvitation: ("This invitation does not work. It may be mistyped, used already or too old.",
            "هذه الدعوة لا تعمل. ربما كُتبت خطأً أو استُخدمت أو انتهت مدتها.")
        case .errWait: ("Too many tries. Wait {n} seconds, then try again.",
            "محاولات كثيرة. انتظر {n} ثانية ثم حاول مرة أخرى.")
        case .errWaitLong: ("Too many tries. Wait about {n} minutes.",
            "محاولات كثيرة. يلزم الانتظار نحو {n} دقيقة.")
        case .errBusy: ("Many people are using this right now. Try again in a moment.",
            "عدد كبير يستخدم الخدمة الآن. حاول بعد قليل.")
        case .errReadOnly: ("This account can look but not change anything",
            "هذا الحساب للاطلاع فقط")
        case .errNotFound: ("This is not here any more",
            "لم يعد هذا موجودًا")
        case .errBadRequest: ("Something here is not in the right form. Check every field.",
            "شيء هنا ليس بالشكل الصحيح. راجع كل خانة.")
        case .errOffline: ("No connection",
            "لا يوجد اتصال")
        case .errNoReply: ("No answer came from the server",
            "لم يصل رد من الخادم")
        case .errFailed: ("Something went wrong",
            "حدث خطأ")
        case .upCountry: ("Where you pay tax",
            "أين تدفع ضرائبك")
        case .upPlace: ("Country or territory",
            "الدولة أو الإقليم")
        case .levelOfficial: ("From official sources, read on {date}",
            "من مصادر رسمية، قُرئت في {date}")
        case .levelEstimate: ("General estimate",
            "تقدير عام")
        case .pickOfficial: ("from official sources",
            "من مصادر رسمية")
        case .pickEstimate: ("general estimate",
            "تقدير عام")
        case .pickBasic: ("no tax figure yet",
            "لا يوجد رقم ضريبي بعد")
        case .taxUnchecked: ("No accountant has checked these rules.",
            "لم يراجع أي محاسب هذه القواعد.")
        case .taxBorrowed: ("Worked out with the rules of {year}, because those of {asked} have not been read.",
            "محسوب بقواعد {year}، لأن قواعد {asked} لم تُقرأ بعد.")
        case .taxReceived: ("Received in {year}",
            "ما استلمته في {year}")
        case .taxNone: ("There is no tax figure for this country yet.",
            "لا يوجد رقم ضريبي لهذه الدولة بعد.")
        case .taxNoneGo: ("Give your own percentage",
            "حدّد نسبتك")
        case .taxClosed: ("The way of counting you chose is closed at this income, so there is no figure.",
            "طريقة الحساب التي اخترتها غير متاحة عند هذا الدخل، لذلك لا يوجد رقم.")
        case .taxClosedGo: ("Choose another way",
            "اختر طريقة أخرى")
        case .taxWhich: ("This country counts in more than one way, and which one is yours depends on your situation.",
            "في هذه الدولة أكثر من طريقة للحساب، والطريقة المناسبة تتوقف على وضعك.")
        case .taxWhichGo: ("Choose yours",
            "اختر طريقتك")
        case .taxGrouping: ("The ledger is grouped by calendar year. That is our grouping and not the law of this country.",
            "القيود مجمّعة حسب السنة الميلادية. هذا ترتيبنا نحن وليس قانون هذه الدولة.")
        case .taxChoose: ("How it is counted",
            "طريقة الحساب")
        case .taxUse: ("Use this way",
            "استخدم هذه الطريقة")
        case .taxInuse: ("In use",
            "مستخدمة الآن")
        case .taxOwn: ("Your own percentage of profit",
            "نسبتك من الربح")
        case .taxOwnHint: ("From your accountant, for example. We never suggest one.",
            "من محاسبك مثلًا. نحن لا نقترح نسبة أبدًا.")
        case .taxOwnGo: ("Use this percentage",
            "استخدم هذه النسبة")
        case .taxOwnOff: ("Take my percentage off",
            "ألغِ نسبتي")
        case .taxOwnOn: ("Your own percentage, {percent}",
            "نسبتك أنت، {percent}")
        case .taxMissing: ("Not in this figure",
            "ما لا يشمله هذا الرقم")
        case .taxOpen: ("Open questions",
            "أسئلة لم تُحسم")
        case .taxWas: ("The rules changed since your last entry. The figure was {amount} before.",
            "تغيّرت القواعد منذ آخر قيد لك. كان الرقم {amount} قبل ذلك.")
        case .taxWasGone: ("The rules changed since your last entry.",
            "تغيّرت القواعد منذ آخر قيد لك.")
        case .setSources: ("Where these rules come from",
            "مصدر هذه القواعد")
        case .calNone: ("No dates are known for this country yet, and we do not guess them. Ask its tax authority or an accountant.",
            "لا نعرف مواعيد هذه الدولة بعد، ولا نخمّنها. اسأل مصلحة الضرائب فيها أو محاسبًا.")
        case .errBadPercent: ("Enter a percentage from 0 to 100, with at most two decimals",
            "اكتب نسبة من 0 إلى 100، برقمين عشريين على الأكثر")
        case .errUnknownScheme: ("This way of counting is not in the rules of this year",
            "طريقة الحساب هذه غير موجودة في قواعد هذه السنة")
        case .upFind: ("Find a country",
            "ابحث عن دولة")
        case .upNofind: ("No country has this name",
            "لا توجد دولة بهذا الاسم")
        case .navHelp: ("Ask an accountant",
            "اسأل محاسبًا")
        case .admCountry: ("Country",
            "البلد")
        case .ledgerNamed: ("{name}, {date}",
            "{name}، {date}")
        case .tipHome: ("Things to know about tax: {n}",
            "أمور تفيدك عن الضرائب: {n}")
        case .tipTitle: ("Worth knowing",
            "أمور تفيدك")
        case .tipGeneral: ("General information, not advice.",
            "معلومات عامة وليست استشارة.")
        case .tipSource: ("Source: {source}",
            "المصدر: {source}")
        case .tipAway: ("Put away for this year",
            "أخفِه هذه السنة")
        case .tipGone: ("Put away",
            "تم الإخفاء")
        case .tipAsk: ("Ask an accountant",
            "اسأل محاسبًا")
        case .tipAskWhy: ("The team looks for an accountant in your country and passes on your question.",
            "يبحث الفريق عن محاسب في دولتك وينقل إليه سؤالك.")
        case .tipSee: ("See what was asked",
            "اعرض السؤال")
        case .tipSigned: ("Checked by {name}, licence {licence}, on {date}, for version {version}",
            "راجعها {name}، ترخيص {licence}، في {date}، للنسخة {version}")
        case .helpGoes: ("Your question goes to the Keepside team, who look for an accountant in {country}. No figure goes with it. Do not write account numbers.",
            "يذهب سؤالك إلى فريق Keepside، ويبحث الفريق عن محاسب في {country}. لا يُرسل معه أي رقم من دفترك. لا تكتب أرقام حسابات.")
        case .helpNobody: ("Nobody is listed for {country} yet. A question waits until the team finds someone.",
            "لا يوجد محاسب في القائمة لدولة {country} بعد. ينتظر السؤال حتى يجد الفريق شخصًا.")
        case .helpQuestion: ("Your question",
            "سؤالك")
        case .helpSend: ("Send to the team",
            "أرسل إلى الفريق")
        case .helpNone: ("Nothing was asked.",
            "لا يوجد سؤال.")
        case .helpAsked: ("Asked on",
            "تاريخ السؤال")
        case .helpYear: ("Tax year",
            "السنة الضريبية")
        case .helpState: ("State",
            "الحالة")
        case .helpStateOpen: ("Waiting for the team",
            "ينتظر الفريق")
        case .helpStateOffered: ("Someone was found",
            "وجد الفريق محاسبًا")
        case .helpStateAccepted: ("You let them in",
            "سمحت له بالاطلاع")
        case .helpWho: ("The team suggests this accountant",
            "يقترح الفريق هذا المحاسب")
        case .helpSample: ("Sample accountant. This is not a real person.",
            "محاسب تجريبي. هذا ليس شخصًا حقيقيًا.")
        case .helpName: ("Name",
            "الاسم")
        case .helpLicence: ("Licence",
            "الترخيص")
        case .helpIssuer: ("Issued by",
            "جهة الإصدار")
        case .helpLanguages: ("Languages",
            "اللغات")
        case .helpChecked: ("Checked by the team",
            "راجعه الفريق")
        case .helpMeans: ("If you let them in, they can read your whole ledger and leave checks. They cannot change anything, and you can end it at any time in your account.",
            "إذا سمحت له، يستطيع قراءة دفترك كله وترك ملاحظات المراجعة. لا يستطيع تغيير شيء، ويمكنك إنهاء ذلك في أي وقت من حسابك.")
        case .helpAccept: ("Let them in",
            "اسمح له بالاطلاع")
        case .helpDecline: ("Not this one",
            "ليس هذا المحاسب")
        case .helpClose: ("Close the request",
            "أغلق الطلب")
        case .helpCode: ("Give this code to {name}, or to the Keepside team to pass on. It works once, until {date}. Nothing is sent from here.",
            "أعطِ هذا الرمز إلى {name}، أو إلى فريق Keepside لينقله. يعمل مرة واحدة حتى {date}. لا يُرسل شيء من هنا.")
        case .helpLost: ("The code was shown once. If it was lost, make another one in your account.",
            "ظهر الرمز مرة واحدة. إذا ضاع، أنشئ رمزًا آخر من حسابك.")
        case .errOneRequest: ("One question at a time. Close the open one first.",
            "سؤال واحد في كل مرة. أغلق السؤال المفتوح أولًا.")
        case .errTooManyRequests: ("You asked five times today. Try again tomorrow.",
            "سألت خمس مرات اليوم. حاول غدًا.")
        case .errHelpStep: ("This request has moved on. Load it again.",
            "تغيّرت حالة هذا الطلب. حمّله من جديد.")
        case .remTitle: ("Reminders",
            "التذكيرات")
        case .remDays: ("How many days ahead",
            "قبل الموعد بكم يوم")
        case .remOff: ("No reminder",
            "بدون تذكير")
        case .remDOne: ("{n} day",
            "{n} يوم")
        case .remDFew: ("{n} days",
            "{n} أيام")
        case .remDOther: ("{n} days",
            "{n} يومًا")
        case .helpShare: ("Share the code",
            "شارك الرمز")
        case .remPhone: ("Notices on this phone",
            "تنبيهات على هذا الهاتف")
        case .remPhoneWhy: ("Around 9 in the morning, once for each date, with the name of the duty and its date and never an amount. This phone gives them by itself, also when the app is closed.",
            "نحو التاسعة صباحًا، مرة واحدة لكل موعد، باسم الواجب وتاريخه وبدون أي مبلغ. يعطيها هذا الهاتف وحده، حتى والتطبيق مغلق.")
        case .remPhoneNo: ("This phone does not allow notices from Keepside. Allow them in the settings of the phone, under Notifications, then turn this on.",
            "لا يسمح هذا الهاتف بتنبيهات من Keepside. اسمح بها من إعدادات الهاتف، في قسم الإشعارات، ثم شغّل هذا الخيار.")
        case .ledgerRemoved: ("Removed",
            "أُزيل")
        case .removeOpen: ("Remove this entry",
            "إزالة القيد")
        case .removeWhat: ("It stays in the history and no longer counts.",
            "يبقى في السجل ولا يُحسب بعد الآن.")
        case .removeWhy: ("Why should it not count?",
            "لماذا لا يُحسب؟")
        case .removeGo: ("Remove",
            "إزالة")
        case .offerTitle: ("A published rate",
            "سعر منشور")
        case .offerFrom: ("{source}, {date}",
            "{source}، {date}")
        case .offerEcb: ("European Central Bank",
            "البنك المركزي الأوروبي")
        case .offerTreasury: ("US Treasury",
            "وزارة الخزانة الأمريكية")
        case .offerQuarterly: ("This is a quarterly rate, so it can be weeks old. The rate of your bank on the day can differ.",
            "هذا سعر ربع سنوي، فقد يكون عمره أسابيع. وقد يختلف عنه سعر بنكك في ذلك اليوم.")
        case .offerThrough: ("Worked out through {currency}, because this pair is not published.",
            "محسوب عن طريق {currency}، لأن السعر بين العملتين غير منشور.")
        case .offerUse: ("Fill in this rate",
            "املأ بهذا السعر")
        case .sameTitle: ("Is this the same payment?",
            "هل هذه هي الدفعة نفسها؟")
        case .sameWhy: ("It looks like a payment that already counts. If it is the same one, nothing is added.",
            "تشبه دفعة محسوبة بالفعل. إن كانت هي نفسها فلن يُضاف شيء.")
        case .sameWhyFix: ("With this correction it looks like another entry that already counts. If it is the same payment, this entry is removed.",
            "بعد هذا التصحيح يشبه القيد قيدًا آخر محسوبًا بالفعل. إن كانت الدفعة نفسها فسيُزال هذا القيد.")
        case .sameNew: ("This one",
            "هذه الدفعة")
        case .sameOld: ("Already in the ledger",
            "في الدفتر بالفعل")
        case .sameWhere: ("Read from",
            "المصدر")
        case .sameHand: ("Added by hand",
            "أُضيف باليد")
        case .sameYes: ("Same payment",
            "الدفعة نفسها")
        case .sameYesFix: ("Same payment, remove this entry",
            "الدفعة نفسها، أزل هذا القيد")
        case .sameNo: ("Another payment",
            "دفعة أخرى")
        case .sameReason: ("The same payment as another entry",
            "الدفعة نفسها في قيد آخر")
        case .lineRepeat: ("Already in the ledger. Nothing was added.",
            "في الدفتر بالفعل. لم يُضف شيء.")
        case .errSamePayment: ("This looks like a payment that is already in the ledger. Open the web app to say whether it is the same one.",
            "تشبه هذه دفعة موجودة في الدفتر بالفعل. افتح تطبيق الويب لتوضّح إن كانت هي نفسها.")
        case .errNothingChanged: ("Nothing is different yet. Change what was wrong.",
            "لم يتغير شيء بعد. غيّر ما كان خطأ.")
        case .errAlreadyVoided: ("This entry was removed already",
            "أُزيل هذا القيد من قبل")
        case .errReasonNeeded: ("Say why in a few words",
            "اكتب السبب في كلمات قليلة")
        }
    }
}
