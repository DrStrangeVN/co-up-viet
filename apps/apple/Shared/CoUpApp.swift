import SwiftUI

@main
struct CoUpVietApp: App {
    @StateObject private var controller = CoUpWebController()
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency

    var body: some Scene {
        WindowGroup("Cờ Úp Việt") {
            ZStack {
                #if os(macOS)
                LiquidGlassBackground(
                    isLight: colorScheme == .light,
                    transparency: 0.56,
                    reduceTransparency: reduceTransparency
                )
                .ignoresSafeArea()
                #endif

                CoUpWebView(controller: controller)
                    .ignoresSafeArea()
            }
            #if os(macOS)
            .frame(minWidth: 900, minHeight: 720)
            .onAppear {
                configureLiquidGlassWindow()
            }
            #endif
        }
        #if os(macOS)
        .windowStyle(.hiddenTitleBar)
        .defaultSize(width: 1220, height: 840)
        .commands {
            CommandMenu("Bàn Cờ") {
                Button("Ván mới") {
                    controller.sendCommand("newGame")
                }
                .keyboardShortcut("n", modifiers: .command)

                Button("Đi lại") {
                    controller.sendCommand("undo")
                }
                .keyboardShortcut("z", modifiers: .command)

                Button("Xoay bàn cờ") {
                    controller.sendCommand("flipBoard")
                }
                .keyboardShortcut("f", modifiers: .command)

                Divider()

                Button("Sảnh Online") {
                    controller.sendCommand("openLobby")
                }
                .keyboardShortcut("l", modifiers: .command)
            }
        }
        #endif
    }
}
