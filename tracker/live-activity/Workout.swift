import ActivityKit
import AppIntents
import Foundation

struct Workout: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    let revision: String
    let card: WorkoutCard
    var notice: String?
  }
  let key: String
}

struct WorkoutCard: Codable, Hashable {
  let kind: String
  let title: String
  let detail: String?
  let progress: String?
  let set: String?
  let undo: Bool
  let done: Bool
  let paused: Bool
  // Milliseconds of paused time, or the effective start date while running.
  let clock: Double
  let rest: Double?
  let duration: Double?

  var start: Date { Date(timeIntervalSince1970: clock / 1000) }
  var deadline: Date? {
    guard !paused, let seconds = rest ?? duration else { return nil }
    return start.addingTimeInterval(seconds)
  }
}

@available(iOS 17.0, *)
struct WorkoutControl: LiveActivityIntent {
  static let title: LocalizedStringResource = "Update workout"
  static let isDiscoverable = false
  static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

  @Parameter(title: "Action") var action: String
  @Parameter(title: "Revision") var revision: String

  init() {}
  init(_ action: String, _ revision: String) {
    self.action = action
    self.revision = revision
  }

  func perform() async throws -> some IntentResult {
    #if !WIDGET
    do {
      try await WorkoutStore.shared.perform(action, revision: revision)
    } catch {
      throw WorkoutError()
    }
    #endif
    return .result()
  }
}

private struct WorkoutError: LocalizedError {
  var errorDescription: String? { "Open Nitka to retry the workout change." }
}
