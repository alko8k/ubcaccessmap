import SwiftUI

struct WashroomDetailView: View {
    @Environment(MapStore.self) private var store
    @Environment(AuthStore.self) private var auth
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var washroomId: String
    var onNeedSignIn: () -> Void

    @State private var detail: WashroomDetail?
    @State private var loadError: String?
    @State private var offlineCopy = false

    @State private var rating = UpsertRatingInput()
    @State private var saving = false
    @State private var saved = false
    @State private var voteError: String?
    /// Bumped when a vote lands, which replays the medal's settle-in animation.
    @State private var pulseCount = 0

    @State private var reportType: ReportType = .incorrectAccess
    @State private var reportMessage = ""
    @State private var reportSent = false
    @State private var reportError: String?

    private let api = APIClient()
    private let cache = OfflineCache()

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            header

            if let detail {
                content(detail)
            } else if let loadError {
                VStack(alignment: .leading, spacing: 8) {
                    Text(loadError).font(Theme.font(.subheadline)).foregroundStyle(Theme.ink)
                    Button("Try again") { Task { await load() } }.buttonStyle(.bordered)
                }
            } else {
                ProgressView().frame(maxWidth: .infinity, minHeight: 120)
            }
        }
        .task(id: washroomId) { await load() }
    }

    // MARK: Sections

    private var header: some View {
        HStack {
            Button {
                store.closeWashroom()
            } label: {
                Label(detail?.buildingCode ?? detail?.buildingName ?? "Building", systemImage: "chevron.left")
                    .font(Theme.font(.subheadline, weight: .semibold))
                    .frame(minHeight: 44)
            }
            .accessibilityLabel("Back to \(detail?.buildingCode ?? detail?.buildingName ?? "building")")
            .foregroundStyle(Theme.ink2)
            Spacer()
            Button {
                store.clearSelection()
            } label: {
                Image(systemName: "xmark").font(.body.weight(.semibold)).frame(width: 44, height: 44)
            }
            .accessibilityLabel("Close details")
            .foregroundStyle(Theme.ink2)
        }
    }

    @ViewBuilder
    private func content(_ detail: WashroomDetail) -> some View {
        Text(detail.name)
            .font(Theme.font(.title2, weight: .bold))
            .foregroundStyle(Theme.ink)
            .accessibilityAddTraits(.isHeader)

        FlowChips {
            MetaChip(systemImage: "square.stack.3d.up", text: "Floor \(detail.floor)")
            MetaChip(systemImage: "person.2", text: detail.genderType.label)
            if let hours = detail.hours { MetaChip(systemImage: "clock", text: hours) }
        }

        if !detail.directions.isEmpty {
            Text(detail.directions).font(Theme.font(.body)).foregroundStyle(Theme.ink2)
        }

        if offlineCopy {
            Label("Showing the last saved copy. You're offline.", systemImage: "wifi.slash")
                .font(Theme.font(.caption)).foregroundStyle(Theme.ink3)
        }

        WalkThereButton(name: "\(detail.buildingName), floor \(detail.floor)", latitude: detail.latitude, longitude: detail.longitude)

        rankCard(detail)

        section("Accessibility facts", systemImage: "checkmark.shield") {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 8)], spacing: 8) {
                ForEach(AccessibilityKey.allCases, id: \.self) { key in
                    FactTile(label: key.label, state: detail.attributes.first { $0.key == key.rawValue }?.value ?? .unknown)
                }
            }
            Text("Source: \(detail.attributeSource ?? "not recorded"). Unknown means it hasn’t been confirmed yet.")
                .font(Theme.font(.caption)).foregroundStyle(Theme.ink3)
        }

        voteSection(detail)
        reportSection
    }

    private func rankCard(_ detail: WashroomDetail) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 14) {
                RankMedal(rank: detail.rankLetter, size: 52)
                    .keyframeAnimator(initialValue: 1.0, trigger: pulseCount) { medal, scale in
                        medal.scaleEffect(scale)
                    } keyframes: { _ in
                        // Under Reduce Motion both keyframes are 1, so nothing moves.
                        KeyframeTrack(\.self) {
                            CubicKeyframe(reduceMotion ? 1.0 : 0.82, duration: 0.01)
                            SpringKeyframe(1.0, duration: 0.5, spring: .bouncy)
                        }
                    }
                VStack(alignment: .leading, spacing: 2) {
                    Text("Community rank").font(Theme.font(.headline, weight: .semibold)).foregroundStyle(Theme.ink)
                    Text(detail.voteCount == 0 ? "No votes yet" : "\(detail.voteCount) vote\(detail.voteCount == 1 ? "" : "s") · \(detail.confidence) confidence")
                        .font(Theme.font(.subheadline)).foregroundStyle(Theme.ink2)
                }
            }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Theme.surface2, in: RoundedRectangle(cornerRadius: 12))
            Text("Ranks come from votes and are weighted so one vote can’t make an S. They are not an accessibility rating.")
                .font(Theme.font(.caption)).foregroundStyle(Theme.ink3)
        }
    }

    @ViewBuilder
    private func voteSection(_ detail: WashroomDetail) -> some View {
        section(detail.viewerRating == nil ? "Rate this washroom" : "Update your vote", systemImage: "star") {
            if auth.user == nil {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Votes are limited to verified UBC emails, so ranks stay meaningful.")
                        .font(Theme.font(.subheadline)).foregroundStyle(Theme.ink2)
                    Button("Verify a UBC email to vote", action: onNeedSignIn)
                        .buttonStyle(.borderedProminent)
                        .tint(Theme.accent)
                }
            } else {
                Text("1 is poor, 5 is great.").font(Theme.font(.caption)).foregroundStyle(Theme.ink3)
                RatingPicker(label: "Cleanliness", value: $rating.cleanliness)
                RatingPicker(label: "Privacy", value: $rating.privacy)
                RatingPicker(label: "Availability", value: $rating.availability)
                RatingPicker(label: "Overall", value: $rating.overall)

                Text("Tags (optional)").font(Theme.font(.footnote, weight: .semibold)).foregroundStyle(Theme.ink2)
                FlowChips {
                    ForEach(RatingTag.allCases, id: \.self) { tag in
                        let on = rating.tags.contains(tag)
                        Button {
                            if on { rating.tags.removeAll { $0 == tag } } else { rating.tags.append(tag) }
                        } label: {
                            HStack(spacing: 4) {
                                if on { Image(systemName: "checkmark").font(.caption.weight(.bold)) }
                                Text(tag.label)
                            }
                            .font(Theme.font(.footnote, weight: .semibold))
                            .foregroundStyle(on ? Theme.ink : Theme.ink2)
                            .padding(.horizontal, 12).frame(minHeight: 36)
                            .background(on ? Theme.accent.opacity(0.12) : Theme.surface2, in: Capsule())
                            .overlay(Capsule().strokeBorder(on ? Theme.accent : Theme.line))
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(on ? .isSelected : [])
                    }
                }

                Button {
                    Task { await submitVote() }
                } label: {
                    Text(saving ? "Saving…" : detail.viewerRating == nil ? "Submit vote" : "Update my vote")
                        .font(Theme.font(.body, weight: .bold))
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.borderedProminent)
                .tint(Theme.accent)
                .disabled(saving)

                if saved {
                    Label("Saved. You can update this vote any time.", systemImage: "checkmark.circle.fill")
                        .font(Theme.font(.subheadline)).foregroundStyle(Theme.ink)
                }
                if let voteError {
                    Text(voteError).font(Theme.font(.subheadline)).foregroundStyle(Theme.danger)
                }
            }
        }
    }

    private var reportSection: some View {
        DisclosureGroup {
            VStack(alignment: .leading, spacing: 10) {
                Picker("What’s wrong?", selection: $reportType) {
                    ForEach(ReportType.allCases) { Text($0.label).tag($0) }
                }
                .pickerStyle(.menu)
                TextField("What did you see? The more specific, the faster it’s fixed.", text: $reportMessage, axis: .vertical)
                    .lineLimit(3...6)
                    .textFieldStyle(.roundedBorder)
                Button(reportSent ? "Sent" : "Send report") {
                    Task { await sendReport() }
                }
                .buttonStyle(.bordered)
                .disabled(reportMessage.trimmingCharacters(in: .whitespaces).count < 8 || reportSent)
                if reportSent {
                    Text("Thanks. A moderator will review that correction.").font(Theme.font(.subheadline))
                }
                if let reportError {
                    Text(reportError).font(Theme.font(.subheadline)).foregroundStyle(Theme.danger)
                }
            }
            .padding(.top, 8)
        } label: {
            Label("Report a correction", systemImage: "flag")
                .font(Theme.font(.body, weight: .semibold))
                .foregroundStyle(Theme.ink2)
        }
        .tint(Theme.ink2)
    }

    private func section<Content: View>(_ title: String, systemImage: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Divider().padding(.bottom, 4)
            Label(title, systemImage: systemImage)
                .font(Theme.font(.headline, weight: .bold))
                .foregroundStyle(Theme.ink)
                .accessibilityAddTraits(.isHeader)
            content()
        }
    }

    // MARK: Actions

    private func load() async {
        loadError = nil
        do {
            let fresh = try await api.washroom(washroomId)
            detail = fresh
            offlineCopy = false
            cache.save(fresh, as: "washroom-\(washroomId)")
        } catch {
            if let cached = cache.load(WashroomDetail.self, name: "washroom-\(washroomId)") {
                detail = cached.value
                offlineCopy = true
            } else {
                loadError = (error as? LocalizedError)?.errorDescription ?? "Couldn’t load that washroom."
            }
        }
        if let mine = detail?.viewerRating {
            rating = UpsertRatingInput(cleanliness: mine.cleanliness, privacy: mine.privacy,
                                       availability: mine.availability, overall: mine.overall, tags: mine.tags)
        }
    }

    private func submitVote() async {
        saving = true
        voteError = nil
        defer { saving = false }
        do {
            try await api.rate(washroomId, rating)
            saved = true
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            await load()
            await store.load()
            pulseCount += 1
        } catch {
            voteError = (error as? LocalizedError)?.errorDescription ?? "Couldn’t save your vote. Try again."
        }
    }

    private func sendReport() async {
        guard auth.user != nil else {
            onNeedSignIn()
            return
        }
        reportError = nil
        do {
            try await api.report(washroomId, type: reportType, message: reportMessage.trimmingCharacters(in: .whitespaces))
            reportSent = true
            reportMessage = ""
        } catch {
            reportError = (error as? LocalizedError)?.errorDescription ?? "Couldn’t send that report. Try again."
        }
    }
}

/// A 1–5 score as a native segmented picker: VoiceOver and Dynamic Type for free.
struct RatingPicker: View {
    var label: String
    @Binding var value: Int

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(Theme.font(.footnote, weight: .semibold)).foregroundStyle(Theme.ink2)
            Picker(label, selection: $value) {
                ForEach(1...5, id: \.self) { Text("\($0)").tag($0) }
            }
            .pickerStyle(.segmented)
            .accessibilityValue("\(value) out of 5")
        }
    }
}

/// One accessibility fact. Unknown recedes (dashed, no fill); yes and no are both facts.
struct FactTile: View {
    var label: String
    var state: FactState

    var body: some View {
        let unknown = state == .unknown
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(Theme.font(.footnote)).foregroundStyle(Theme.ink2)
            FactBadge(state: state)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .background(unknown ? Color.clear : Theme.surface2, in: RoundedRectangle(cornerRadius: 8))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .strokeBorder(Theme.line, style: StrokeStyle(lineWidth: 1, dash: unknown ? [4, 3] : [])),
        )
        .accessibilityElement(children: .combine)
    }
}
