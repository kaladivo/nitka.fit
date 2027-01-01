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
  let hold: Double?
  let holdTarget: Double?
  let timed: Bool?

  var start: Date { Date(timeIntervalSince1970: clock / 1000) }
  // A few seconds ahead during the lead-in.
  var holdStart: Date? {
    guard !paused, rest == nil, let hold else { return nil }
    return start.addingTimeInterval(hold)
  }
  var deadline: Date? {
    if let holdStart { return holdTarget.map(holdStart.addingTimeInterval) }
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
}
