import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

// LiveActivityIntent performs the action in the app process.
extension WorkoutControl {
  func perform() async throws -> some IntentResult { .result() }
}

private let signal = Color(red: 1, green: 0.36, blue: 0.2)

private struct Split: View {
  var body: some View {
    Canvas { context, size in
      let scale = size.width / 110
      context.scaleBy(x: scale, y: scale)
      var path = Path()
      for (x, y, endX, endY) in [(12, 77, 32, 35), (33, 98, 77, 12), (76, 77, 98, 35)] {
        path.move(to: CGPoint(x: x, y: y))
        path.addLine(to: CGPoint(x: endX, y: endY))
      }
      context.stroke(path, with: .color(signal), style: StrokeStyle(lineWidth: 23, lineCap: .round))
    }.frame(width: 19, height: 19).widgetAccentable()
  }
}

private struct Reading {
  let context: ActivityViewContext<Workout>
  var card: WorkoutCard { context.state.card }
  var notice: String? { context.state.notice }
  var rest: Bool { card.rest != nil && (card.paused || !context.isStale) }
  var reached: Bool {
    guard let duration = card.duration else { return false }
    return card.paused ? card.clock >= duration * 1000 : context.isStale
  }
  var hold: Date? { notice == nil ? card.holdStart : nil }
  var timing: Bool { rest || hold != nil || card.kind != "strength" }
  var label: String {
    if notice != nil { return "Nitka" }
    if card.paused { return card.kind == "strength" ? "Paused" : card.title + " · Paused" }
    if rest { return "Rest" }
    if hold != nil { return card.title }
    if card.done { return "Strength" }
    return card.kind == "strength" ? card.detail ?? "Strength" : card.title
  }

  func time(_ seconds: Int) -> String {
    Duration.seconds(seconds).formatted(.time(pattern: seconds >= 3600 ? .hourMinuteSecond : .minuteSecond))
  }

  @ViewBuilder func timer(_ target: Double? = nil) -> some View {
    if card.paused {
      let elapsed = Int(card.clock / 1000)
      let seconds = target.map { max(0, Int($0) - elapsed) } ?? elapsed
      Text(time(seconds))
    } else if let target, target > 0 {
      Text(timerInterval: card.start...card.start.addingTimeInterval(target), countsDown: true)
    } else {
      Text(card.start, style: .timer)
    }
  }

  @ViewBuilder var metric: some View {
    if notice != nil { Image(systemName: "exclamationmark.circle") }
    else if card.paused { Image(systemName: "pause.fill") }
    else if rest { timer(card.rest) }
    else if let hold { Text(hold, style: .timer) }
    else if card.done || reached { Image(systemName: "checkmark") }
    else if card.kind == "strength" { Text(card.progress ?? "–") }
    else { timer(card.duration) }
  }

  @ViewBuilder var headline: some View {
    if let notice { Text(notice) }
    else if rest { timer(card.rest) }
    else if let hold { Text(hold, style: .timer) }
    else if card.kind == "strength" { Text(card.title) }
    else { timer(reached ? nil : card.duration) }
  }

  var caption: String? {
    if notice != nil { return nil }
    if rest { return ["Next · " + card.title, card.set].compactMap { $0 }.joined(separator: "\n") }
    if hold != nil { return card.holdTarget.map { "Target " + time(Int($0)) } }
    if reached { return "Goal reached" }
    if card.duration != nil { return "Remaining" }
    if card.kind == "strength" { return card.paused ? card.detail : card.set }
    return card.detail ?? "Elapsed"
  }

  func url(_ finish: Bool = false) -> URL {
    URL(string: "nitka://workout/" + context.attributes.key + (finish ? "/finish" : ""))!
  }
}

private struct Controls: View {
  let reading: Reading
  var card: WorkoutCard { reading.card }

  func control(_ action: String, _ text: String, _ symbol: String, primary: Bool = false) -> some View {
    Button(intent: WorkoutControl(action, reading.context.state.revision)) {
      HStack(spacing: 5) {
        if !symbol.isEmpty { Image(systemName: symbol) }
        if !text.isEmpty { Text(text).minimumScaleFactor(0.75) }
      }.padding(.horizontal, text.isEmpty ? 0 : 7).frame(maxWidth: .infinity, minHeight: 44)
        .foregroundStyle(primary ? .black : .white)
        .background(primary ? signal : .white.opacity(0.14), in: Capsule())
    }
    .buttonStyle(.plain)
  }

