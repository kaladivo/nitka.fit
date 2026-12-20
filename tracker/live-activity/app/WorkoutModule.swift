import ActivityKit
import AppIntents
internal import ExpoModulesCore
import JavaScriptCore
import UIKit

@available(iOS 17.0, *)
extension WorkoutControl {
  func perform() async throws -> some IntentResult {
    do {
      try await WorkoutStore.shared.perform(action, revision: revision)
    } catch {
      throw WorkoutError()
    }
    return .result()
  }
}

private struct WorkoutError: LocalizedError {
  var errorDescription: String? { "Open Nitka to retry the workout change." }
}

private struct Projection: Codable {
  let current: String
  let card: WorkoutCard
}

private struct Journal: Codable {
  let account: String
  let session: String
  let key: String
  let revision: String
  let base: String
  let projection: Projection
  var pending: Bool { base != projection.current }
}

@MainActor
final class WorkoutStore {
  static let shared = WorkoutStore()
  private let file = URL.applicationSupportDirectory.appending(path: "nitka-live.json")
  private var claiming: String?
  private var announced: String?
  private var updates: Task<Void, Never>?
  private lazy var context: JSContext? = {
    guard let url = Bundle.main.url(forResource: "workout", withExtension: "js"),
          let script = try? String(contentsOf: url, encoding: .utf8), let context = JSContext() else { return nil }
    context.evaluateScript(script)
    return context
  }()

  private func read() throws -> Journal? {
    guard FileManager.default.fileExists(atPath: file.path) else { return nil }
    do {
      return try JSONDecoder().decode(Journal.self, from: Data(contentsOf: file))
    } catch is DecodingError {
      try FileManager.default.removeItem(at: file)
      NSLog("Nitka could not decode its workout cache")
      return nil
    }
  }

  private func save(_ value: Journal) throws {
    try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
    try JSONEncoder().encode(value).write(to: file, options: [.atomic, .completeFileProtection])
    var url = file
    var attributes = URLResourceValues()
    attributes.isExcludedFromBackup = true
    try url.setResourceValues(attributes)
  }

  private func display(_ value: Journal?, notice: String? = nil) async {
    await enqueue {
      await Feedback.shared.schedule(key: value?.key, card: notice == nil ? value?.projection.card : nil)
      if #available(iOS 18.0, *) { await self.render(value, notice: notice) }
    }
  }

  func enqueue(_ operation: @escaping @MainActor () async -> Void) async {
    let previous = updates
    let task = Task {
      await previous?.value
      await operation()
    }
    updates = task
    await task.value
  }

  private func render(_ value: Journal?, notice: String?) async {
    let activities = Activity<Workout>.activities.filter { $0.activityState == .active || $0.activityState == .stale }
    let matching = activities.first { $0.attributes.key == value?.key }
    for old in activities where old.id != matching?.id {
      await old.end(nil, dismissalPolicy: .immediate)
    }
    guard let value else { announced = nil; return }
    let card = value.projection.card
    let state = Workout.ContentState(revision: value.revision, card: card, notice: notice)
    let content = ActivityContent(state: state, staleDate: card.deadline)
    if let activity = matching {
      if activity.content.state != state { await activity.update(content) }
      announced = value.key
    } else if announced != value.key, UIApplication.shared.applicationState == .active,
              ActivityAuthorizationInfo().areActivitiesEnabled {
      do {
        _ = try Activity<Workout>.request(attributes: Workout(key: value.key), content: content)
        announced = value.key
      } catch {
        NSLog("Nitka could not start a Live Activity: %@", error.localizedDescription)
      }
    }
  }

  func exchange(account: String?, session: String?, input: String?, ack: String?) async throws -> String? {
    let old = account == nil ? nil : try read()
    if let old, account == old.account, old.pending, old.revision != ack {
      claiming = old.revision
      return String(decoding: try JSONEncoder().encode(old), as: UTF8.self)
    }
    claiming = nil
    guard let account, let session, let input else {
      if FileManager.default.fileExists(atPath: file.path) { try FileManager.default.removeItem(at: file) }
      await display(nil)
      return nil
    }
    let projection = try JSONDecoder().decode(Projection.self, from: Data(input.utf8))
    let same = old?.account == account && old?.session == session
    if same, let old, !old.pending, old.base == projection.current, old.projection.card == projection.card {
      await display(old)
      return nil
    }
    let value = Journal(account: account, session: session, key: same ? old!.key : UUID().uuidString,
                        revision: UUID().uuidString, base: projection.current, projection: projection)
    try save(value)
    await display(value)
    return nil
  }

