import Foundation
import AppKit
import CoreGraphics

func renderIcon(size: Int, outPath: String) {
    let s = CGFloat(size)
    let colorSpace = CGColorSpaceCreateDeviceRGB()
    guard let ctx = CGContext(
        data: nil,
        width: size,
        height: size,
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else {
        fatalError("Failed to create CGContext")
    }

    let rect = CGRect(x: 0, y: 0, width: s, height: s)

    // Warm lacquerwood background
    let bgGrad = CGGradient(
        colorsSpace: colorSpace,
        colors: [
            NSColor(calibratedRed: 0.49, green: 0.29, blue: 0.12, alpha: 1).cgColor,
            NSColor(calibratedRed: 0.26, green: 0.14, blue: 0.06, alpha: 1).cgColor
        ] as CFArray,
        locations: [0.0, 1.0]
    )!
    ctx.drawLinearGradient(bgGrad, start: CGPoint(x: 0, y: s), end: CGPoint(x: s, y: 0), options: [])

    // Subtle wooden board grid lines
    ctx.setStrokeColor(NSColor(calibratedRed: 0.85, green: 0.70, blue: 0.42, alpha: 0.16).cgColor)
    ctx.setLineWidth(max(1.0, s * 0.015))
    let pad = s * 0.12
    ctx.stroke(rect.insetBy(dx: pad, dy: pad))
    ctx.move(to: CGPoint(x: s * 0.5, y: pad))
    ctx.addLine(to: CGPoint(x: s * 0.5, y: s - pad))
    ctx.move(to: CGPoint(x: pad, y: s * 0.5))
    ctx.addLine(to: CGPoint(x: s - pad, y: s * 0.5))
    ctx.strokePath()

    // Outer piece shadow
    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -s * 0.03), blur: s * 0.06, color: NSColor(white: 0, alpha: 0.55).cgColor)
    let pieceRect = rect.insetBy(dx: s * 0.14, dy: s * 0.14)
    ctx.setFillColor(NSColor(calibratedRed: 0.98, green: 0.94, blue: 0.84, alpha: 1).cgColor)
    ctx.fillEllipse(in: pieceRect)
    ctx.restoreGState()

    // Crimson border & inner ring
    let crimson = NSColor(calibratedRed: 0.55, green: 0.15, blue: 0.09, alpha: 1).cgColor
    ctx.setStrokeColor(crimson)
    ctx.setLineWidth(max(1.5, s * 0.038))
    ctx.strokeEllipse(in: pieceRect.insetBy(dx: s * 0.02, dy: s * 0.02))

    ctx.setStrokeColor(NSColor(calibratedRed: 0.79, green: 0.59, blue: 0.18, alpha: 1).cgColor)
    ctx.setLineWidth(max(1.0, s * 0.014))
    ctx.strokeEllipse(in: pieceRect.insetBy(dx: s * 0.065, dy: s * 0.065))

    // Carved Hanzi "帥"
    let nsCtx = NSGraphicsContext(cgContext: ctx, flipped: false)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = nsCtx

    let font = NSFont(name: "Songti SC Black", size: s * 0.44)
        ?? NSFont(name: "STSongti-SC-Black", size: s * 0.44)
        ?? NSFont.systemFont(ofSize: s * 0.44, weight: .black)

    let attrs: [NSAttributedString.Key: Any] = [
        .font: font,
        .foregroundColor: NSColor(calibratedRed: 0.55, green: 0.15, blue: 0.09, alpha: 1)
    ]
    let str = NSAttributedString(string: "帥", attributes: attrs)
    let textSize = str.size()
    let textOrigin = CGPoint(
        x: (s - textSize.width) / 2.0,
        y: (s - textSize.height) / 2.0 - s * 0.015
    )
    str.draw(at: textOrigin)
    NSGraphicsContext.restoreGraphicsState()

    guard let image = ctx.makeImage() else { fatalError("Failed makeImage") }
    let rep = NSBitmapImageRep(cgImage: image)
    guard let png = rep.representation(using: .png, properties: [:]) else { fatalError("Failed PNG") }

    let outURL = URL(fileURLWithPath: outPath)
    try! FileManager.default.createDirectory(at: outURL.deletingLastPathComponent(), withIntermediateDirectories: true)
    try! png.write(to: outURL)
}

let args = CommandLine.arguments
let root = args.count > 1 ? args[1] : "."

// Apple AppIcon set
let appleIconDir = "\(root)/apps/apple/Shared/Assets.xcassets/AppIcon.appiconset"
let appleSpecs: [(String, Int)] = [
    ("icon_16.png", 16),
    ("icon_32.png", 32),
    ("icon_64.png", 64),
    ("icon_128.png", 128),
    ("icon_256.png", 256),
    ("icon_512.png", 512),
    ("icon_1024.png", 1024)
]
for (name, px) in appleSpecs {
    renderIcon(size: px, outPath: "\(appleIconDir)/\(name)")
}

// Android mipmap icons
let androidSpecs: [(String, Int)] = [
    ("mipmap-mdpi", 48),
    ("mipmap-hdpi", 72),
    ("mipmap-xhdpi", 96),
    ("mipmap-xxhdpi", 144),
    ("mipmap-xxxhdpi", 192)
]
for (folder, px) in androidSpecs {
    let base = "\(root)/apps/android/app/src/main/res/\(folder)"
    renderIcon(size: px, outPath: "\(base)/ic_launcher.png")
    renderIcon(size: px, outPath: "\(base)/ic_launcher_round.png")
}

print("Generated Apple and Android icons successfully.")
