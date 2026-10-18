import SwiftUI

struct RootView: View {
    @Environment(MapStore.self) private var store
    @Environment(LocationStore.self) private var location
    @Environment(AuthStore.self) private var auth
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @AppStorage("map3D") private var threeD = false

    @State private var detent: PresentationDetent = .height(170)
    @State private var fitRequest = 0
    @State private var showAccount = false
    @State private var showSignIn = false
    @FocusState private var searchFocused: Bool

    private let peek = PresentationDetent.height(170)

    var body: some View {
        @Bindable var store = store
        GeometryReader { proxy in
            ZStack(alignment: .top) {
                CampusMapView(
                    buildings: store.visible.buildings,
                    washrooms: store.payload?.washrooms ?? [],
                    selectedBuildingId: store.selectedBuildingId,
                    selectedWashroomId: store.selectedWashroomId,
                    threeD: threeD,
                    bottomInset: sheetHeight(in: proxy.size.height),
                    fitRequest: fitRequest,
                    reduceMotion: reduceMotion,
                    onSelectBuilding: { store.selectBuilding($0) },
                    onSelectWashroom: { store.selectWashroom($0) },
                )
                .ignoresSafeArea()

                VStack(spacing: 8) {
                    HStack(spacing: 8) {
                        searchField
                        Button { showAccount = true } label: {
                            Image(systemName: auth.user == nil ? "person.crop.circle" : "person.crop.circle.fill")
                                .font(.title2)
                                .foregroundStyle(Theme.accent)
                                .frame(width: 44, height: 44)
                                .background(.white, in: Circle())
                                .shadow(color: .black.opacity(0.1), radius: 6, y: 2)
                        }
                        .accessibilityLabel(auth.user == nil ? "Account, signed out" : "Account, signed in as \(auth.user!.displayName)")
                    }
                    .padding(.horizontal, 12)
                    FilterChips(filters: $store.filters)
                    HStack {
                        Spacer()
                        threeDButton
                    }
                    .padding(.horizontal, 12)
                }
                .padding(.top, 6)
            }
        }
        .sheet(isPresented: .constant(true)) {
            ResultsSheet(onNeedSignIn: { showSignIn = true })
                .presentationDetents([peek, .medium, .large], selection: $detent)
                .presentationBackgroundInteraction(.enabled(upThrough: .medium))
                .presentationCornerRadius(18)
                .interactiveDismissDisabled()
                .sheet(isPresented: $showAccount) { AccountView() }
                .sheet(isPresented: $showSignIn) { SignInView() }
        }
        .task {
            location.start()
            await store.load()
            await auth.refresh()
        }
        .onChange(of: store.selectedBuildingId) { _, id in
            if id != nil, detent == peek { detent = .medium }
        }
        .onChange(of: store.selectedWashroomId) { _, id in
            if id != nil, detent == peek { detent = .medium }
        }
    }

    /// Top right, under the chips, so the sheet never covers it.
    private var threeDButton: some View {
        Button {
            threeD.toggle()
        } label: {
            Text("3D")
                .font(.system(size: 14, weight: .heavy))
                .foregroundStyle(threeD ? .white : Theme.ink)
                .frame(width: 44, height: 44)
                .background(threeD ? Theme.accent : .white, in: RoundedRectangle(cornerRadius: 10))
                .shadow(color: .black.opacity(0.12), radius: 6, y: 2)
        }
        .accessibilityLabel(threeD ? "Show flat map" : "Show 3D buildings")
        .accessibilityAddTraits(threeD ? .isSelected : [])
    }

    private var searchField: some View {
        @Bindable var store = store
        return HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(Theme.ink3)
            TextField("Search buildings, e.g. Nest or IBLC", text: $store.filters.query)
                .focused($searchFocused)
                .submitLabel(.search)
                .autocorrectionDisabled()
                .onSubmit { fitRequest += 1 }
                .accessibilityLabel("Search campus")
            if !store.filters.query.isEmpty {
                Button {
                    store.filters.query = ""
                } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(Theme.ink3)
                }
                .accessibilityLabel("Clear search")
            }
        }
        .font(Theme.font(.body))
        .padding(.horizontal, 14)
        .frame(minHeight: 48)
        .background(.white, in: RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Theme.lineStrong.opacity(0.6)))
        .shadow(color: .black.opacity(0.1), radius: 8, y: 2)
        .onChange(of: store.filters.query) { _, query in
            // Typing brings the matches into view, after a short pause.
            guard !query.trimmingCharacters(in: .whitespaces).isEmpty else { return }
            Task {
                try? await Task.sleep(for: .milliseconds(400))
                if store.filters.query == query { fitRequest += 1 }
            }
        }
    }

    private func sheetHeight(in height: CGFloat) -> CGFloat {
        switch detent {
        case .large: height * 0.9
        case .medium: height * 0.5
        default: 170
        }
    }
}

/// The bottom sheet: the list, or the opened building or washroom.
struct ResultsSheet: View {
    @Environment(MapStore.self) private var store
    var onNeedSignIn: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let washroomId = store.selectedWashroomId {
                    WashroomDetailView(washroomId: washroomId, onNeedSignIn: onNeedSignIn)
                        .id(washroomId)
                        .transition(.opacity)
                } else if let building = store.building(store.selectedBuildingId) {
                    BuildingView(building: building)
                        .transition(.opacity)
                } else {
                    PeekHeader()
                    ResultsList()
                }
            }
            .padding(.horizontal, 18)
            .padding(.top, 18)
            .padding(.bottom, 32)
            .animation(.easeOut(duration: 0.18), value: store.selectedWashroomId)
            .animation(.easeOut(duration: 0.18), value: store.selectedBuildingId)
        }
        .scrollDismissesKeyboard(.immediately)
        .background(Color.white)
    }
}
