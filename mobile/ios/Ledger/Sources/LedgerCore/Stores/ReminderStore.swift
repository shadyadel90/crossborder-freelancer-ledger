import Foundation
import Observation

/// The notices of this phone, for one signed-in person. The days ahead are kept by the server, and the switch by the phone.
@MainActor
@Observable
public final class ReminderStore {
    public let choice: Loader<ReminderChoice>
    public private(set) var isOn = false
    /// iOS does not allow notices, so the switch cannot stay on.
    public private(set) var isRefused = false
    public private(set) var isBusy = false
    public private(set) var problem: Problem?

    @ObservationIgnored private let api: LedgerAPI
    @ObservationIgnored private let dates: Loader<DeadlineList>
    @ObservationIgnored private let settings: any AppSettings
    @ObservationIgnored private let bell: any NoticeBell
    @ObservationIgnored private let wording: @MainActor () -> Wording
    @ObservationIgnored private let now: @Sendable () -> Date
    @ObservationIgnored private let zone: @Sendable () -> TimeZone
    @ObservationIgnored private var isOver = false
    @ObservationIgnored private var last: Task<Void, Never>?

    init(
        api: LedgerAPI, dates: Loader<DeadlineList>, settings: any AppSettings, bell: any NoticeBell, wording: @escaping @MainActor () -> Wording,
        now: @escaping @Sendable () -> Date, zone: @escaping @Sendable () -> TimeZone = { .current }
    ) {
        (self.api, self.dates, self.settings, self.bell, self.wording, self.now, self.zone) = (api, dates, settings, bell, wording, now, zone)
        choice = Loader { try await api.reminders() }
    }

    /// Loads the days ahead and sets the notices again. What iOS allows can have changed since the last time.
    public func refresh() async {
        async let days: Void = choice.load()
        async let list: Void = dates.load()
        _ = await (days, list)
        await setAgain()
    }

    /// For the start of the app and every return to it. With the switch off there is nothing to load.
    public func wake() async {
        if settings.givesNotices { await refresh() }
    }

    /// After a change of the dates or of the language.
    public func setAgain() async {
        guard !isOver, !isBusy else { return }
        guard settings.givesNotices else { return isOn = false }
        let allowed = await bell.isAllowed()
        guard !isOver, !isBusy, settings.givesNotices else { return }
        (isOn, isRefused) = (allowed, !allowed)
        if allowed { await plan() }
    }

    public func turn(_ on: Bool) async {
        guard !isOver, !isBusy else { return }
        (isBusy, problem, isRefused) = (true, nil, false)
        defer { isBusy = false }
        guard on else {
            (settings.givesNotices, isOn) = (false, false)
            return await ring([])
        }
        guard await bell.ask() else { return isRefused = true }
        if choice.value?.daysAhead == nil {
            await save(NoticePlan.usual)
            guard problem == nil else { return }
        }
        guard !isOver else { return }
        (settings.givesNotices, isOn) = (true, true)
        await plan()
    }

    public func choose(days: Int) async {
        guard !isOver, !isBusy else { return }
        (isBusy, problem) = (true, nil)
        defer { isBusy = false }
        await save(days)
        if problem == nil, isOn { await plan() }
    }

    /// Takes every notice away. Whoever signs in next starts with the switch off.
    func stop() async {
        isOver = true
        settings.givesNotices = false
        isOn = false
        await ring([])
    }

    /// The choice of the web app is read right before, and goes back as it is.
    private func save(_ days: Int) async {
        do {
            let web = try await api.reminders().web
            choice.show(try await api.remind(daysAhead: days, web: web))
        } catch {
            problem = Problem(error)
        }
    }

    private func plan() async {
        // Without both answers, the notices from before are better than none.
        guard !isOver, let list = dates.value, let choice = choice.value else { return }
        let moment = now(), told = Set(settings.noticeTimes.filter { $0.value <= moment }.keys)
        await ring(NoticePlan.notices(for: list.deadlines, daysAhead: choice.daysAhead, wording: wording(), now: moment, zone: zone(), told: told))
    }

    /// One after the other, so that a plan from before signing out cannot arrive after it.
    private func ring(_ notices: [LocalNotice]) async {
        let moment = now(), here = zone(), before = last, phone = bell
        var times: [String: Date] = isOver ? [:] : settings.noticeTimes.filter { $0.value <= moment }
        for notice in notices { times[notice.id] = notice.day.moment(hour: NoticePlan.hour, in: here) }
        settings.noticeTimes = times
        let mine = Task {
            await before?.value
            await phone.set(notices)
        }
        last = mine
        await mine.value
    }
}
