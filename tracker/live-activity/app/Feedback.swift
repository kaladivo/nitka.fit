import AVFoundation
import UIKit
import UserNotifications

@MainActor
final class Feedback: NSObject {
  static let shared = Feedback()
  private let center = UNUserNotificationCenter.current()
  private let defaults = UserDefaults.standard
  private let identifier = "nitka.timer"
  private var deadline: (key: String, end: Date, cue: String)?
  private var timer: Timer?
  private var player: AVAudioPlayer?
  private var bell: (end: Date, player: AVAudioPlayer)?

  private override init() {
    super.init()
    defaults.register(defaults: ["feedback.haptics": true, "feedback.rest": true, "feedback.bell": true])
    let notifications = NotificationCenter.default
    notifications.addObserver(self, selector: #selector(suspend), name: UIApplication.didEnterBackgroundNotification, object: nil)
    notifications.addObserver(self, selector: #selector(armTimer), name: UIApplication.didBecomeActiveNotification, object: nil)
  }

  @objc private func suspend() {
    timer?.invalidate()
    timer = nil
    player?.stop()
  }

  private func enabled(_ name: String) -> Bool {
    defaults.bool(forKey: "feedback." + name)
  }

  func settings() async -> [String: Bool] {
    let status = await center.notificationSettings()
    return [
      "haptics": enabled("haptics"), "rest": enabled("rest"), "bell": enabled("bell"),
      "alerts": enabled("alerts"), "sensitive": enabled("sensitive"),
      "denied": status.authorizationStatus == .denied,
      "lockScreen": status.lockScreenSetting == .enabled,
      "sound": status.soundSetting == .enabled,
      "timeSensitive": status.timeSensitiveSetting == .enabled,
    ]
  }

  func set(_ name: String, enabled: Bool) async throws {
    guard ["haptics", "rest", "bell", "alerts", "sensitive"].contains(name) else { return }
    if name == "alerts", enabled {
      guard try await center.requestAuthorization(options: [.alert, .sound]) else { return }
    }
    defaults.set(enabled, forKey: "feedback." + name)
  }

  func play(_ cue: String, preview: Bool = false) {
    guard UIApplication.shared.applicationState == .active else { return }
    if preview ? cue == "set" : enabled("haptics") {
      switch cue {
      case "set": UIImpactFeedbackGenerator(style: .light).impactOccurred()
      case "finish": UINotificationFeedbackGenerator().notificationOccurred(.success)
      case "rest":
        let tap = UIImpactFeedbackGenerator(style: .soft)
        tap.impactOccurred()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.145) {
          if UIApplication.shared.applicationState == .active { tap.impactOccurred() }
        }
      default: break
      }
    }
    guard enabled(cue) || preview else { return }
    player = sound(cue)
    player?.play()
  }

  private func sound(_ cue: String) -> AVAudioPlayer? {
    guard cue == "rest" || cue == "bell",
          let url = Bundle.main.url(forResource: cue, withExtension: "wav") else { return nil }
    do {
      let audio = AVAudioSession.sharedInstance()
      if cue == "bell" {
        try audio.setCategory(.playback, mode: .default, options: .mixWithOthers)
      } else if (bell?.end ?? .distantPast) <= Date.now {
        try audio.setCategory(.ambient, mode: .default)
      }
      try audio.setActive(true)
      return try AVAudioPlayer(contentsOf: url)
    } catch {
      NSLog("Nitka could not play the workout cue")
      return nil
    }
  }

  func schedule(key: String?, card: WorkoutCard?) async {
    if let key, let card, let end = card.deadline, end > Date.now {
      deadline = (key, end, card.rest == nil ? "bell" : "rest")
    } else {
      deadline = nil
    }
    await updateNotification()
  }

  // On unlock the JS bridge may still be reconciling changes from the Live Activity.
  @objc private func armTimer() {
    timer?.invalidate()
    timer = nil
    if let bell, bell.end > Date.now {
      bell.player.stop()
      self.bell = nil
    }
    guard let deadline, deadline.end > Date.now else { return }
    // Schedule on the audio clock so locking the phone doesn't suspend the bell.
    if deadline.cue == "bell", enabled("bell"), let sound = sound("bell"),
       sound.play(atTime: sound.deviceCurrentTime + max(0, deadline.end.timeIntervalSinceNow)) {
      bell = (deadline.end, sound)
      return
    }
    guard UIApplication.shared.applicationState == .active else { return }
    let timer = Timer(fire: deadline.end, interval: 0, repeats: false) { [weak self] _ in
      MainActor.assumeIsolated { self?.play(deadline.cue) }
    }
    self.timer = timer
    RunLoop.main.add(timer, forMode: .common)
  }

  func updateNotification() async {
    armTimer()
    center.removePendingNotificationRequests(withIdentifiers: [identifier])
    center.removeDeliveredNotifications(withIdentifiers: [identifier])
    guard enabled("alerts"), let (key, end, cue) = deadline, end > Date.now else { return }
    let rest = cue == "rest"
    let settings = await center.notificationSettings()
    guard settings.authorizationStatus == .authorized else { return }
    let content = UNMutableNotificationContent()
    content.title = rest ? "Rest complete" : "Meditation goal reached"
    content.body = rest ? "Ready for your next set." : "Keep going or stop to save your time."
    content.userInfo = ["workout": key, "deadline": Int((end.timeIntervalSince1970 * 1000).rounded())]
    if enabled(cue), settings.soundSetting == .enabled, rest || bell?.end != end {
      content.sound = UNNotificationSound(named: UNNotificationSoundName(cue + ".wav"))
    }
    if rest {
      content.categoryIdentifier = "nitka.rest"
      if enabled("sensitive"), settings.timeSensitiveSetting == .enabled {
        content.interruptionLevel = .timeSensitive
      }
    }
    let interval = end.timeIntervalSinceNow
    guard interval > 0 else { return }
    let trigger = UNTimeIntervalNotificationTrigger(timeInterval: interval, repeats: false)
    do {
      try await center.add(UNNotificationRequest(identifier: identifier, content: content, trigger: trigger))
    } catch {
      NSLog("Nitka could not schedule the workout alert")
    }
  }
}
