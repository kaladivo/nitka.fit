import CryptoKit
internal import ExpoModulesCore
import HealthKit

private struct Export: Decodable {
  let activity: String
  let start: Double
  let end: Double
  let km: Double?
}

private enum ExportError: Error { case unavailable, invalidSession }

final class HealthModule: Module {
  private lazy var store = HKHealthStore()
  private let workout = HKObjectType.workoutType()
  private let distance = HKQuantityType(.distanceWalkingRunning)
  private let mindful = HKCategoryType(.mindfulSession)
  private let directory = URL.applicationSupportDirectory.appending(path: "NitkaHealth")
  private var file: URL { directory.appending(path: "exports.json") }

  func definition() -> ModuleDefinition {
    Name("NitkaHealth")
    Function("access") { () -> [String: Bool] in
      guard HKHealthStore.isHealthDataAvailable() else {
        return ["available": false, "workouts": false, "distance": false, "mindful": false]
      }
      return [
        "available": true, "workouts": self.allowed(self.workout),
        "distance": self.allowed(self.distance), "mindful": self.allowed(self.mindful)
      ]
    }
    AsyncFunction("request") { () async throws in
      guard HKHealthStore.isHealthDataAvailable() else { throw ExportError.unavailable }
      try await self.store.requestAuthorization(toShare: [self.workout, self.distance, self.mindful], read: [])
    }
    Function("load") { () throws -> String? in
      do { return try String(contentsOf: self.file, encoding: .utf8) }
      catch CocoaError.fileReadNoSuchFile { return nil }
    }
    Function("persist") { (json: String?) throws in
      if let json {
        var folder = self.directory
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var flags = URLResourceValues()
        flags.isExcludedFromBackup = true
        try folder.setResourceValues(flags)
        try Data(json.utf8).write(to: self.file, options: [.atomic, .completeFileProtection])
      } else {
        do { try FileManager.default.removeItem(at: self.file) }
        catch CocoaError.fileNoSuchFile { return }
      }
    }
    AsyncFunction("save") { (key: String, json: String) async throws in
      let entry = try JSONDecoder().decode(Export.self, from: Data(json.utf8))
      try await self.save(entry, key: key)
    }
  }

  private func allowed(_ type: HKSampleType) -> Bool {
    store.authorizationStatus(for: type) == .sharingAuthorized
  }

  private func save(_ entry: Export, key: String) async throws {
    guard HKHealthStore.isHealthDataAvailable() else { throw ExportError.unavailable }
    let start = Date(timeIntervalSince1970: entry.start / 1000)
    let end = Date(timeIntervalSince1970: entry.end / 1000)
    guard end > start, end <= Date() else { throw ExportError.invalidSession }
    if let km = entry.km {
      guard km > 0, (km * 1000).isFinite, entry.activity == "running" || entry.activity == "walking"
      else { throw ExportError.invalidSession }
    }
    func metadata(_ kind: String) -> [String: Any] {
      let id = Data(SHA256.hash(data: Data("\(key):\(kind)".utf8))).base64EncodedString()
      return [HKMetadataKeySyncIdentifier: id, HKMetadataKeySyncVersion: 1]
    }
    if entry.activity == "meditation" {
      guard allowed(mindful) else { throw ExportError.unavailable }
      try await store.save(HKCategorySample(type: mindful, value: HKCategoryValue.notApplicable.rawValue,
                                           start: start, end: end, metadata: metadata("mindful")))
      return
    }

    let config = HKWorkoutConfiguration()
    switch entry.activity {
    case "strength": config.activityType = .traditionalStrengthTraining
    case "running": config.activityType = .running
    case "walking": config.activityType = .walking
    default: throw ExportError.invalidSession
    }
    guard allowed(workout), entry.km == nil || allowed(distance) else { throw ExportError.unavailable }
    let builder = HKWorkoutBuilder(healthStore: store, configuration: config, device: .local())
    try await builder.beginCollection(at: start)
    do {
      try await builder.addMetadata(metadata("workout"))
      if let km = entry.km {
        let quantity = HKQuantity(unit: .meter(), doubleValue: km * 1000)
        let sample = HKQuantitySample(type: distance, quantity: quantity, start: start, end: end,
                                      metadata: metadata("distance"))
        try await builder.addSamples([sample])
      }
      try await builder.endCollection(at: end)
      _ = try await builder.finishWorkout()
    } catch {
      builder.discardWorkout()
      throw error
    }
  }
}
