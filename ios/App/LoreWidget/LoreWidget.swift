import WidgetKit
import SwiftUI

// Lore goals widget: shows goals with a deadline and how much time is left.
// The app writes the goals into the shared App Group (see LoreWidgetPlugin.swift).

let loreAppGroup = "group.com.lorelife.app"
let loreAccent = Color(red: 0x8e / 255.0, green: 0x5f / 255.0, blue: 0x8a / 255.0)
let loreBackground = Color(red: 0xe9 / 255.0, green: 0xdb / 255.0, blue: 0xe7 / 255.0)

struct LoreGoal: Codable, Identifiable {
    let id: String
    let title: String
    let deadline: String?   // YYYY-MM-DD
    let progress: Int?
    let workTime: String?   // HH:MM

    /// End of the deadline day, in the phone's time zone.
    var dueDate: Date? {
        guard let deadline, deadline.count == 10 else { return nil }
        let parts = deadline.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        var c = DateComponents()
        c.year = parts[0]; c.month = parts[1]; c.day = parts[2]
        c.hour = 23; c.minute = 59
        return Calendar.current.date(from: c)
    }
}

struct LoreGoalsData: Codable {
    let goals: [LoreGoal]
    let lang: String?
}

func loadGoalsData() -> LoreGoalsData {
    guard
        let defaults = UserDefaults(suiteName: loreAppGroup),
        let json = defaults.string(forKey: "goals"),
        let data = json.data(using: .utf8),
        let decoded = try? JSONDecoder().decode(LoreGoalsData.self, from: data)
    else { return LoreGoalsData(goals: [], lang: "ar") }
    return decoded
}

struct GoalsEntry: TimelineEntry {
    let date: Date
    let goals: [LoreGoal]
    let arabic: Bool
}

struct GoalsProvider: TimelineProvider {
    func placeholder(in context: Context) -> GoalsEntry {
        GoalsEntry(date: Date(), goals: [
            LoreGoal(id: "1", title: "هدفي", deadline: nil, progress: 40, workTime: "18:00")
        ], arabic: true)
    }

    func getSnapshot(in context: Context, completion: @escaping (GoalsEntry) -> Void) {
        completion(makeEntry())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<GoalsEntry>) -> Void) {
        // Countdowns update by themselves; refresh the list every hour.
        let next = Calendar.current.date(byAdding: .hour, value: 1, to: Date()) ?? Date().addingTimeInterval(3600)
        completion(Timeline(entries: [makeEntry()], policy: .after(next)))
    }

    private func makeEntry() -> GoalsEntry {
        let data = loadGoalsData()
        let now = Date()
        let open = data.goals
            .filter { ($0.progress ?? 0) < 100 }
            .filter { goal in
                guard let due = goal.dueDate else { return true }
                return due > now
            }
            .sorted { a, b in
                switch (a.dueDate, b.dueDate) {
                case let (x?, y?): return x < y
                case (_?, nil): return true
                case (nil, _?): return false
                default: return a.title < b.title
                }
            }
        return GoalsEntry(date: now, goals: open, arabic: (data.lang ?? "ar") == "ar")
    }
}

struct GoalRow: View {
    let goal: LoreGoal
    let arabic: Bool
    var compact = false

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(goal.title)
                .font(compact ? .caption.bold() : .subheadline.bold())
                .lineLimit(1)
            if let due = goal.dueDate {
                HStack(spacing: 3) {
                    Image(systemName: "hourglass")
                    Text(due, style: .relative)
                }
                .font(.caption2)
                .foregroundColor(loreAccent)
                .lineLimit(1)
            }
            if let work = goal.workTime, !work.isEmpty, !compact {
                HStack(spacing: 3) {
                    Image(systemName: "sun.max")
                    Text(work)
                }
                .font(.caption2)
                .foregroundColor(.secondary)
            }
            ProgressView(value: Double(min(max(goal.progress ?? 0, 0), 100)), total: 100)
                .tint(loreAccent)
        }
    }
}

struct LoreGoalsWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: GoalsEntry

    var emptyText: String { entry.arabic ? "ما عندك أهداف مفتوحة" : "No open goals" }
    var heading: String { entry.arabic ? "أهداف" : "Goals" }

    var body: some View {
        switch family {
        case .accessoryInline:
            if let g = entry.goals.first, let due = g.dueDate {
                Text("\(g.title) · \(due, style: .relative)")
            } else {
                Text(entry.goals.first?.title ?? emptyText)
            }
        case .accessoryRectangular:
            if let g = entry.goals.first {
                VStack(alignment: .leading, spacing: 1) {
                    Text(g.title).font(.headline).lineLimit(1)
                    if let due = g.dueDate { Text(due, style: .relative).font(.caption) }
                    ProgressView(value: Double(g.progress ?? 0), total: 100)
                }
            } else {
                Text(emptyText).font(.caption)
            }
        case .systemSmall:
            VStack(alignment: .leading, spacing: 6) {
                Text("Lore").font(.caption.bold()).foregroundColor(loreAccent)
                if let g = entry.goals.first {
                    GoalRow(goal: g, arabic: entry.arabic)
                } else {
                    Text(emptyText).font(.caption).foregroundColor(.secondary)
                }
                Spacer(minLength: 0)
            }
        default:
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(heading).font(.caption.bold()).foregroundColor(loreAccent)
                    Spacer()
                    Text("Lore").font(.caption2).foregroundColor(.secondary)
                }
                if entry.goals.isEmpty {
                    Text(emptyText).font(.caption).foregroundColor(.secondary)
                } else {
                    ForEach(entry.goals.prefix(family == .systemLarge ? 5 : 2)) { g in
                        GoalRow(goal: g, arabic: entry.arabic, compact: true)
                    }
                }
                Spacer(minLength: 0)
            }
        }
    }
}

extension View {
    @ViewBuilder
    func loreWidgetBackground() -> some View {
        if #available(iOS 17.0, *) {
            containerBackground(for: .widget) {
                LinearGradient(colors: [loreBackground, .white], startPoint: .topLeading, endPoint: .bottomTrailing)
            }
        } else {
            padding()
                .background(LinearGradient(colors: [loreBackground, .white], startPoint: .topLeading, endPoint: .bottomTrailing))
        }
    }
}

struct LoreGoalsWidget: Widget {
    let kind = "LoreGoalsWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: GoalsProvider()) { entry in
            LoreGoalsWidgetView(entry: entry)
                .environment(\.layoutDirection, entry.arabic ? .rightToLeft : .leftToRight)
                .loreWidgetBackground()
                .widgetURL(URL(string: "lore://goals"))
        }
        .configurationDisplayName("Lore")
        .description("أهدافك والوقت الباقي عليها")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular, .accessoryInline])
    }
}

@main
struct LoreWidgetBundle: WidgetBundle {
    var body: some Widget {
        LoreGoalsWidget()
    }
}
