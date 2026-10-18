import SwiftUI

/// Rank medal: filled and lettered when ranked, a hollow ring with a dash when
/// not. The letter always carries the meaning; colour only reinforces it.
struct RankMedal: View {
    var rank: RankLetter?
    var size: CGFloat = 28

    var body: some View {
        Group {
            if let rank {
                Text(rank.rawValue)
                    .font(.system(size: size * 0.45, weight: .heavy))
                    .foregroundStyle(Theme.rankInk)
                    .frame(width: size, height: size)
                    .background(Theme.rankColor(rank), in: Circle())
                    .overlay {
                        if rank == .S {
                            Circle().strokeBorder(.white, lineWidth: 2).padding(-2)
                            Circle().strokeBorder(Theme.rankColor(.S), lineWidth: 1.5).padding(-4)
                        }
                    }
            } else {
                Text("–")
                    .font(.system(size: size * 0.45, weight: .bold))
                    .foregroundStyle(Theme.ink3)
                    .frame(width: size, height: size)
                    .background(.white, in: Circle())
                    .overlay(Circle().strokeBorder(Theme.lineStrong, lineWidth: 1.5))
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(rank.map { "Rank \($0.rawValue)" } ?? "Not yet ranked")
    }
}

/// An accessibility fact's state as an icon and a word, never a rank colour.
struct FactBadge: View {
    var state: FactState

    var body: some View {
        Label {
            Text(state == .yes ? "Yes" : state == .no ? "No" : "Unknown")
        } icon: {
            Image(systemName: state == .yes ? "checkmark" : state == .no ? "xmark" : "questionmark.circle")
                .foregroundStyle(state == .yes ? Theme.accent : state == .no ? Theme.ink : Theme.ink3)
        }
        .font(Theme.font(.subheadline, weight: state == .unknown ? .regular : .semibold))
        .foregroundStyle(state == .unknown ? Theme.ink3 : Theme.ink)
    }
}

struct MetaChip: View {
    var systemImage: String?
    var text: String

    var body: some View {
        HStack(spacing: 5) {
            if let systemImage {
                Image(systemName: systemImage).imageScale(.small)
            }
            Text(text)
        }
        .font(Theme.font(.footnote))
        .foregroundStyle(Theme.ink2)
        .padding(.horizontal, 10)
        .padding(.vertical, 5)
        .background(Theme.surface2, in: Capsule())
        .overlay(Capsule().strokeBorder(Theme.line))
    }
}

/// Filter chips in the web's order: rank and room menus, then the facts, then Clear.
struct FilterChips: View {
    @Binding var filters: Filters

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                Menu {
                    Picker("Community rank", selection: $filters.rank) {
                        Text("Any rank").tag(RankLetter?.none)
                        ForEach(RankLetter.allCases, id: \.self) { Text("\($0.rawValue) rank").tag(Optional($0)) }
                    }
                } label: {
                    chipLabel(filters.rank.map { "\($0.rawValue) rank" } ?? "Any rank", on: filters.rank != nil, menu: true)
                }
                .accessibilityLabel("Community rank, \(filters.rank.map { $0.rawValue } ?? "any")")

                Menu {
                    Picker("Room type", selection: $filters.genderType) {
                        Text("Any room").tag(GenderType?.none)
                        ForEach([GenderType.allGender, .private, .womens, .mens], id: \.self) { Text($0.shortLabel).tag(Optional($0)) }
                    }
                } label: {
                    chipLabel(filters.genderType?.shortLabel ?? "Any room", on: filters.genderType != nil, menu: true)
                }
                .accessibilityLabel("Room type, \(filters.genderType?.shortLabel ?? "any")")

                ForEach(Filters.factToggles, id: \.label) { toggle in
                    Button {
                        filters[keyPath: toggle.key].toggle()
                        UISelectionFeedbackGenerator().selectionChanged()
                    } label: {
                        chipLabel(toggle.label, on: filters[keyPath: toggle.key], menu: false)
                    }
                    .accessibilityAddTraits(filters[keyPath: toggle.key] ? .isSelected : [])
                }

                if filters.activeCount > 0 {
                    Button {
                        filters.clearRefinements()
                    } label: {
                        Label("Clear\(filters.activeCount > 1 ? " (\(filters.activeCount))" : "")", systemImage: "xmark")
                            .font(Theme.font(.subheadline, weight: .semibold))
                            .foregroundStyle(Theme.ink2)
                            .padding(.horizontal, 12)
                            .frame(minHeight: 36)
                            .overlay(Capsule().strokeBorder(Theme.lineStrong, style: StrokeStyle(lineWidth: 1, dash: [3, 3])))
                    }
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 2)
        }
    }

    private func chipLabel(_ text: String, on: Bool, menu: Bool) -> some View {
        HStack(spacing: 4) {
            if on && !menu {
                Image(systemName: "checkmark").font(.footnote.weight(.bold)).foregroundStyle(Theme.accent)
                    .transition(.scale.combined(with: .opacity))
            }
            Text(text)
            if menu {
                Image(systemName: "chevron.down").font(.caption2.weight(.bold))
            }
        }
        .font(Theme.font(.subheadline, weight: .semibold))
        .foregroundStyle(on ? Theme.ink : Theme.ink2)
        .padding(.horizontal, 12)
        .frame(minHeight: 36)
        .background(on ? Theme.accent.opacity(0.12) : Color.white.opacity(0.95), in: Capsule())
        .overlay(Capsule().strokeBorder(on ? Theme.accent : Theme.line, lineWidth: 1))
        .shadow(color: .black.opacity(0.06), radius: 4, y: 2)
        .animation(.easeOut(duration: 0.15), value: on)
    }
}
