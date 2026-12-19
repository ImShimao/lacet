package fr.lacet.app;

/**
 * Le cumul des montées et des descentes, relevé après relevé : la copie de
 * `Climb` dans `AltimeterPlugin.swift`, où le lissage et le seuil sont justifiés.
 * Changer l'un, c'est changer l'autre.
 */
class Climb {

    private static final double SMOOTHING_S = 4;
    private static final double THRESHOLD_M = 1;

    double ascent = 0;
    double descent = 0;
    int samples = 0;
    private double smoothed;
    private double last;
    // Le dernier sommet ou le dernier creux confirmé, et le sens où l'on va (0 : pas encore su).
    private double reference;
    private int direction = 0;

    void push(double metres, double time) {
        samples++;
        if (samples == 1) {
            smoothed = metres;
            reference = metres;
            last = time;
            return;
        }
        smoothed += (1 - Math.exp(-Math.max(0, time - last) / SMOOTHING_S)) * (metres - smoothed);
        last = time;

        double change = smoothed - reference;
        // Dans le sens où l'on va, tout compte ; pour en changer, il faut un mètre franc.
        if (change > 0 && (direction > 0 || change >= THRESHOLD_M)) {
            ascent += change;
            direction = 1;
            reference = smoothed;
        } else if (change < 0 && (direction < 0 || -change >= THRESHOLD_M)) {
            descent -= change;
            direction = -1;
            reference = smoothed;
        }
    }
}
