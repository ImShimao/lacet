import SwiftUI

// Le dessin de la vignette d'écran d'accueil. Sans WidgetKit, pour que `apercu/`
// puisse le photographier sur un Mac.

/// Les couleurs, les distances et les adresses de la vignette.
struct ShortcutLook {
    let accent: String
    let light: Bool
    let full: Bool
    let distances: [Int]
    let miles: Bool

    /// Les jetons de `styles/01-base.css`. Sur le fond plein, l'accent devient blanc,
    /// qui y tient 4,5:1.
    var ground: Color { full ? lacetShade(accent) : light ? .white : Ink.backdrop }
    var ink: Color { light && !full ? Color(red: 0.059, green: 0.078, blue: 0.098) : .white }
    var soft: Color { full ? .white : light ? Color(red: 0.29, green: 0.33, blue: 0.39) : Ink.soft }
    var mark: Color { full ? .white : light ? lightShade(accent) : accent == "blue" ? Ink.way : lacetShade(accent) }
    var tile: Color { full ? .black.opacity(0.2) : light ? Color(red: 0.93, green: 0.945, blue: 0.965) : Ink.raised }
    var unit: String { miles ? "mi" : "km" }

    func search(_ distance: Int) -> URL? { URL(string: "lacet://search?d=\(distance)&u=\(unit)") }

    /// Les accents dans leur teinte du thème clair : 5:1 sur le blanc.
    private func lightShade(_ key: String) -> Color {
        switch key {
        case "violet": return Color(red: 0.486, green: 0.227, blue: 0.929) // #7c3aed
        case "rose": return Color(red: 0.761, green: 0.102, blue: 0.369) // #c21a5e
        case "green": return Color(red: 0.082, green: 0.502, blue: 0.239) // #15803d
        default: return Color(red: 0.114, green: 0.373, blue: 0.878) // #1d5fe0
        }
    }
}

/// Petite : une distance, et le fil du logo qui la traverse.
struct ShortcutSmall: View {
    let look: ShortcutLook

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            GeometryReader { geo in
                // Le fil déborde des deux côtés, comme à l'ouverture de l'app.
                let w = geo.size.height * 60 / 41
                LaceMark()
                    .stroke(look.mark, style: StrokeStyle(lineWidth: 10, lineCap: .butt))
                    .frame(width: w, height: geo.size.height)
                    .position(x: geo.size.width / 2, y: geo.size.height / 2)
                ForEach([-1, 1], id: \.self) { side in
                    let gap = (geo.size.width - w) / 2 + 2
                    Rectangle().fill(look.mark).frame(width: gap, height: 10)
                        .position(x: side < 0 ? gap / 2 : geo.size.width - gap / 2, y: geo.size.height)
                }
            }
            .frame(height: 48)
            .padding(.top, 18)
            .accessibilityHidden(true)
            Spacer(minLength: 6)
            Group {
                Measure(text: "\(look.distances[1]) \(look.unit)", size: 48).foregroundColor(look.ink)
                Text("Trouver ma boucle").font(.system(size: 14, weight: .medium)).foregroundColor(look.soft).lineLimit(1).minimumScaleFactor(0.7)
            }
            .padding(.horizontal, 15)
        }
        .padding(.bottom, 14)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

/// Moyenne : trois distances et « Libre », chacune sa touche.
struct ShortcutMedium: View {
    let look: ShortcutLook

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                LaceMark().stroke(look.mark, style: StrokeStyle(lineWidth: 4.5, lineCap: .round)).frame(width: 27, height: 19)
                Text("Trouver ma boucle").font(.system(size: 18, weight: .bold)).foregroundColor(look.ink).lineLimit(1).minimumScaleFactor(0.7)
            }
            .padding(.leading, 6)
            HStack(spacing: 8) {
                ForEach(Array(look.distances.enumerated()), id: \.offset) { _, distance in
                    tile(look.search(distance)) {
                        Text("\(distance)").font(.system(size: 34, weight: .bold)).foregroundColor(look.ink)
                        Text(look.unit).font(.system(size: 14, weight: .medium)).foregroundColor(look.soft)
                    }
                }
                tile(URL(string: "lacet://free")) {
                    Image(systemName: "figure.run").font(.system(size: 26, weight: .semibold)).foregroundColor(look.ink).frame(height: 41)
                    Text("Libre").font(.system(size: 14, weight: .medium)).foregroundColor(look.soft)
                }
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    @ViewBuilder
    private func tile(_ url: URL?, @ViewBuilder _ content: () -> some View) -> some View {
        let face = VStack(spacing: 0) { content() }
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(look.tile))
        // Sur le Mac d'`apercu/`, un lien se photographie en panneau d'interdiction.
        #if os(iOS)
        if let url { Link(destination: url) { face } } else { face }
        #else
        face
        #endif
    }
}
