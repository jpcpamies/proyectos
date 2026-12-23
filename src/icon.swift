// Builds the app icon as an .iconset:  swiftc -swift-version 5 icon.swift -o icon && ./icon AppIcon.iconset [a|b|c]
// Style (same family as Cafeína, TeleProm and Archivador Skills): white tile; main shape filled with a
// vertical lilac → periwinkle → strong blue gradient, no shadow behind it; details in translucent white
// "glass"; pale lilac for what is secondary.
// Proyectos: a rocket lifting off, tilted up to the right, over the smoke of the launch, which hits the
// ground and spreads sideways. The rocket carries the gradient; its window, band and middle fin are glass;
// the smoke is pale lilac. No lettering.
// The second argument picks the variant (default "a"):
//   a — big rocket over a wide, low base of smoke
//   b — smaller rocket, higher up, with a trail of puffs and a taller cloud bank
//   c — the simplest and thickest: bigger, fatter rocket, window only, four big puffs (made for small sizes)
import AppKit

func rgb(_ hex: UInt32, _ a: CGFloat = 1) -> CGColor {
    CGColor(srgbRed: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: a)
}

typealias Puff = (x: CGFloat, y: CGFloat, r: CGFloat)

/// Everything that changes from one variant to the next. Rocket measures are in the rocket's own
/// space: nose up along +y, origin on the axis where the body is widest.
struct Variant {
    var center: CGPoint          // where the rocket's origin lands on the canvas
    var scale: CGFloat
    var tilt: CGFloat            // degrees above the horizontal
    var halfWidth: CGFloat       // body, at its widest
    var nose: CGFloat            // y of the tip
    var base: CGFloat            // y of the flat end (negative)
    var finOut: CGFloat          // how far the fins stick out of the body
    var nozzle: Bool
    var windowY: CGFloat
    var windowR: CGFloat
    var bandY: CGFloat?          // glass band across the body; nil = none
    var middleFin: Bool
    var ground: CGFloat          // canvas y where the smoke goes flat
    var plume: [Puff]            // puffs between the tail and the ground
    var bank: [Puff]             // puffs resting on the ground, left to right
    var front: [Puff]            // a nearer, lighter row of puffs on the ground, left to right
    var smokeSoft: CGFloat       // how much the cloud outline is rounded
}

let variants: [String: Variant] = [
    "a": Variant(center: CGPoint(x: 588, y: 586), scale: 0.90, tilt: 45,
                 halfWidth: 100, nose: 290, base: -175, finOut: 70, nozzle: true,
                 windowY: 40, windowR: 46, bandY: 150, middleFin: true,
                 ground: 280,
                 plume: [(430, 424, 40), (398, 390, 52)],
                 bank: [(285, 322, 50), (365, 342, 70), (466, 334, 66), (560, 310, 48), (648, 320, 54), (730, 306, 40)],
                 front: [],
                 smokeSoft: 20),
    "b": Variant(center: CGPoint(x: 632, y: 640), scale: 0.68, tilt: 45,
                 halfWidth: 100, nose: 290, base: -175, finOut: 70, nozzle: true,
                 windowY: 40, windowR: 50, bandY: nil, middleFin: true,
                 ground: 280,
                 plume: [(510, 516, 36), (466, 472, 50), (414, 414, 68)],
                 bank: [(262, 320, 50), (336, 346, 74), (432, 352, 88), (530, 350, 82), (638, 322, 58), (718, 308, 42)],
                 front: [(304, 300, 44), (398, 310, 58), (502, 300, 50), (596, 296, 40)],
                 smokeSoft: 20),
    "c": Variant(center: CGPoint(x: 585, y: 585), scale: 1.0, tilt: 45,
                 halfWidth: 112, nose: 275, base: -160, finOut: 66, nozzle: true,
                 windowY: 45, windowR: 58, bandY: nil, middleFin: false,
                 ground: 280,
                 plume: [],
                 bank: [(300, 345, 76), (420, 376, 106), (556, 348, 84), (668, 322, 56)],
                 front: [],
                 smokeSoft: 24),
]

