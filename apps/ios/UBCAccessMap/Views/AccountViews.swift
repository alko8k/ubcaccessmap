import SwiftUI

/// Sign in with a UBC email: request a code, then type the 6 digits from the email.
struct SignInView: View {
    @Environment(AuthStore.self) private var auth
    @Environment(\.dismiss) private var dismiss

    @State private var email = ""
    @State private var code = ""
    @State private var codeSent = false
    @State private var busy = false
    @State private var error: String?
    @FocusState private var focus: Field?

    private enum Field { case email, code }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text("We’ll email you a 6-digit code. No password, no student number. Only @student.ubc.ca and @ubc.ca addresses can vote.")
                        .font(Theme.font(.subheadline))
                        .foregroundStyle(Theme.ink2)
                }
                Section("UBC email") {
                    TextField("you@student.ubc.ca", text: $email)
                        .textContentType(.emailAddress)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .focused($focus, equals: .email)
                        .disabled(codeSent)
                }
                if codeSent {
                    Section {
                        TextField("123456", text: $code)
                            .textContentType(.oneTimeCode)
                            .keyboardType(.numberPad)
                            .font(.system(.title2, design: .monospaced))
                            .focused($focus, equals: .code)
                    } header: {
                        Text("Code from the email")
                    } footer: {
                        Text("Codes expire after 15 minutes.")
                    }
                }
                if let error {
                    Section { Text(error).foregroundStyle(Theme.danger) }
                }
                Section {
                    Button {
                        Task { await submit() }
                    } label: {
                        Text(busy ? "Working…" : codeSent ? "Sign in" : "Email me a code")
                            .frame(maxWidth: .infinity)
                            .font(Theme.font(.body, weight: .bold))
                    }
                    .disabled(busy || (codeSent ? code.filter(\.isNumber).count != 6 : !email.contains("@")))
                    if codeSent {
                        Button("Use a different email") {
                            codeSent = false
                            code = ""
                            focus = .email
                        }
                    }
                }
            }
            .navigationTitle("Sign in")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            }
            .onAppear { focus = .email }
        }
    }

    private func submit() async {
        busy = true
        error = nil
        defer { busy = false }
        do {
            if codeSent {
                try await auth.verify(email: email, code: code)
                UINotificationFeedbackGenerator().notificationOccurred(.success)
                dismiss()
            } else {
                try await auth.requestCode(email: email)
                codeSent = true
                focus = .code
            }
        } catch {
            self.error = (error as? LocalizedError)?.errorDescription ?? "Something went wrong. Try again."
        }
    }
}

struct AccountView: View {
    @Environment(AuthStore.self) private var auth
    @Environment(\.dismiss) private var dismiss
    @State private var showSignIn = false

    var body: some View {
        NavigationStack {
            List {
                if let user = auth.user {
                    Section("Signed in") {
                        Label(user.displayName, systemImage: "person.crop.circle")
                        Text("Verified @\(user.emailDomain)").foregroundStyle(Theme.ink3)
                    }
                    Section {
                        Button("Sign out", role: .destructive) {
                            Task {
                                await auth.signOut()
                                dismiss()
                            }
                        }
                    }
                } else {
                    Section {
                        Text("Sign in with a UBC email to vote and report corrections. Browsing never needs an account.")
                            .foregroundStyle(Theme.ink2)
                        Button("Sign in") { showSignIn = true }
                    }
                }
                Section("About") {
                    Link("About UBC Access Map", destination: URL(string: "https://www.ubcaccessmap.xyz/about")!)
                    Text("An independent student project, not affiliated with UBC. Building data © UBC Campus and Community Planning, PDDL 1.0. Map data © OpenFreeMap, OpenMapTiles and OpenStreetMap contributors.")
                        .font(Theme.font(.footnote))
                        .foregroundStyle(Theme.ink3)
                }
            }
            .navigationTitle("Account")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
            .sheet(isPresented: $showSignIn) { SignInView() }
        }
    }
}
