import SwiftUI

@main
struct CmuxMobileApp: App {
    @StateObject private var bridge = BridgeClient()

    var body: some Scene {
        WindowGroup {
            WorkspaceListView()
                .environmentObject(bridge)
                .preferredColorScheme(.dark)
                .onAppear {
                    if !bridge.serverURLString.isEmpty {
                        bridge.connect()
                    }
                }
        }
    }
}
