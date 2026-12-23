#!/bin/bash
# Photographie l'écran verrouillé, la Dynamic Island et la vignette, sur un Mac :
#
#     bash ios-overlay/live-activity/apercu/apercu.sh <dossier>
#
# Ces dessins ne se voient sinon que sur un iPhone, en courant. Les vraies vues sont
# compilées telles quelles ; seul ActivityKit, absent du Mac, est retiré de la
# structure partagée.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="$1"
tmp="$(mktemp -d)"
mkdir -p "$out"
npx esbuild "$here/etats.js" --bundle --platform=node --jsx=automatic --log-level=error --outfile="$tmp/etats.cjs"
node "$tmp/etats.cjs" > "$tmp/etats.json"
sed -e '/^import ActivityKit$/d' -e 's/struct LacetRunAttributes: ActivityAttributes/struct LacetRunAttributes/' "$here/../App/LacetRunAttributes.swift" > "$tmp/LacetRunAttributes.swift"
swiftc -swift-version 5 -o "$tmp/apercu" "$here/main.swift" "$tmp/LacetRunAttributes.swift" "$here/../LacetWidgets/RunViews.swift" "$here/../LacetWidgets/ShortcutViews.swift"
"$tmp/apercu" "$tmp/etats.json" "$out"
