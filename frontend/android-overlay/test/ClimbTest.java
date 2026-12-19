package fr.lacet.app;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** Le dénivelé au baromètre : une côte compte en entier, le tremblement du capteur ne compte pas. */
public class ClimbTest {

    @Test
    public void uneCotePuisSaDescente() {
        Climb climb = new Climb();
        int t = 0;
        for (int i = 0; i <= 50; i++) climb.push(i, t++);
        for (int i = 0; i < 60; i++) climb.push(50, t++);
        for (int i = 50; i >= 0; i--) climb.push(i, t++);
        for (int i = 0; i < 60; i++) climb.push(0, t++);
        assertEquals(50, climb.ascent, 0.1);
        assertEquals(50, climb.descent, 0.1);
    }

    @Test
    public void leTremblementNeCompteRien() {
        Climb climb = new Climb();
        for (int t = 0; t < 600; t++) climb.push(t % 2 == 0 ? 0.8 : -0.8, t);
        assertEquals(0, climb.ascent, 0);
        assertEquals(0, climb.descent, 0);
        assertEquals(600, climb.samples);
    }
}
