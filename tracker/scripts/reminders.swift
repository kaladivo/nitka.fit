import Foundation

@main
struct ReminderTests {
  static func main() throws {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(identifier: "Europe/Prague")!
    let now = ISO8601DateFormatter().date(from: "2026-12-20T16:30:00Z")!
    let date = "2026-12-20"
    let plan = ReminderSnapshot(days: [.init(date: date, ids: ["a"], title: "Run", body: "5 km")], ongoing: [])
    var schedule = ReminderSchedule(account: "test", planned: true, paused: true)
    schedule.update(plan, now: now, calendar: calendar)
    var off = ReminderSchedule(account: "test")
    off.update(plan, now: now, calendar: calendar)
    off.pause("s", now: now)
    precondition(off.days.isEmpty && off.pauses.isEmpty)
    let original = schedule.days[date]!
    let delivery = original.delivery(date, calendar: calendar)!
    precondition(delivery == now.addingTimeInterval(3600))
    var ny = calendar
    ny.timeZone = TimeZone(identifier: "America/New_York")!
    precondition(original.delivery(date, calendar: ny) == delivery.addingTimeInterval(6 * 3600))
    for identifier: Calendar.Identifier in [.buddhist, .japanese, .islamicCivil] {
      var local = Calendar(identifier: identifier)
      local.timeZone = calendar.timeZone
      let parts = local.dateComponents([.era, .year, .month, .day, .hour, .minute], from: delivery)
      precondition(local.date(from: parts) == delivery && parts.timeZone == nil)
    }
    let dst = ReminderSchedule.Day(ids: ["a"], minute: 150)
    precondition(dst.delivery("2026-03-29", calendar: calendar) == nil)
    precondition(dst.delivery("2026-10-25", calendar: calendar) != nil)

    let changed = ReminderSnapshot(days: [.init(date: date, ids: ["b"], title: "Walk", body: "")], ongoing: [])
    var afterAlert = schedule
    afterAlert.minute += 120
    afterAlert.update(plan, now: delivery, calendar: calendar)
    precondition(afterAlert.days[date]?.token == original.token)
    afterAlert.update(changed, now: delivery.addingTimeInterval(60), calendar: calendar)
    precondition(afterAlert.days.isEmpty)
    afterAlert.update(plan, now: delivery.addingTimeInterval(120), calendar: calendar)
    precondition(afterAlert.days.isEmpty)
    var beforeAlert = schedule
    beforeAlert.update(changed, now: now, calendar: calendar)
    precondition(beforeAlert.days[date]?.ids == ["b"])
    precondition(beforeAlert.days[date]?.token != original.token)
    let midnight = delivery.addingTimeInterval(5.5 * 3600)
    precondition(schedule.snooze(token: original.token, now: midnight.addingTimeInterval(-60), calendar: calendar) == nil)
    let later = schedule.snooze(token: original.token, now: delivery, calendar: calendar)!
    precondition(later.snooze == delivery.addingTimeInterval(1800))
    let data = try JSONEncoder().encode(schedule)
    schedule = try JSONDecoder().decode(ReminderSchedule.self, from: data)
    schedule.update(plan, now: delivery, calendar: calendar)
    precondition(schedule.days[date]?.token == later.token)
    precondition(schedule.snooze(token: original.token, now: delivery, calendar: calendar) == nil)
    precondition(schedule.snooze(token: later.token, now: later.snooze!, calendar: calendar) == nil)
    var edited = schedule
    edited.update(changed, now: delivery.addingTimeInterval(30), calendar: calendar)
    precondition(edited.days.isEmpty)
    let paused = ReminderSnapshot(days: [], ongoing: [.init(id: "s", paused: true)])
    schedule.update(paused, now: delivery, calendar: calendar)
    precondition(schedule.days.isEmpty && schedule.pauses.isEmpty)
    schedule.pause("s", now: delivery)
    precondition(schedule.pauses["s"]?.due == delivery.addingTimeInterval(3600))
    var disabled = schedule
    disabled.paused = false
    disabled.update(paused, now: delivery.addingTimeInterval(10), calendar: calendar)
    precondition(disabled.pauses.isEmpty)
    let live = ReminderSnapshot(days: [], ongoing: [.init(id: "s", paused: false)])
    schedule.update(live, now: delivery.addingTimeInterval(120), calendar: calendar)
    precondition(schedule.pauses.isEmpty)
    schedule.pause("s", now: delivery.addingTimeInterval(300))
    schedule.update(live, now: delivery.addingTimeInterval(4000), calendar: calendar)
    schedule.pause("s", now: delivery.addingTimeInterval(4100))
    precondition(schedule.pauses.isEmpty)
    schedule.update(plan, now: delivery.addingTimeInterval(4200), calendar: calendar)
    precondition(schedule.days.isEmpty && schedule.reminded.isEmpty)
    print("Passed local calendar, DST, snooze, relaunch, cancellation and paused reminder checks")
  }
}
