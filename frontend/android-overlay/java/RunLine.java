package fr.lacet.app;

import java.util.ArrayList;
import java.util.List;

/** La ligne du parcours, découpée en segments : le parcours en bleu, un passage à surveiller en jaune ou rouge. */
final class RunLine {

    static final int LENGTH = 1000;
    // Les teintes du thème sombre, comme `Ink` dans `RunViews.swift`.
    static final int WAY = 0xFF4C87FF;
    static final int YELLOW = 0xFFFFD426;
    static final int RED = 0xFFFF5A52;

    private RunLine() {}

    /** `watch` : début, fin (de 0 à 1) et 1 pour rouge, dans l'ordre du parcours. Rend des {longueur, couleur}. */
    static int[][] segments(double[][] watch) {
        List<int[]> parts = new ArrayList<>();
        int at = 0;
        for (double[] w : watch) {
            int from = Math.max(at, (int) Math.round(w[0] * LENGTH));
            int to = Math.min(LENGTH, (int) Math.round(w[1] * LENGTH));
            if (to <= from) continue;
            if (from > at) parts.add(new int[] { from - at, WAY });
            parts.add(new int[] { to - from, w[2] > 0 ? RED : YELLOW });
            at = to;
        }
        if (at < LENGTH) parts.add(new int[] { LENGTH - at, WAY });
        return parts.toArray(new int[0][]);
    }
}
