import SwiftUI
import WebKit

#if os(iOS)
import UIKit
#elseif os(macOS)
import AppKit

/// Behind-window macOS HUD vibrancy matching Apple Liquid Glass standard.
struct LiquidGlassBackground: NSViewRepresentable {
    let isLight: Bool
    let transparency: Double
    let reduceTransparency: Bool

    func makeNSView(context: Context) -> NSVisualEffectView {
        let v = NSVisualEffectView()
        v.blendingMode = .behindWindow
        v.state = .active
        apply(to: v)
        return v
    }

    func updateNSView(_ nsView: NSVisualEffectView, context: Context) {
        apply(to: nsView)
    }

    private func apply(to view: NSVisualEffectView) {
        view.appearance = NSAppearance(named: isLight ? .aqua : .darkAqua)
        view.state = .active
        if reduceTransparency || transparency <= 0.04 {
            view.material = isLight ? .windowBackground : .underWindowBackground
        } else {
            view.material = .hudWindow
        }
    }
}

@MainActor
func configureLiquidGlassWindow() {
    for win in NSApp.windows {
        win.isOpaque = false
        win.backgroundColor = .clear
        win.titlebarAppearsTransparent = true
        win.titleVisibility = .hidden
        win.styleMask.insert(.fullSizeContentView)
    }
}
#endif

@MainActor
final class CoUpWebController: NSObject, ObservableObject, WKScriptMessageHandler {
    weak var webView: WKWebView?

    func sendCommand(_ command: String) {
        let js = "window.__coUpCommand && window.__coUpCommand('\(command)');"
        webView?.evaluateJavaScript(js, completionHandler: nil)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let action = body["action"] as? String else { return }

        switch action {
        case "haptic":
            let kind = body["kind"] as? String ?? "light"
            performHaptic(kind: kind)
        case "share":
            let text = body["text"] as? String ?? ""
            performShare(text: text)
        default:
            break
        }
    }

    private func performHaptic(kind: String) {
        #if os(iOS)
        switch kind {
        case "success":
            UINotificationFeedbackGenerator().notificationOccurred(.success)
        case "warning":
            UINotificationFeedbackGenerator().notificationOccurred(.warning)
        case "heavy":
            UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
        case "medium":
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        default:
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }
        #elseif os(macOS)
        NSHapticFeedbackManager.defaultPerformer.perform(.generic, performanceTime: .now)
        #endif
    }

    private func performShare(text: String) {
        guard !text.isEmpty else { return }
        #if os(iOS)
        guard let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
              let root = scene.windows.first?.rootViewController else { return }
        let av = UIActivityViewController(activityItems: [text], applicationActivities: nil)
        if let pop = av.popoverPresentationController {
            pop.sourceView = root.view
            pop.sourceRect = CGRect(x: root.view.bounds.midX, y: root.view.bounds.midY, width: 1, height: 1)
        }
        root.present(av, animated: true)
        #elseif os(macOS)
        let pb = NSPasteboard.general
        pb.clearContents()
        pb.setString(text, forType: .string)
        #endif
    }
}

#if os(macOS)
struct CoUpWebView: NSViewRepresentable {
    @ObservedObject var controller: CoUpWebController

    func makeNSView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(WebBundleSchemeHandler(), forURLScheme: "coup")
        config.userContentController.add(controller, name: "coUpNative")
        let platformScript = WKUserScript(
            source: "document.documentElement.classList.add('is-macos');",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        config.userContentController.addUserScript(platformScript)
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.setValue(false, forKey: "drawsBackground")
        controller.webView = webView
        if let url = URL(string: "coup://app/index.html") {
            webView.load(URLRequest(url: url))
        }
        return webView
    }

    func updateNSView(_ nsView: WKWebView, context: Context) {}
}
#else
struct CoUpWebView: UIViewRepresentable {
    @ObservedObject var controller: CoUpWebController

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(WebBundleSchemeHandler(), forURLScheme: "coup")
        config.userContentController.add(controller, name: "coUpNative")
        let platformScript = WKUserScript(
            source: "document.documentElement.classList.add('is-ios');",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        config.userContentController.addUserScript(platformScript)
        config.allowsInlineMediaPlayback = true

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        controller.webView = webView
        if let url = URL(string: "coup://app/index.html") {
            webView.load(URLRequest(url: url))
        }
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
#endif
