import CoreLocation
import MapKit
import SwiftUI

/// The sheet's always-visible top: the count, and the nearest washroom that
/// passes the current filters.
struct PeekHeader: View {
    @Environment(MapStore.self) private var store
    @Environment(LocationStore.self) private var location

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(countText)
                        .font(Theme.font(.headline, weight: .bold))
                        .foregroundStyle(Theme.ink)
                    if let since = store.offlineSince {
                        Label("Offline · updated \(since.formatted(.relative(presentation: .named)))", systemImage: "wifi.slash")
                            .font(Theme.font(.caption))
                            .foregroundStyle(Theme.ink3)
                    } else if !store.allBuildings.isEmpty {
                        Text("\(store.mappedBuildingCount) of \(store.visible.buildings.count) buildings mapped")
                            .font(Theme.font(.caption))
                            .foregroundStyle(Theme.ink3)
                    }
                }
                Spacer()
            }

            if let nearest = store.nearest(from: location.location) {
                Button {
                    store.selectWashroom(nearest.id)
                } label: {
                    HStack(spacing: 10) {
                        Image(systemName: "location.fill")
                            .foregroundStyle(Theme.accent)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(store.filters.hasWashroomFilter ? "Nearest match" : "Nearest washroom")
                                .font(Theme.font(.caption, weight: .semibold))
                                .foregroundStyle(Theme.ink3)
                            Text(nearest.name)
                                .font(Theme.font(.subheadline, weight: .semibold))
                                .foregroundStyle(Theme.ink)
                                .lineLimit(1)
                            Text("\(nearest.buildingCode ?? nearest.buildingName) · Floor \(nearest.floor) · \(store.distance(to: nearest, from: location.location!).walkingLabel)")
                                .font(Theme.font(.caption))
                                .foregroundStyle(Theme.ink2)
                                .lineLimit(1)
                        }
                        Spacer(minLength: 0)
                        RankMedal(rank: nearest.rankLetter, size: 26)
                    }
                    .padding(10)
                    .background(Theme.accentTint, in: RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(.plain)
                .accessibilityHint("Opens this washroom")
            }
        }
    }

    private var countText: String {
        if store.state == .loading && store.payload == nil { return "Loading washrooms…" }
        let n = store.visible.washrooms.count
        let matching = store.filters.hasWashroomFilter || !store.filters.query.isEmpty ? " matching" : ""
        return "\(n)\(matching) washroom\(n == 1 ? "" : "s")"
    }
}

struct WashroomRow: View {
    var washroom: WashroomSummary
    var distance: CLLocationDistance?

