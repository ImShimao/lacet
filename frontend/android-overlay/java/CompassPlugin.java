package fr.lacet.app;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.view.Surface;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Où pointe le téléphone, pour le faisceau autour du point de position : le
 * pendant de `CompassPlugin.swift`, un événement `heading` par changement de plus
 * de trois degrés.
 *
 * shortcut: nord magnétique (deux à trois degrés d'écart en France), à corriger
 * par `GeomagneticField` si l'app sort d'Europe.
 */
@CapacitorPlugin(name = "Compass")
public class CompassPlugin extends Plugin implements SensorEventListener {

    private static final double STEP_DEG = 3;

    private final float[] rotation = new float[9];
    private final float[] screen = new float[9];
    private final float[] angles = new float[3];
    private SensorManager sensors;
    private double sent = Double.NaN;

    @Override
    public void load() {
        sensors = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
    }

    @PluginMethod
    public void start(PluginCall call) {
        Sensor sensor = sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
        sensors.unregisterListener(this);
        sent = Double.NaN;
        boolean available = sensor != null && sensors.registerListener(this, sensor, SensorManager.SENSOR_DELAY_UI);
        call.resolve(new JSObject().put("available", available));
    }

    @PluginMethod
    public void stop(PluginCall call) {
        sensors.unregisterListener(this);
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        sensors.unregisterListener(this);
    }

    @Override
    @SuppressWarnings("deprecation") // `getDisplay` n'existe qu'à partir d'Android 11.
    public void onSensorChanged(SensorEvent event) {
        // Une boussole à calibrer ment : mieux vaut le faisceau d'avant.
        if (event.accuracy == SensorManager.SENSOR_STATUS_UNRELIABLE) return;
        SensorManager.getRotationMatrixFromVector(rotation, event.values);
        // Le haut de l'écran, pas celui de l'appareil : une tablette est « droite » couchée.
        int x = SensorManager.AXIS_X;
        int y = SensorManager.AXIS_Y;
        switch (getActivity().getWindowManager().getDefaultDisplay().getRotation()) {
            case Surface.ROTATION_90:
                x = SensorManager.AXIS_Y;
                y = SensorManager.AXIS_MINUS_X;
                break;
            case Surface.ROTATION_180:
                x = SensorManager.AXIS_MINUS_X;
                y = SensorManager.AXIS_MINUS_Y;
                break;
            case Surface.ROTATION_270:
                x = SensorManager.AXIS_MINUS_Y;
                y = SensorManager.AXIS_X;
                break;
            default:
        }
        SensorManager.remapCoordinateSystem(rotation, x, y, screen);
        SensorManager.getOrientation(screen, angles);
        double heading = (Math.toDegrees(angles[0]) + 360) % 360;
        double change = Math.abs(((heading - sent + 540) % 360) - 180);
        if (change < STEP_DEG) return;
        sent = heading;
        notifyListeners("heading", new JSObject().put("heading", heading));
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}
}
