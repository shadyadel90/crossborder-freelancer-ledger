import Foundation
import Testing
@testable import LedgerCore

private let english = Wording(.english, country: .GB), arabic = Wording(.arabic, country: .EG)
private func bare(_ text: String) -> String { text.filter { !"\u{2066}\u{2068}\u{2069}".contains($0) } }
private func placeholders(_ text: String) -> Set<String> { Set(text.matches(of: #/\{(\w+)\}/#).map { String($0.1) }) }

@Suite struct WordingTests {
    @Test(arguments: [
        ("0.50", "0.50"), ("100.00", "100.00"), ("1000", "1,000"), ("38000.00", "38,000.00"), ("1234567.891", "1,234,567.891"),
        ("999999999999999.99", "999,999,999,999,999.99"), ("-28.40", "\u{2212}28.40"), ("-1000.00", "\u{2212}1,000.00"), ("12,50", "12,50"), ("", ""),
    ])
    func groupingChangesNoDigit(amount: String, shown: String) {
        #expect(Wording.grouped(amount) == shown)
    }

    @Test func anAmountKeepsItsOwnDirection() {
        #expect(arabic.amount(Money("1850.00", "USD"), out: true) == "\u{2066}\u{2212}1,850.00 USD\u{2069}")
        #expect(arabic.amount(Money("1850.00", "USD")) == "\u{2066}1,850.00 USD\u{2069}")
    }

    @Test(arguments: [(0, "0%"), (1700, "17%"), (1750, "17.5%"), (1705, "17.05%"), (1234, "12.34%")])
    func ratesReadAsPercent(points: Int, shown: String) { #expect(Wording.percent(basisPoints: points) == shown) }

    @Test func bothLanguagesFillTheSameBlanks() {
        for message in Message.allCases {
            let (en, ar) = message.words
            #expect(!en.isEmpty && !ar.isEmpty, "\(message)")
            // Arabic has words for one day and two days, and writes no number there.
            if message != .calDaysOne, message != .calDaysTwo { #expect(placeholders(en) == placeholders(ar), "\(message)") }
            #expect(!(en + ar).contains("\u{2014}"), "\(message) has an em dash")
            #expect(!ar.unicodeScalars.contains { (0x0660...0x0669).contains($0.value) }, "\(message) has Arabic digits")
        }
    }

    @Test func aValueWithBracesIsNotFilledAgain() {
        #expect(english(.checkBy, ["name": "{time}", "time": "now"]) == "{time}, now")
    }

    @Test func theDisclaimerIsWordForWord() throws {
        #expect(disclaimer == "Estimates only. NOT licensed tax, legal, or accounting advice. Verify every rule pack with a licensed accountant in your jurisdiction.")
        #expect(english(.notice) == disclaimer)
        #expect(arabic(.notice) != disclaimer)
        let sent = try JSONSerialization.jsonObject(with: fixture("set-aside")) as? [String: Any]
        #expect(sent?["disclaimer"] as? String == disclaimer)
    }

    @Test func datesFollowTheLanguageWithWesternDigits() {
        #expect(english.date("2026-11-02") == "2 Nov 2026")
        #expect(Wording(.english, country: .US).date("2026-11-02T00:00:00.000Z") == "Nov 2, 2026")
        let shown = arabic.date("2026-11-02")
        #expect(shown.contains("نوفمبر") && shown.contains("2026") && shown.contains("2"))
        #expect(!shown.unicodeScalars.contains { (0x0660...0x0669).contains($0.value) })
        #expect(bare(english.date("soon")) == "soon")
    }

    @Test func aTimeIsShownOnTheClockOfThePhone() throws {
        let cairo = try #require(TimeZone(identifier: "Africa/Cairo"))
        // Half past ten at night in UTC is the next day in Cairo.
        #expect(english.time("2026-12-23T22:30:00.000Z", zone: cairo).contains("24 Dec 2026"))
        #expect(english.time("2026-12-23T22:30:00Z", zone: .gmt).contains("23 Dec 2026"))
    }

    @Test(arguments: [("2026-12-23", "اليوم"), ("2026-12-24", "بعد يوم"), ("2026-12-25", "بعد يومين"), ("2026-12-26", "بعد 3 أيام"), ("2027-01-03", "بعد 11 يومًا"), ("2027-04-05", "بعد 103 أيام")])
    func daysAreCountedTheArabicWay(date: String, shown: String) {
        #expect(arabic.daysLeft(from: "2026-12-23", to: date) == shown)
    }

    @Test func daysAreCountedInEnglish() {
        #expect(english.daysLeft(from: "2026-12-23", to: "2026-12-24") == "in 1 day")
        #expect(english.daysLeft(from: "2026-12-23", to: "2026-12-25") == "in 2 days")
        #expect(english.daysLeft(from: "2026-12-23", to: "never") == nil)
    }

    @Test func onlyRealDatesAreDates() throws {
        for text in ["2026-02-30", "2026-13-01", "2026-1-1", "2026-11-02T00:00", "", "٢٠٢٦-١١-٠٢"] { #expect(Day(text) == nil, "\(text)") }
        let leap = try #require(Day("2028-02-29")), cairo = try #require(TimeZone(identifier: "Africa/Cairo"))
        #expect(Day(leap.noon(in: cairo), in: cairo) == leap)
    }

    @Test func aTaxYearHasBothYearsOnlyWhereItDoes() {
        #expect(bare(english.taxYear(2026)) == "2026/27")
        #expect(bare(Wording(.english, country: .GB).taxYear(2099)) == "2099/00")
        #expect(Wording(.english, country: .US).taxYear(2026) == "2026")
    }

    @Test func typedNumbersBecomeWesternAndAreNotGuessed() {
        #expect(Typed.number(" ١٨٥٠٫٢٥ ") == "1850.25")
        #expect(Typed.number("\u{200F}۱۲.۵") == "12.5")
        #expect(Typed.number("1,850") == "1,850")
    }

    @Test func aWaitIsGivenInSecondsOrMinutes() {
        #expect(Problem.refused(code: "WAIT", retryAfter: 60).text(english) == "Too many tries. Wait 60 seconds, then try again.")
        #expect(Problem.refused(code: "WAIT", retryAfter: 3541).text(english) == "Too many tries. Wait about 60 minutes.")
        #expect(Problem.refused(code: "SOMETHING_NEW", retryAfter: nil).text(english) == "Something went wrong")
    }

    @Test func everyCodeOfTheContractHasASentence() {
        let codes = ["EMAIL_TAKEN", "WRONG_SIGN_IN", "WRONG_CODE", "WAIT", "BUSY", "EMPTY", "TOO_LARGE", "UNKNOWN_TYPE", "TYPE_MISMATCH", "PAGE_SETTLED",
                     "FILE_DELETED", "BAD_DATE", "FUTURE_DATE", "BAD_DIRECTION", "BAD_AMOUNT", "BAD_CURRENCY", "RATE_NEEDED", "BAD_RATE", "RATE_SOURCE",
                     "BAD_RATE_DATE", "RATE_REASON", "OLD_READING", "ALREADY_DONE", "ALREADY_CORRECTED", "READ_ONLY",
                     "SAME_PAYMENT", "NOTHING_CHANGED", "ALREADY_VOIDED", "REASON_NEEDED"]
        for code in codes { #expect(Problem.refused(code: code, retryAfter: nil).text(english) != english(.errFailed), "\(code)") }
    }
}