/// Draws the icon on a 1024×1024 canvas (y up).
func drawIcon(_ c: CGContext, _ v: Variant) {
    let space = CGColorSpace(name: CGColorSpace.sRGB)!
    func gradient(_ colors: [CGColor], _ locs: [CGFloat]) -> CGGradient {
        CGGradient(colorsSpace: space, colors: colors as CFArray, locations: locs)!
    }

    // 1. Tile: macOS grid (824 px square, 100 px margin), white → very light gray, hairline edge, faint shadow.
    let tile = CGRect(x: 100, y: 100, width: 824, height: 824)
    let tilePath = CGPath(roundedRect: tile, cornerWidth: 185, cornerHeight: 185, transform: nil)
    c.saveGState()
    c.setShadow(offset: CGSize(width: 0, height: -6), blur: 18, color: rgb(0x000000, 0.18))
    c.addPath(tilePath); c.setFillColor(rgb(0xFFFFFF)); c.fillPath()
    c.restoreGState()
    c.saveGState(); c.addPath(tilePath); c.clip()
    c.drawLinearGradient(gradient([rgb(0xFFFEFF), rgb(0xF3F3F4)], [0, 1]),
                         start: CGPoint(x: 512, y: 924), end: CGPoint(x: 512, y: 100), options: [])
    c.restoreGState()
    c.addPath(CGPath(roundedRect: tile.insetBy(dx: 1, dy: 1), cornerWidth: 184, cornerHeight: 184, transform: nil))
    c.setStrokeColor(rgb(0x000000, 0.07)); c.setLineWidth(2); c.strokePath()

    // 2. The smoke of the launch: round puffs cut flat by the ground, in the family's pale lilac
    //    (#E3DCFA), a touch lighter at the top and deeper at the ground so it keeps some volume.
    func smoke(_ bank: [Puff], _ plume: [Puff] = []) -> CGPath? {
        guard !bank.isEmpty else { return nil }
        func disc(_ p: Puff) -> CGPath { CGPath(ellipseIn: CGRect(x: p.x - p.r, y: p.y - p.r, width: p.r * 2, height: p.r * 2), transform: nil) }
        var cloud: CGPath = CGMutablePath()
        for p in bank + plume { cloud = cloud.union(disc(p)) }
        // Solid down to the ground between one puff and the next (their arcs alone leave notches).
        for (l, r) in zip(bank, bank.dropFirst()) {
            cloud = cloud.union(CGPath(rect: CGRect(x: l.x, y: v.ground, width: r.x - l.x, height: min(l.y, r.y) - v.ground), transform: nil))
        }
        cloud = cloud.intersection(CGPath(rect: CGRect(x: 0, y: v.ground, width: 1024, height: 1024), transform: nil))
        return cloud.union(cloud.copy(strokingWithWidth: v.smokeSoft, lineCap: .round, lineJoin: .round, miterLimit: 1))
    }
    func paintSmoke(_ path: CGPath, _ top: UInt32, _ bottom: UInt32) {
        let r = path.boundingBoxOfPath
        c.saveGState(); c.addPath(path); c.clip(using: .winding)
        c.drawLinearGradient(gradient([rgb(top), rgb(bottom)], [0, 1]),
                             start: CGPoint(x: r.midX, y: r.maxY), end: CGPoint(x: r.midX, y: r.minY), options: [])
        c.restoreGState()
    }
    if let back = smoke(v.bank, v.plume) { paintSmoke(back, 0xE8E1FB, 0xD5CAF8) }

    // 3. Main shape: the rocket. Built nose-up, then tilted and moved into place.
    var place = CGAffineTransform(translationX: v.center.x, y: v.center.y)
        .rotated(by: (v.tilt - 90) * .pi / 180).scaledBy(x: v.scale, y: v.scale)
    let W = v.halfWidth, nose = v.nose, base = v.base
    let hull = CGMutablePath()
    hull.move(to: CGPoint(x: 0, y: nose))
    hull.addCurve(to: CGPoint(x: W, y: 0), control1: CGPoint(x: W * 0.42, y: nose * 0.78), control2: CGPoint(x: W, y: nose * 0.36))
    hull.addCurve(to: CGPoint(x: W * 0.74, y: base), control1: CGPoint(x: W, y: base * 0.45), control2: CGPoint(x: W * 0.86, y: base * 0.8))
    hull.addLine(to: CGPoint(x: -W * 0.74, y: base))
    hull.addCurve(to: CGPoint(x: -W, y: 0), control1: CGPoint(x: -W * 0.86, y: base * 0.8), control2: CGPoint(x: -W, y: base * 0.45))
    hull.addCurve(to: CGPoint(x: 0, y: nose), control1: CGPoint(x: -W, y: nose * 0.36), control2: CGPoint(x: -W * 0.42, y: nose * 0.78))
    hull.closeSubpath()
    func fin(_ side: CGFloat) -> CGPath {
        let f = CGMutablePath()
        f.addLines(between: [CGPoint(x: side * W * 0.9, y: base * 0.30),
                             CGPoint(x: side * (W + v.finOut), y: base * 0.30 - v.finOut * 1.05),
                             CGPoint(x: side * (W + v.finOut), y: base - v.finOut * 0.45),
                             CGPoint(x: side * W * 0.45, y: base + 8)])
        f.closeSubpath()
        return f.copy(using: &place)!
    }
    // Soft outer corners, as in the rest of the family: an outline is fattened with round joins.
    func fat(_ p: CGPath) -> CGPath { p.union(p.copy(strokingWithWidth: 30, lineCap: .round, lineJoin: .round, miterLimit: 1)) }
    var hullPath: CGPath = hull.copy(using: &place)!
    if v.nozzle {
        let n = CGMutablePath()
        n.addLines(between: [CGPoint(x: -W * 0.40, y: base + 6), CGPoint(x: -W * 0.47, y: base - 40),
                             CGPoint(x: W * 0.47, y: base - 40), CGPoint(x: W * 0.40, y: base + 6)])
        n.closeSubpath()
        hullPath = hullPath.union(n.copy(using: &place)!)
    }
    hullPath = fat(hullPath)
    let fins = fat(fin(-1).union(fin(1)))
    let bodyPath = hullPath.union(fins)
    let body = bodyPath.boundingBoxOfPath
    c.saveGState(); c.addPath(bodyPath); c.clip(using: .winding)
    c.drawLinearGradient(gradient([rgb(0xC3A8FF), rgb(0xAE95FC), rgb(0x8C8CF9), rgb(0x6F86F9), rgb(0x4A4FF6), rgb(0x3328F4)],
                                  [0, 0.22, 0.45, 0.62, 0.82, 1]),
                         start: CGPoint(x: 512, y: body.maxY), end: CGPoint(x: 512, y: body.minY), options: [])
    func bloom(_ hex: UInt32, _ a: CGFloat, _ p: CGPoint, _ r: CGFloat) {
        c.drawRadialGradient(gradient([rgb(hex, a), rgb(hex, 0)], [0, 1]), startCenter: p, startRadius: 0, endCenter: p, endRadius: r, options: [])
    }
    let k = body.width / 520   // blooms sized for a shape about as big as the family's
    bloom(0xC2A4FF, 0.9, CGPoint(x: body.midX + 60 * k, y: body.maxY - body.height * 0.18), 300 * k)
    bloom(0x7FA4FB, 0.8, CGPoint(x: body.minX + body.width * 0.16, y: body.minY + body.height * 0.52), 240 * k)
    bloom(0x2C1FF2, 0.7, CGPoint(x: body.midX + 80 * k, y: body.minY + 20 * k), 280 * k)
    // The fins fall into shade, so they read as fins and not as more body.
    c.addPath(fins.subtracting(hullPath)); c.setFillColor(rgb(0x1B14C9, 0.3)); c.fillPath(using: .winding)
    c.restoreGState()

    // 4. Details in frosted "glass": window, band under the nose cone, middle fin.
    func glass(_ path: CGPath, top: CGFloat = 0.92, bottom: CGFloat = 0.78, halo: CGFloat = 0.5) {
        let r = path.boundingBoxOfPath
        c.saveGState()
        c.setShadow(offset: .zero, blur: 16, color: rgb(0xF0F4FF, 0.55))
        c.addPath(path); c.setFillColor(rgb(0xEEF2FE, halo)); c.fillPath()
        c.restoreGState()
        c.saveGState(); c.addPath(path); c.clip()
        c.drawLinearGradient(gradient([rgb(0xF4F6FF, top), rgb(0xE6ECFE, bottom)], [0, 1]),
                             start: CGPoint(x: r.midX, y: r.maxY), end: CGPoint(x: r.midX, y: r.minY), options: [])
        c.restoreGState()
        c.addPath(path); c.setStrokeColor(rgb(0xFFFFFF, 0.6)); c.setLineWidth(2); c.strokePath()
    }
    c.saveGState(); c.addPath(bodyPath); c.clip(using: .winding)
    glass(CGPath(ellipseIn: CGRect(x: -v.windowR, y: v.windowY - v.windowR, width: v.windowR * 2, height: v.windowR * 2), transform: &place))
    if let y = v.bandY {
        let band = CGPath(rect: CGRect(x: -W * 1.3, y: y - 15, width: W * 2.6, height: 30), transform: &place)
        c.saveGState(); c.addPath(hullPath); c.clip()
        glass(band)
        c.restoreGState()
    }
    if v.middleFin {
        let m = CGMutablePath()
        m.move(to: CGPoint(x: 0, y: base * 0.42), transform: place)
        m.addLine(to: CGPoint(x: 0, y: base - 10), transform: place)
        glass(m.copy(strokingWithWidth: 30 * v.scale, lineCap: .round, lineJoin: .round, miterLimit: 1).normalized(using: .winding))
    }
    c.restoreGState()

    // 5. A nearer row of puffs along the ground (lighter, so it reads as in front of the bank).
    if let front = smoke(v.front) { paintSmoke(front, 0xF1EDFD, 0xE3DCFA) }
}

let out = CommandLine.arguments[1]
let pick = CommandLine.arguments.count > 2 ? CommandLine.arguments[2].lowercased() : "a"
guard let variant = variants[pick] else {
    FileHandle.standardError.write("Unknown variant \"\(pick)\": use a, b or c.\n".data(using: .utf8)!)
    exit(1)
}
for (px, name) in [(16,"16x16"),(32,"16x16@2x"),(32,"32x32"),(64,"32x32@2x"),(128,"128x128"),(256,"128x128@2x"),(256,"256x256"),(512,"256x256@2x"),(512,"512x512"),(1024,"512x512@2x")] {
    let c = CGContext(data: nil, width: px, height: px, bitsPerComponent: 8, bytesPerRow: 0,
                      space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    c.interpolationQuality = .high
    c.scaleBy(x: CGFloat(px) / 1024, y: CGFloat(px) / 1024)
    drawIcon(c, variant)
    let rep = NSBitmapImageRep(cgImage: c.makeImage()!)
    try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(out)/icon_\(name).png"))
}
