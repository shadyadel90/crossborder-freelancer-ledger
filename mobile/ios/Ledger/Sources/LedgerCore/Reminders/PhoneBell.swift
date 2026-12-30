#if canImport(UserNotifications)
import Foundation
import UserNotifications

/// The notices of iOS. They are set on this phone, and no server sends them.
public final class PhoneBell: NSObject, NoticeBell, UNUserNotificationCenterDelegate {
    override public init() {
        super.init()
        UNUserNotificationCenter.current().delegate = self
    }

    public func isAllowed() async -> Bool {
        await UNUserNotificationCenter.current().notificationSettings().authorizationStatus == .authorized
    }

    public func ask() async -> Bool {
        (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) ?? false
    }

    public func set(_ notices: [LocalNotice]) async {
        let center = UNUserNotificationCenter.current()
        center.removeAllPendingNotificationRequests()
        for notice in notices {
            let content = UNMutableNotificationContent()
            content.title = notice.title
            content.body = notice.text
            content.sound = .default
            // No zone in it, so nine in the morning stays nine in the morning on a journey.
            let trigger = UNCalendarNotificationTrigger(dateMatching: notice.day.clock(hour: NoticePlan.hour), repeats: false)
            try? await center.add(UNNotificationRequest(identifier: notice.id, content: content, trigger: trigger))
        }
    }

    /// Without this, iOS shows nothing while the app is open.
    public func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }
}
#endif
