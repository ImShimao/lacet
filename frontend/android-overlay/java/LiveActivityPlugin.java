package fr.lacet.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.text.DateFormat;
import java.util.Date;

/**
 * La consigne à venir et l'heure d'arrivée sur l'écran verrouillé : ce que fait
 * l'activité en direct de l'iPhone (`LiveActivityPlugin.swift`), par une
 * notification silencieuse. Le nom du module reste celui d'iOS : l'interface
 * parle aux deux par les mêmes appels (`native.js`).
 *
 * Elle s'ajoute à celle du GPS, qu'Android impose et dont le texte est fixe.
 */
@CapacitorPlugin(
    name = "LiveActivity",
    permissions = @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
)
public class LiveActivityPlugin extends Plugin {

    private static final String CHANNEL = "sortie";
    private static final int ID = 1;
    private static final long FAREWELL_MS = 15 * 60 * 1000L;

    private JSObject words = new JSObject();
    private int color;

    @Override
    public void load() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // Importance normale, mais muette : en « basse », plusieurs marques
            // cachent la notification de l'écran verrouillé, son seul intérêt.
            NotificationChannel channel = new NotificationChannel(
                CHANNEL,
                getContext().getString(R.string.run_channel),
                NotificationManager.IMPORTANCE_DEFAULT
            );
            channel.setSound(null, null);
            channel.enableVibration(false);
            channel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
            manager().createNotificationChannel(channel);
        }
        // Une sortie coupée net laisserait sa dernière consigne affichée.
        manager().cancel(ID);
    }

    /** Toujours vrai : l'autorisation se demande au départ, dans `start`. */
    @PluginMethod
    public void available(PluginCall call) {
        call.resolve(new JSObject().put("available", true));
    }

    @PluginMethod
    public void start(PluginCall call) {
        // Avant Android 13, aucune autorisation à demander.
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "begin");
        } else {
            begin(call);
        }
    }

    @PermissionCallback
    private void begin(PluginCall call) {
        if (!enabled()) {
            call.resolve(new JSObject().put("started", false).put("reason", "notifications coupées"));
            return;
        }
        words = call.getObject("words", new JSObject());
        color = shade(call.getString("accent", ""));
        show(call, false);
        call.resolve(new JSObject().put("started", true));
    }

    @PluginMethod
    public void update(PluginCall call) {
        if (enabled()) show(call, false);
        call.resolve();
    }

    /** Termine : sur le bilan, laissé un quart d'heure, ou tout de suite. */
    @PluginMethod
    public void end(PluginCall call) {
        if (call.getString("instruction") != null && enabled()) show(call, true);
        else manager().cancel(ID);
        call.resolve();
    }

    /** Ce que l'écran verrouillé peut afficher, pour « Mon compte » (`LockScreenSetting`). */
    @PluginMethod
    public void status(PluginCall call) {
        // Pas encore demandée, l'autorisation n'est pas un problème à signaler.
        boolean refused = Build.VERSION.SDK_INT >= 33
            ? getPermissionState("notifications") == PermissionState.DENIED
            : !enabled();
        call.resolve(new JSObject().put("supported", true).put("enabled", !refused).put("extension", true));
    }

    private void show(PluginCall call, boolean finished) {
        boolean off = call.getBoolean("offRoute", false);
        boolean paused = call.getBoolean("paused", false);
        String distance = call.getString("distance", "");
        String title = off
            ? "⚠ " + words.getString("offRoute", "")
            : paused
                ? words.getString("paused", "")
                : arrow(call.getString("turn", "")) + " " + distance;
        String instruction = off ? words.getString("back", "") : call.getString("instruction", "");
        String left = words.getString("left", "") + " " + call.getString("remaining", "");
        // En pause, l'arrivée filerait : on ne la dit pas.
        String detail = paused || finished
            ? left
            : left + " · " + words.getString("arrival", "") + " " + clock(call.getDouble("arrival", 0.0));

        Intent open = new Intent(getContext(), MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(getContext(), CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_lacet)
            .setColor(color)
            .setContentTitle(title)
            .setContentText(instruction)
            .setContentIntent(PendingIntent.getActivity(getContext(), 0, open, PendingIntent.FLAG_IMMUTABLE))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setSilent(true)
            .setOngoing(!finished);
        if (finished) {
            builder.setAutoCancel(true).setTimeoutAfter(FAREWELL_MS);
        } else {
            builder
                .setSubText(detail)
                .setProgress(1000, (int) Math.round(1000 * call.getDouble("progress", 0.0)), false);
        }
        manager().notify(ID, builder.build());
    }

    private String clock(double ms) {
        return DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date((long) ms));
    }

    /** Les mêmes virages que `symbol(for:)`, dans `LacetWidgets.swift`. */
    private static String arrow(String turn) {
        switch (turn) {
            case "left":
            case "sharp_left":
                return "←";
            case "right":
            case "sharp_right":
                return "→";
            case "slight_left":
                return "↖";
            case "slight_right":
                return "↗";
            case "uturn":
                return "↩";
            case "lap":
                return "↻";
            case "finish":
                return "🏁";
            default:
                return "↑";
        }
    }

    /** Les accents d'« Apparence », comme `lacetShade` dans `LacetWidgets.swift`. */
    private static int shade(String accent) {
        switch (accent) {
            case "violet":
                return 0xFF8447F0;
            case "rose":
                return 0xFFDB2A72;
            case "green":
                return 0xFF178745;
            default:
                return 0xFF2F6DF2;
        }
    }

    private boolean enabled() {
        return NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
    }

    private NotificationManager manager() {
        return (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
    }
}
