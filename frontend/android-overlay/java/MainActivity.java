package fr.lacet.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

/** L'écran de l'app : il déclare les modules écrits pour Lacet, sous les noms de `src/native.js`. */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Avant `super` : Capacitor ne lit la liste des modules qu'une fois.
        registerPlugin(VoicePlugin.class);
        registerPlugin(AltimeterPlugin.class);
        registerPlugin(CompassPlugin.class);
        registerPlugin(PhonePlugin.class);
        registerPlugin(LiveActivityPlugin.class);
        super.onCreate(savedInstanceState);
        // La carte passe sous les barres du système, comme sous l'encoche de l'iPhone.
        EdgeToEdge.enable(this);
    }
}
