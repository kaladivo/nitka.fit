import AVFoundation
import UIKit
import UserNotifications

@MainActor
final class Feedback: NSObject, AVAudioPlayerDelegate {
  static let shared = Feedback()
  private let center = UNUserNotificationCenter.current()
  private let defaults = UserDefaults.standard
  private let identifier = "nitka.timer"
  private var deadline: (key: String, end: Date, cue: String)?
  private var timer: Timer?
  private var player: AVAudioPlayer?
  private var bell: (end: Date, player: AVAudioPlayer)?
  private var interrupted = false

  private override init() {
    super.init()
    defaults.register(defaults: ["feedback.haptics": true, "feedback.rest": true, "feedback.bell": true])
    let notifications = NotificationCenter.default
    notifications.addObserver(self, selector: #selector(suspend), name: UIApplication.didEnterBackgroundNotification, object: nil)
    for event in [UIApplication.didBecomeActiveNotification, AVAudioSession.interruptionNotification,
                  AVAudioSession.mediaServicesWereResetNotification] {
      notifications.addObserver(self, selector: #selector(audioChanged), name: event, object: nil)
    }
  }

  @objc private func audioChanged(_ event: Notification) {
    interrupted = event.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue
    if interrupted || event.name == AVAudioSession.mediaServicesWereResetNotification {
      player?.stop()
      player = nil
      bell?.player.stop()
      bell = nil
    }
    guard let deadline, deadline.end > Date.now else { return }
    // Keep the notification sound in sync if playback is interrupted or can't resume.
    Task { await WorkoutStore.shared.refreshFeedback() }
  }

  @objc private func suspend() {
    timer?.invalidate()
    timer = nil
    if let player {
      player.stop()
      release(player)
    }
  }

  func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
    release(player)
  }

  private func release(_ sound: AVAudioPlayer) {
    if player === sound { player = nil }
    if bell?.player === sound { bell = nil }
    if player == nil && bell == nil {
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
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

  // Reaching a hold target sounds like the end of a rest and shares its preference.
  private func tone(_ cue: String) -> String { cue == "hold" ? "rest" : cue }

  func play(_ cue: String, preview: Bool = false) {
    guard UIApplication.shared.applicationState == .active else { return }
    if preview ? cue == "set" : enabled("haptics") {
      switch cue {
      case "set": UIImpactFeedbackGenerator(style: .light).impactOccurred()
      case "finish": UINotificationFeedbackGenerator().notificationOccurred(.success)
      case "rest", "hold":
        let tap = UIImpactFeedbackGenerator(style: .soft)
        tap.impactOccurred()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.145) {
          if UIApplication.shared.applicationState == .active { tap.impactOccurred() }
        }
      default: break
      }
    }
    let tone = tone(cue)
    guard enabled(tone) || preview, let sound = sound(tone) else { return }
    player?.stop()
    player = sound
    if !sound.play() { release(sound) }
  }

  private func sound(_ cue: String) -> AVAudioPlayer? {
    guard !interrupted, cue == "rest" || cue == "bell",
          let url = Bundle.main.url(forResource: cue, withExtension: "wav") else { return nil }
    do {
      let sound = try AVAudioPlayer(contentsOf: url)
      sound.delegate = self
      let audio = AVAudioSession.sharedInstance()
      if cue == "bell" {
        try audio.setCategory(.playback, mode: .default, options: .mixWithOthers)
      } else if (bell?.end ?? .distantPast) <= Date.now {
        try audio.setCategory(.ambient, mode: .default)
      }
      try audio.setActive(true)
      return sound
    } catch {
      NSLog("Nitka could not play the workout cue")
      return nil
    }
  }

  func schedule(key: String?, card: WorkoutCard?) async {
    if let key, let card, let end = card.deadline, end > Date.now {
      deadline = (key, end, card.rest != nil ? "rest" : card.holdStart != nil ? "hold" : "bell")
    } else {
      deadline = nil
    }
    await updateNotification()
  }

  // On unlock the JS bridge may still be reconciling changes from the Live Activity.
  private func armTimer() {
    timer?.invalidate()
    timer = nil
    if let bell, bell.end > Date.now {
      if bell.end == deadline?.end, deadline?.cue == "bell", enabled("bell"), bell.player.isPlaying { return }
      bell.player.stop()
      release(bell.player)
    }
    guard let deadline, deadline.end > Date.now, !interrupted || deadline.cue != "bell" else { return }
    // Schedule on the audio clock so locking the phone doesn't suspend the bell.
    if deadline.cue == "bell", enabled("bell"), let sound = sound("bell") {
      if sound.play(atTime: sound.deviceCurrentTime + max(0, deadline.end.timeIntervalSinceNow)) {
        bell = (deadline.end, sound)
        return
      }
      release(sound)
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
    let bellCue = cue == "bell"
    let settings = await center.notificationSettings()
    guard settings.authorizationStatus == .authorized else { return }
    let content = UNMutableNotificationContent()
    switch cue {
    case "rest":
      content.title = "Rest complete"
      content.body = "Ready for your next set."
    case "hold":
      content.title = "Hold target reached"
      content.body = "Stop the timer to log your set."
    default:
      content.title = "Meditation goal reached"
      content.body = "Keep going or stop to save your time."
    }
    content.userInfo = ["workout": key, "deadline": Int((end.timeIntervalSince1970 * 1000).rounded())]
    if enabled(tone(cue)), settings.soundSetting == .enabled, !bellCue || bell?.end != end {
      content.sound = UNNotificationSound(named: UNNotificationSoundName(tone(cue) + ".wav"))
    }
    if cue == "rest" {
      content.categoryIdentifier = "nitka.rest"
      if enabled("sensitive"), settings.timeSensitiveSetting == .enabled {
        content.interruptionLevel = .timeSensitive
      }
    }
    let interval = end.timeIntervalSinceNow
    guard interval > 0 else { return }
    let bellFallback = bellCue && content.sound != nil
    if bellFallback {
      content.categoryIdentifier = "nitka.bellFallback"
      timer?.invalidate()
      timer = nil
    }
    let trigger = UNTimeIntervalNotificationTrigger(timeInterval: interval, repeats: false)
    do {
      try await center.add(UNNotificationRequest(identifier: identifier, content: content, trigger: trigger))
    } catch {
      if bellFallback { armTimer() }
      NSLog("Nitka could not schedule the workout alert")
    }
  }
}