  func link(_ text: String, finish: Bool = false) -> some View {
    Link(destination: reading.url(finish)) {
      HStack(spacing: 5) { Text(text); Image(systemName: "arrow.up.right") }
        .foregroundStyle(.white).padding(.horizontal, 8).frame(maxWidth: .infinity, minHeight: 44)
        .background(.white.opacity(0.14), in: Capsule())
    }
  }

  var body: some View {
    VStack(spacing: 7) {
      HStack {
        reading.headline.font(.system(size: 32, weight: .bold).width(.condensed))
          .minimumScaleFactor(0.58)
          .frame(maxWidth: reading.timing ? 128 : nil, alignment: .leading)
        if let caption = reading.caption, reading.timing || card.paused {
          Text(caption).font(.subheadline).foregroundStyle(.white.opacity(0.78)).minimumScaleFactor(0.74).lineLimit(2)
        }
        Spacer(minLength: 0)
        if card.kind == "strength" && !card.paused && !card.done && reading.notice == nil {
          control("pause", "", "pause.fill").frame(width: 44).accessibilityLabel("Pause")
        }
      }.frame(height: 44)
      HStack(spacing: 7) {
        if reading.notice != nil {
          link("Open Nitka")
        } else if card.paused {
          control("resume", "Resume", "play.fill", primary: true)
          link("Finish", finish: true)
        } else if card.kind == "strength" {
          if card.undo && reading.hold == nil { control("undo", "Undo", "arrow.uturn.backward").frame(width: 90) }
          if reading.rest {
            control("extend", "+15s", "").accessibilityLabel("Add 15 seconds")
            control("skip", "Skip rest", "forward.end.fill")
          } else if card.done {
            link("Open to finish", finish: true)
          } else if card.set != nil, reading.hold != nil {
            control("stop", "Stop and log", "stop.fill", primary: true)
          } else if let set = card.set, card.timed == true {
            control("start", "Start " + set, "play.fill", primary: true)
          } else if let set = card.set {
            control("log", "Log " + set, "checkmark", primary: true)
          } else {
            link("Open Nitka")
          }
        } else if reading.reached {
          link("Open to finish", finish: true)
        } else {
          control("pause", "Pause", "pause.fill", primary: card.kind != "meditation")
          link("Finish", finish: true)
        }
      }
    }.font(.subheadline.weight(.semibold)).lineLimit(1).monospacedDigit().foregroundStyle(.white)
  }
}

private struct LockCard: View {
  let reading: Reading
  var body: some View {
    VStack(spacing: 5) {
      HStack {
        Split()
        Text(reading.label.uppercased()).lineLimit(1).minimumScaleFactor(0.8)
        Spacer()
        if reading.card.kind == "strength" {
          reading.timer().multilineTextAlignment(.trailing).frame(width: 80)
        }
      }.font(.system(.caption, design: .monospaced))
      Controls(reading: reading)
    }.padding(14).foregroundStyle(.white)
      .activityBackgroundTint(Color(white: 0.105))
      .activitySystemActionForegroundColor(.white)
  }
}

private struct AdaptiveCard: View {
  @Environment(\.activityFamily) var family
  let reading: Reading
  var body: some View {
    if family == .small {
      VStack(alignment: .leading, spacing: 2) {
        HStack { Split(); Text(reading.label).font(.caption) }
        reading.headline.font(.headline.bold()).monospacedDigit()
        if let caption = reading.caption { Text(caption).font(.caption).foregroundStyle(.secondary) }
      }.lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth: .infinity, alignment: .leading)
    } else { LockCard(reading: reading) }
  }
}

@main
struct NitkaLive: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: Workout.self) { context in
      let reading = Reading(context: context)
      AdaptiveCard(reading: reading).widgetURL(reading.url())
    } dynamicIsland: { context in
      let reading = Reading(context: context)
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          HStack(spacing: 5) { Split(); Text(reading.label).font(.caption.bold()).lineLimit(1).minimumScaleFactor(0.68) }.padding(.leading, 5)
        }
        DynamicIslandExpandedRegion(.trailing) {
          if reading.card.kind == "strength" {
            reading.timer().font(.caption.monospacedDigit()).multilineTextAlignment(.trailing).frame(width: 68).padding(.trailing, 10)
          }
        }
        DynamicIslandExpandedRegion(.bottom) { Controls(reading: reading) }
      } compactLeading: { Split() }
        compactTrailing: {
          reading.metric.monospacedDigit().font(.caption.bold()).frame(width: 49)
            .lineLimit(1).minimumScaleFactor(0.68).multilineTextAlignment(.trailing)
        } minimal: { Split() }
        .widgetURL(reading.url())
    }.supplementalActivityFamilies([.small, .medium])
  }
}