    var body: some View {
        HStack(spacing: 12) {
            RankMedal(rank: washroom.rankLetter)
            VStack(alignment: .leading, spacing: 2) {
                Text(washroom.name)
                    .font(Theme.font(.body, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                Text("\(washroom.buildingName) · Floor \(washroom.floor) · \(washroom.genderType.label)")
                    .font(Theme.font(.footnote))
                    .foregroundStyle(Theme.ink3)
            }
            Spacer(minLength: 0)
            if let distance {
                Text(distance.walkingLabel)
                    .font(Theme.font(.footnote, weight: .semibold))
                    .foregroundStyle(Theme.ink2)
                    .monospacedDigit()
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}

struct ResultsList: View {
    @Environment(MapStore.self) private var store
    @Environment(LocationStore.self) private var location

    var body: some View {
        @Bindable var store = store
        Group {
            switch store.state {
            case .loading where store.payload == nil:
                ProgressView("Loading washrooms…")
                    .frame(maxWidth: .infinity, minHeight: 160)
            case let .failed(message) where store.payload == nil:
                ContentUnavailableView {
                    Label("Couldn’t load washrooms", systemImage: "wifi.exclamationmark")
                } description: {
                    Text(message)
                } actions: {
                    Button("Try again") { Task { await store.load() } }
                        .buttonStyle(.borderedProminent)
                }
            default:
                if store.visible.washrooms.isEmpty {
                    ContentUnavailableView {
                        Label("No matching washrooms", systemImage: "mappin.slash")
                    } description: {
                        Text("No mapped washrooms match these filters.")
                    } actions: {
                        Button("Clear search and filters") { store.filters = Filters() }
                    }
                } else {
                    VStack(alignment: .leading, spacing: 0) {
                        Picker("Sort", selection: $store.sort) {
                            ForEach(MapStore.Sort.allCases) { Text($0.rawValue).tag($0) }
                        }
                        .pickerStyle(.segmented)
                        .padding(.bottom, 8)

                        if store.sort == .nearest && location.location == nil {
                            Text(location.isDenied
                                 ? "Location is off, so this is sorted by rank. Allow location in Settings to sort by distance."
                                 : "Finding your location… sorted by rank until then.")
                                .font(Theme.font(.caption))
                                .foregroundStyle(Theme.ink3)
                                .padding(.bottom, 6)
                        }

                        LazyVStack(spacing: 0) {
                            ForEach(store.sortedWashrooms(from: location.location)) { washroom in
                                Button {
                                    store.selectWashroom(washroom.id)
                                } label: {
                                    WashroomRow(
                                        washroom: washroom,
                                        distance: location.location.map { store.distance(to: washroom, from: $0) },
                                    )
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                                Divider()
                            }
                        }
                    }
                }
            }
        }
    }
}

/// An opened building: its washrooms grouped by floor.
struct BuildingView: View {
    @Environment(MapStore.self) private var store
    var building: BuildingSummary

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("Building")
                    .font(Theme.font(.subheadline, weight: .semibold))
                    .foregroundStyle(Theme.ink3)
                Spacer()
                Button {
                    store.clearSelection()
                } label: {
                    Image(systemName: "xmark").font(.body.weight(.semibold))
                        .frame(width: 44, height: 44)
                }
                .accessibilityLabel("Close building")
                .foregroundStyle(Theme.ink2)
            }

            Text(building.name)
                .font(Theme.font(.title2, weight: .bold))
                .foregroundStyle(Theme.ink)
                .accessibilityAddTraits(.isHeader)

            FlowChips {
                if let code = building.code { MetaChip(text: code) }
                MetaChip(text: "\(building.washroomCount) washroom\(building.washroomCount == 1 ? "" : "s")")
                if let hours = building.hours { MetaChip(systemImage: "clock", text: hours) }
            }

            HStack {
                Text("Step-free building access").font(Theme.font(.subheadline)).foregroundStyle(Theme.ink2)
                Spacer()
                FactBadge(state: building.stepFreeAccess)
            }
            .padding(12)
            .background(Theme.surface2, in: RoundedRectangle(cornerRadius: 10))
            .accessibilityElement(children: .combine)

            WalkThereButton(name: building.name, latitude: building.centroidLat, longitude: building.centroidLng)

            let washrooms = store.visible.washrooms.filter { $0.buildingId == building.id }
            if building.washroomCount == 0 {
                Text("No washrooms are mapped in this building yet.")
                    .font(Theme.font(.subheadline)).foregroundStyle(Theme.ink2)
            } else if washrooms.isEmpty {
                Text("All \(building.washroomCount) washrooms here are hidden by your current filters.")
                    .font(Theme.font(.subheadline)).foregroundStyle(Theme.ink2)
            } else {
                ForEach(floors(washrooms), id: \.floor) { group in
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Floor \(group.floor)")
                            .font(Theme.font(.footnote, weight: .semibold))
                            .foregroundStyle(Theme.ink3)
                            .accessibilityAddTraits(.isHeader)
                        ForEach(group.washrooms) { washroom in
                            Button { store.selectWashroom(washroom.id) } label: {
                                WashroomRow(washroom: washroom, distance: nil).contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }
        }
    }

    /// Numbered floors descend; anything else (Ground, B1 handled as basement) follows.
    private func floors(_ washrooms: [WashroomSummary]) -> [(floor: String, washrooms: [WashroomSummary])] {
        let grouped = Dictionary(grouping: washrooms, by: \.floor)
        func rank(_ floor: String) -> (Int, Double, String) {
            let trimmed = floor.trimmingCharacters(in: .whitespaces)
            if trimmed.lowercased().hasPrefix("b"), let n = Double(trimmed.dropFirst()) { return (0, n, trimmed) }
            if let n = Double(trimmed) { return (0, -n, trimmed) }
            return (1, 0, trimmed.lowercased())
        }
        return grouped.keys.sorted { rank($0) < rank($1) }.map { ($0, grouped[$0]!) }
    }
}

/// Walking directions in Apple Maps; the app covers the indoor part.
struct WalkThereButton: View {
    var name: String
    var latitude: Double
    var longitude: Double

    var body: some View {
        Button {
            let coordinate = CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
            let item: MKMapItem
            if #available(iOS 26, *) {
                item = MKMapItem(location: CLLocation(latitude: latitude, longitude: longitude), address: nil)
            } else {
                item = MKMapItem(placemark: MKPlacemark(coordinate: coordinate))
            }
            item.name = name
            item.openInMaps(launchOptions: [MKLaunchOptionsDirectionsModeKey: MKLaunchOptionsDirectionsModeWalking])
        } label: {
            Label("Walk there", systemImage: "figure.walk")
                .font(Theme.font(.body, weight: .semibold))
                .frame(maxWidth: .infinity, minHeight: 44)
        }
        .buttonStyle(.bordered)
        .tint(Theme.accent)
        .accessibilityHint("Opens walking directions in Apple Maps")
    }
}

/// Chips that wrap onto new lines.
struct FlowChips<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        FlowLayout(spacing: 6) { content }
    }
}

struct FlowLayout: Layout {
    var spacing: CGFloat = 6

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(proposal.width ?? .infinity, subviews)
        return CGSize(width: proposal.width ?? rows.width, height: rows.height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, rowHeight: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x + size.width > bounds.maxX, x > bounds.minX {
                x = bounds.minX
                y += rowHeight + spacing
                rowHeight = 0
            }
            view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
        }
    }

    private func arrange(_ width: CGFloat, _ subviews: Subviews) -> (width: CGFloat, height: CGFloat) {
        var x: CGFloat = 0, y: CGFloat = 0, rowHeight: CGFloat = 0, maxX: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x + size.width > width, x > 0 {
                x = 0
                y += rowHeight + spacing
                rowHeight = 0
            }
            x += size.width + spacing
            maxX = max(maxX, x)
            rowHeight = max(rowHeight, size.height)
        }
        return (maxX, y + rowHeight)
    }
}
