import Foundation

struct ReminderSnapshot: Decodable {
  struct Day: Decodable {
    let date: String
    let ids: [String]
    let title: String
    let body: String
  }
  struct Session: Decodable {
    let id: String
    let paused: Bool
  }
  let days: [Day]
  let ongoing: [Session]
}

struct ReminderSchedule: Codable {
  struct Day: Codable {
    let ids: [String]
    let minute: Int
    var token = UUID().uuidString
    var snooze: Date?

    func delivery(_ date: String, calendar: Calendar) -> Date? {
      if let snooze { return snooze }
      let parts = date.split(separator: "-").compactMap { Int($0) }
      guard parts.count == 3 else { return nil }
      let components = DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: minute / 60, minute: minute % 60)
      guard let result = calendar.date(from: components), calendar.date(result, matchesComponents: components) else { return nil }
      return result
    }
  }

  struct Pause: Codable {
    let due: Date
    var token = UUID().uuidString
  }

  let account: String?
  var planned = false
  var paused = false
  var minute = 18 * 60 + 30
  var lastAlertDay: String?
  var days: [String: Day] = [:]
  var pauses: [String: Pause] = [:]
  var reminded: Set<String> = []

  mutating func update(_ snapshot: ReminderSnapshot, now: Date, calendar: Calendar) {
    for (date, day) in days {
      if let due = day.delivery(date, calendar: calendar), due <= now, calendar.isDate(due, inSameDayAs: now) {
        lastAlertDay = date
      }
    }
    var next: [String: Day] = [:]
    for item in snapshot.days where planned {
      let day = Day(ids: item.ids, minute: minute)
      if let old = days[item.date], old.ids == item.ids,
         old.minute == minute || old.snooze != nil || item.date == lastAlertDay {
        next[item.date] = old
      } else if item.date != lastAlertDay, let due = day.delivery(item.date, calendar: calendar), due > now {
        next[item.date] = day
      }
    }
    days = next
    let ongoing = Dictionary(snapshot.ongoing.map { ($0.id, $0.paused) }, uniquingKeysWith: { _, _ in false })
    for id in pauses.keys where !paused || ongoing[id] != true {
      resume(id, now: now)
    }
    reminded.formIntersection(ongoing.keys)
  }

  mutating func pause(_ id: String, now: Date) {
    guard paused, pauses[id] == nil, !reminded.contains(id) else { return }
    pauses[id] = Pause(due: now.addingTimeInterval(3600))
  }

  mutating func resume(_ id: String, now: Date) {
    if let pause = pauses.removeValue(forKey: id), pause.due <= now { reminded.insert(id) }
  }

  mutating func snooze(token: String, now: Date, calendar: Calendar) -> Day? {
    let until = now.addingTimeInterval(1800)
    guard planned, let (date, old) = days.first(where: { $0.value.token == token }), old.snooze == nil,
          let original = old.delivery(date, calendar: calendar), original <= now,
          calendar.isDate(original, inSameDayAs: now), calendar.isDate(now, inSameDayAs: until) else { return nil }
    lastAlertDay = date
    var day = old
    day.token = UUID().uuidString
    day.snooze = until
    days[date] = day
    return day
  }
}
