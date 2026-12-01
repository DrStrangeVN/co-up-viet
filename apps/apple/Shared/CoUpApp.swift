import SwiftUI

@main
struct CoUpVietApp: App {
    @StateObject private var controller = CoUpWebController()

    var body: some Scene {
        WindowGroup("Cờ Úp Việt") {
            CoUpWebView(controller: controller)
                #if os(macOS)
                .frame(minWidth: 900, minHeight: 720)
                #endif
                .ignoresSafeArea(.container, edges: .bottom)
        }
        #if os(macOS)
        .defaultSize(width: 1180, height: 840)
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
