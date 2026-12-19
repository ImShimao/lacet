package fr.lacet.app;

import android.content.Context;
import android.os.BatteryManager;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** L'état du téléphone pendant une sortie, pour le rapport : le pendant de `PhonePlugin.swift`. */
@CapacitorPlugin(name = "Phone")
public class PhonePlugin extends Plugin {

    @PluginMethod
    public void status(PluginCall call) {
        Context context = getContext();
        BatteryManager battery = (BatteryManager) context.getSystemService(Context.BATTERY_SERVICE);
        PowerManager power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        JSObject result = new JSObject()
            .put("charging", battery.isCharging())
            .put("lowPower", power.isPowerSaveMode())
            .put("model", Build.MANUFACTURER + " " + Build.MODEL)
            .put("android", Build.VERSION.RELEASE);
        int level = battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
        if (level >= 0 && level <= 100) result.put("battery", level);
        // Le rapport compte la chaleur de 0 à 3, Android de 0 à 6.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            result.put("thermal", Math.min(3, power.getCurrentThermalStatus()));
        }
        int brightness = Settings.System.getInt(context.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, -1);
        if (brightness >= 0) result.put("brightness", Math.min(100, Math.round(brightness / 2.55f)));
        call.resolve(result);
    }
}
