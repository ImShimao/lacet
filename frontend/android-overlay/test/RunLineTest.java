package fr.lacet.app;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** La ligne du parcours dans la notification : Android refuse un segment vide, et le total fait foi. */
public class RunLineTest {

    @Test
    public void colorie_les_passages_a_leur_place() {
        int[][] line = RunLine.segments(new double[][] { { 0.8, 0.85, 0 }, { 0.9, 0.95, 1 } });
        assertArrayEquals(new int[][] { { 800, RunLine.WAY }, { 50, RunLine.YELLOW }, { 50, RunLine.WAY }, { 50, RunLine.RED }, { 50, RunLine.WAY } }, line);
    }

    @Test
    public void ne_rend_jamais_de_segment_vide_et_fait_toujours_mille() {
        double[][][] odd = { {}, { { 0, 0, 0 } }, { { 0, 1, 1 } }, { { 0.2, 0.5, 0 }, { 0.4, 0.45, 1 } }, { { 0.9999, 1, 1 } } };
        for (double[][] watch : odd) {
            int total = 0;
            for (int[] part : RunLine.segments(watch)) {
                assertEquals(true, part[0] > 0);
                total += part[0];
            }
            assertEquals(1000, total);
        }
    }
}
