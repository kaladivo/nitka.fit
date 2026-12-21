import UIKit
import UserNotifications

@MainActor
final class Reminders: NSObject, UNUserNotificationCenterDelegate {
  static let shared = Reminders()
  private let center = UNUserNotificationCenter.current()
  private let prefix = "nitka.reminder."
  private var calendar: Calendar { Calendar(identifier: .gregorian) }
  private var previous: UNUserNotificationCenterDelegate?
  private var snapshot: ReminderSnapshot?
  private var schedule: ReminderSchedule = {
    if let data = UserDefaults.standard.data(forKey: "nitka.reminders"),
       let saved = try? JSONDecoder().decode(ReminderSchedule.self, from: data) { return saved }
    return ReminderSchedule(account: nil)
  }()

  func install() {
    guard center.delegate !== self else { return }
    previous = center.delegate
    center.delegate = self
    func action(_ id: String, _ title: String) -> UNNotificationAction {
      UNNotificationAction(identifier: "nitka." + id, title: title,
                           options: id == "snooze" ? [] : [.foreground, .authenticationRequired])
    }
    func category(_ id: String, _ actions: [UNNotificationAction]) -> UNNotificationCategory {
      UNNotificationCategory(identifier: "nitka." + id, actions: actions, intentIdentifiers: [])
    }
    let start = action("start", "Start")
    let open = action("plan", "Open plan")
    let move = action("move", "Reschedule")
    let snooze = action("snooze", "Snooze 30 min")
    center.setNotificationCategories([
      category("rest", [action("again", "Rest 15 s more")]),
      category("single", [start, snooze, move]), category("single.last", [start, move]),
      category("day", [open, snooze]), category("day.last", [open]),
      category("paused", [action("resume", "Resume"), action("finish", "Review & finish")]),
    ])
  }

  nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                         withCompletionHandler completion: @escaping (UNNotificationPresentationOptions) -> Void) {
    completion(notification.request.content.categoryIdentifier == "nitka.interruptedBell" ? [.sound] : [])
  }

  nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                         withCompletionHandler completion: @escaping @Sendable () -> Void) {
    Task { @MainActor in
      guard response.actionIdentifier == "nitka.snooze" else {
        if self.previous?.userNotificationCenter?(center, didReceive: response, withCompletionHandler: completion) == nil {
          completion()
        }
        return
      }
      // Expo completes the delegate callback before JS can finish scheduling a locked snooze.
      await WorkoutStore.shared.enqueue { await self.snooze(response.notification.request) }
      completion()
    }
  }

  private func persist() {
    UserDefaults.standard.set(try? JSONEncoder().encode(schedule), forKey: "nitka.reminders")
  }

  private func snooze(_ request: UNNotificationRequest) async {
    guard let token = request.content.userInfo["token"] as? String,
          let day = schedule.snooze(token: token, now: .now, calendar: calendar),
          let content = request.content.mutableCopy() as? UNMutableNotificationContent else { return }
    persist()
    content.categoryIdentifier += ".last"
    center.removeDeliveredNotifications(withIdentifiers: [request.identifier])
    await add(content, day.token, UNTimeIntervalNotificationTrigger(timeInterval: 1800, repeats: false))
  }

  func settings() async -> [String: Any] {
    let settings = await center.notificationSettings()
    return ["planned": schedule.planned, "paused": schedule.paused, "minute": schedule.minute,
            "denied": settings.authorizationStatus == .denied, "lockScreen": settings.lockScreenSetting == .enabled]
  }

  func set(_ name: String, value: Int) async throws {
    guard let account = schedule.account, snapshot != nil else { throw CocoaError(.fileReadUnknown) }
    if name != "minute", value != 0 {
      guard try await center.requestAuthorization(options: [.alert, .sound]) else { return }
    }
    await WorkoutStore.shared.enqueue {
      guard self.schedule.account == account else { return }
      switch name {
      case "planned": self.schedule.planned = value != 0
      case "paused": self.schedule.paused = value != 0
      case "minute" where (0..<1440).contains(value): self.schedule.minute = value
      default: return
      }
      await self.refresh()
    }
  }

  func sync(_ account: String?, _ json: String) async throws {
    let next = try JSONDecoder().decode(ReminderSnapshot.self, from: Data(json.utf8))
    await WorkoutStore.shared.enqueue {
      if self.schedule.account != account { self.schedule = ReminderSchedule(account: account) }
      self.snapshot = next
      await self.refresh()
    }
  }

  func pause(_ account: String, id: String, paused: Bool) async {
    await WorkoutStore.shared.enqueue {
      guard self.schedule.account == account else { return }
      // A Live Activity can run before the first full snapshot arrives.
      if paused {
        guard self.schedule.pauses[id] == nil else { return }
        self.schedule.pause(id, now: .now)
        guard let pause = self.schedule.pauses[id] else { return }
        self.persist()
        await self.schedulePause(pause)
      } else if let pause = self.schedule.pauses[id] {
        self.schedule.resume(id, now: .now)
        self.persist()
        let ids = [self.prefix + pause.token]
        self.center.removePendingNotificationRequests(withIdentifiers: ids)
        self.center.removeDeliveredNotifications(withIdentifiers: ids)
      }
    }
  }

  func target(_ account: String, token: String) -> [String: String]? {
    guard schedule.account == account else { return nil }
    if schedule.paused, let (id, _) = schedule.pauses.first(where: { $0.value.token == token }) {
      return ["session": id]
    }
    if let (date, day) = schedule.days.first(where: { $0.value.token == token }) {
      return day.ids.count == 1 ? ["date": date, "activity": day.ids[0]] : ["date": date]
    }
    return nil
  }

  private func add(_ content: UNMutableNotificationContent, _ token: String, _ trigger: UNNotificationTrigger) async {
    content.sound = .default
    content.userInfo = ["token": token]
    do {
      try await center.add(UNNotificationRequest(identifier: prefix + token, content: content, trigger: trigger))
    } catch {
      NSLog("Nitka could not schedule a workout reminder")
    }
  }

  private func schedulePause(_ pause: ReminderSchedule.Pause) async {
    let content = UNMutableNotificationContent()
    content.title = "Workout paused"
    content.body = "Resume your workout or review it before finishing."
    content.categoryIdentifier = "nitka.paused"
    let trigger = UNTimeIntervalNotificationTrigger(timeInterval: max(1, pause.due.timeIntervalSinceNow), repeats: false)
    await add(content, pause.token, trigger)
  }

  private func refresh() async {
    guard let snapshot else { return }
    let now = Date.now
    let permissions = await center.notificationSettings()
    if ![.authorized, .provisional, .ephemeral].contains(permissions.authorizationStatus) {
      schedule.planned = false
      schedule.paused = false
    }
    schedule.update(snapshot, now: now, calendar: calendar)
    persist()
    let pending = await center.pendingNotificationRequests()
    let delivered = await center.deliveredNotifications()
    var keep = Set<String>()
    func needsRequest(_ token: String, _ content: UNNotificationContent, _ due: Date) -> Bool {
      let id = prefix + token
      keep.insert(id)
      guard due > now else { return false }
      guard let old = pending.first(where: { $0.identifier == id }) else { return true }
      if let trigger = old.trigger as? UNCalendarNotificationTrigger,
         abs(trigger.nextTriggerDate()?.timeIntervalSince(due) ?? .infinity) > 1 { return true }
      return old.content.title != content.title || old.content.body != content.body ||
        old.content.categoryIdentifier != content.categoryIdentifier
    }
    for item in snapshot.days {
      guard let day = schedule.days[item.date], let due = day.delivery(item.date, calendar: calendar) else { continue }
      let content = UNMutableNotificationContent()
      content.title = item.title
      content.body = item.body
      let last = day.snooze != nil || !calendar.isDate(due, inSameDayAs: due.addingTimeInterval(1800))
      content.categoryIdentifier = (day.ids.count == 1 ? "nitka.single" : "nitka.day") + (last ? ".last" : "")
      guard needsRequest(day.token, content, due), day.snooze != nil || schedule.lastAlertDay != item.date else { continue }
      if day.snooze != nil {
        await add(content, day.token, UNTimeIntervalNotificationTrigger(timeInterval: max(1, due.timeIntervalSinceNow), repeats: false))
      } else {
        let components = Calendar.current.dateComponents([.era, .year, .month, .day, .hour, .minute], from: due)
        await add(content, day.token, UNCalendarNotificationTrigger(dateMatching: components, repeats: false))
      }
    }
    for pause in schedule.pauses.values {
      let id = prefix + pause.token
      keep.insert(id)
      if pause.due > now && !pending.contains(where: { $0.identifier == id }) {
        await schedulePause(pause)
      }
    }
    let obsolete = { (id: String) in id.hasPrefix(self.prefix) && !keep.contains(id) }
    let cancel = pending.map(\.identifier).filter(obsolete)
    let clear = delivered.map(\.request.identifier).filter(obsolete)
    if !cancel.isEmpty { center.removePendingNotificationRequests(withIdentifiers: cancel) }
    if !clear.isEmpty { center.removeDeliveredNotifications(withIdentifiers: clear) }
  }
}
