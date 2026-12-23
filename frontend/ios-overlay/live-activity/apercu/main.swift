// Photographie, sur un Mac, ce que Lacet montre hors de l'app : `apercu.sh`.
import AppKit
import SwiftUI

struct Moment: Decodable {
    let name: String
    let silent: Bool?
    let state: RunState
}

let input = URL(fileURLWithPath: CommandLine.arguments[1])
let output = URL(fileURLWithPath: CommandLine.arguments[2])
let moments = try JSONDecoder().decode([Moment].self, from: Data(contentsOf: input))

@MainActor func shoot(_ name: String, _ view: some View) throws {
    let renderer = ImageRenderer(content: view.environment(\.colorScheme, .dark))
    renderer.scale = 2
    guard let image = renderer.cgImage, let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]) else {
        fatalError("rien de dessiné pour \(name)")
    }
    // Apple coupe l'écran verrouillé et la Dynamic Island ouverte à 160 points.
    print("\(name) : \(image.width / 2) x \(image.height / 2)")
    try png.write(to: output.appendingPathComponent("\(name).png"))
}

@MainActor func photos() throws {
    for moment in moments {
        let look = RunLook(state: moment.state, accent: lacetShade("blue"), words: LacetRunAttributes(accent: "blue", words: nil), silent: moment.silent ?? false)
        // La largeur d'un iPhone de 393 points, et celle du plus petit.
        for width in [368.0, 304.0] {
            try shoot("verrouille-\(moment.name)-\(Int(width))", LockScreenView(look: look).frame(width: width).background(Ink.backdrop).clipShape(RoundedRectangle(cornerRadius: 24)))
        }
        try shoot("ile-\(moment.name)", VStack(spacing: 12) {
            HStack {
                HStack { IslandBadge(look: look); Spacer(); IslandShort(look: look).frame(maxWidth: 52, alignment: .trailing) }.padding(.horizontal, 8).frame(width: 230, height: 37).background(Capsule().fill(.black))
                IslandBadge(look: look, round: true).frame(width: 37, height: 37).background(Circle().fill(.black))
            }
            VStack(spacing: 6) {
                HStack { IslandCorner(look: look, leading: true); Spacer(); IslandCorner(look: look, leading: false) }
                IslandBottom(look: look)
            }
            .padding(16)
            .frame(width: 371)
            .background(RoundedRectangle(cornerRadius: 42).fill(.black))
        }
        .padding(12)
        .background(Color(white: 0.35)))
    }

    for (name, accent, light, full) in [("sombre", "blue", false, false), ("clair", "blue", true, false), ("plein", "rose", false, true)] {
        let look = ShortcutLook(accent: accent, light: light, full: full, distances: [5, 10, 15], miles: false)
        try shoot("widget-petit-\(name)", ShortcutSmall(look: look).frame(width: 158, height: 158).background(look.ground).clipShape(RoundedRectangle(cornerRadius: 24)))
        try shoot("widget-moyen-\(name)", ShortcutMedium(look: look).frame(width: 338, height: 158).background(look.ground).clipShape(RoundedRectangle(cornerRadius: 24)))
    }
}

try MainActor.assumeIsolated { try photos() }