  func refreshFeedback() async {
    await enqueue { await Feedback.shared.updateNotification() }
  }

  func session(for key: String) throws -> String? {
    guard claiming == nil, let current = try read(), !current.pending, current.key == key else { return nil }
    return current.session
  }

  func interrupt(_ revision: String, review: Bool) async throws {
    guard claiming == revision else { return }
    if !review { claiming = nil }
    guard let current = try read(), current.revision == revision else { return }
    await display(current, notice: review ? "Review changes" : "Open Nitka to retry")
  }

  func perform(_ action: String, revision: String) async throws {
    guard let previous = try read() else { return await display(nil) }
    guard claiming == nil else { return }
    guard previous.revision == revision else { return await display(previous) }
    do {
      let arguments: [Any] = [previous.projection.current, action, revision, Int(Date.now.timeIntervalSince1970 * 1000)]
      guard let context, let result = context.objectForKeyedSubscript("perform")?.call(withArguments: arguments),
            context.exception == nil, result.isString, let output = result.toString() else {
        throw CocoaError(.fileReadCorruptFile)
      }
      let projection = try JSONDecoder().decode(Projection.self, from: Data(output.utf8))
      let value = Journal(account: previous.account, session: previous.session, key: previous.key,
                          revision: UUID().uuidString, base: previous.base, projection: projection)
      try save(value)
      if action == "pause" || action == "resume" {
        await Reminders.shared.pause(value.account, id: value.session, paused: projection.card.paused)
      }
      await display(value)
      NotificationCenter.default.post(name: .workoutChanged, object: nil)
    } catch {
      await display(previous, notice: "Open Nitka to retry")
      throw error
    }
  }
}

private extension Notification.Name {
  static let workoutChanged = Notification.Name("NitkaWorkoutChanged")
}

final class WorkoutModule: Module {
  func definition() -> ModuleDefinition {
    Name("NitkaWorkout")
    Events("onWorkout")
    OnStartObserving {
      NotificationCenter.default.addObserver(self, selector: #selector(self.changed), name: UIApplication.significantTimeChangeNotification, object: nil)
      NotificationCenter.default.addObserver(self, selector: #selector(self.changed), name: .NSSystemTimeZoneDidChange, object: nil)
      NotificationCenter.default.addObserver(self, selector: #selector(self.changed), name: .workoutChanged, object: nil)
    }
    OnStopObserving { NotificationCenter.default.removeObserver(self) }
    AsyncFunction("syncReminders") { (account: String?, snapshot: String) async throws in
      try await Reminders.shared.sync(account, snapshot)
    }
    AsyncFunction("pausedWorkout") { (account: String, session: String) async in
      await Reminders.shared.pause(account, id: session, paused: true)
    }
    AsyncFunction("reminderTarget") { (account: String, token: String) async -> [String: String]? in
      await Reminders.shared.target(account, token: token)
    }
    AsyncFunction("reminderSettings") { () async -> [String: Any] in
      await Reminders.shared.settings()
    }
    AsyncFunction("setReminders") { (name: String, value: Int) async throws -> [String: Any] in
      try await Reminders.shared.set(name, value: value)
      return await Reminders.shared.settings()
    }
    AsyncFunction("feedbackSettings") { () async -> [String: Bool] in
      await Feedback.shared.settings()
    }
    AsyncFunction("setFeedback") { (name: String, enabled: Bool) async throws -> [String: Bool] in
      try await Feedback.shared.set(name, enabled: enabled)
      if name != "haptics" { await WorkoutStore.shared.refreshFeedback() }
      return await Feedback.shared.settings()
    }
    AsyncFunction("playCue") { (cue: String, preview: Bool) async in
      await Feedback.shared.play(cue, preview: preview)
    }
    AsyncFunction("exchange") { (account: String?, session: String?, input: String?, ack: String?) async throws -> String? in
      try await WorkoutStore.shared.exchange(account: account, session: session, input: input, ack: ack)
    }
    AsyncFunction("interrupt") { (revision: String, review: Bool) async throws in
      try await WorkoutStore.shared.interrupt(revision, review: review)
    }
    AsyncFunction("session") { (key: String) async throws -> String? in
      try await WorkoutStore.shared.session(for: key)
    }
  }

  @objc private func changed() { sendEvent("onWorkout") }
}
