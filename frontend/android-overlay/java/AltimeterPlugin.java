package fr.lacet.app;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.PowerManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Le dénivelé d'une sortie, mesuré au baromètre : le pendant de `AltimeterPlugin.swift`.
 *
 * Beaucoup de tablettes et de téléphones Android n'ont pas de baromètre :
 * `available` est alors faux, et la sortie se rabat sur l'altitude du GPS.
 *
 * Ce module vit exactement le temps d'une sortie (`LiveRun.jsx` le démarre et
 * l'arrête) : c'est donc lui qui tient aussi le processeur éveillé. Écran éteint,
 * Android l'endort entre deux positions, et la voix comme le baromètre s'y
 * arrêtent.
 */
@CapacitorPlugin(name = "Altimeter")
public class AltimeterPlugin extends Plugin implements SensorEventListener {

    // Le filet si l'arrêt n'arrive jamais : plus long que n'importe quelle sortie.
    private static final long LONGEST_RUN_MS = 12 * 60 * 60 * 1000L;

    private SensorManager sensors;
    private PowerManager.WakeLock awake;
    private Climb climb = new Climb();
    private boolean running = false;

    @Override
    public void load() {
        sensors = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        PowerManager power = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        awake = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lacet:sortie");
        awake.setReferenceCounted(false);
    }

    /** Remet le cumul à zéro et commence à mesurer. */
    @PluginMethod
    public void start(PluginCall call) {
        awake.acquire(LONGEST_RUN_MS);
        Sensor barometer = sensors.getDefaultSensor(Sensor.TYPE_PRESSURE);
        sensors.unregisterListener(this);
        synchronized (this) {
            climb = new Climb();
            running = barometer != null && sensors.registerListener(this, barometer, SensorManager.SENSOR_DELAY_NORMAL);
        }
        call.resolve(new JSObject().put("available", running));
    }

    /** Le cumul du moment, sans rien arrêter. */
    @PluginMethod
    public void read(PluginCall call) {
        call.resolve(snapshot());
    }

    /** Arrête la mesure et rend le dernier cumul. */
    @PluginMethod
    public void stop(PluginCall call) {
        release();
        call.resolve(snapshot());
    }

    @Override
    protected void handleOnDestroy() {
        release();
    }

    private synchronized void release() {
        sensors.unregisterListener(this);
        running = false;
        if (awake.isHeld()) awake.release();
    }

    private synchronized JSObject snapshot() {
        return new JSObject()
            .put("ascent", climb.ascent)
            .put("descent", climb.descent)
            .put("samples", climb.samples)
            .put("running", running);
    }

    @Override
    public synchronized void onSensorChanged(SensorEvent event) {
        // L'atmosphère standard : seuls les écarts comptent, pas l'altitude elle-même.
        climb.push(
            SensorManager.getAltitude(SensorManager.PRESSURE_STANDARD_ATMOSPHERE, event.values[0]),
            event.timestamp / 1e9
        );
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}
}
