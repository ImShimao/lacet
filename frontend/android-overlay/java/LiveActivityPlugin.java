package fr.lacet.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.PathParser;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONObject;

/**
 * La sortie sur l'écran verrouillé : ce que fait l'activité en direct de l'iPhone
 * (`LiveActivityPlugin.swift`), par une notification silencieuse. Le nom du module
 * reste celui d'iOS : l'interface parle aux deux par les mêmes appels (`native.js`),
 * et envoie les mêmes mots, déjà écrits (`lockScreen.js`).
 *
 * Android garde l'habillage de ses notifications : on y choisit les mots, le dessin,
 * la ligne du parcours (Android 16) et un bouton.
 */
@CapacitorPlugin(
    name = "LiveActivity",
    permissions = @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
)
public class LiveActivityPlugin extends Plugin {

    private static final String CHANNEL = "sortie";
    private static final String WATCH_CHANNEL = "montre";
    // Celle du GPS, qu'Android impose pendant la sortie (`NOTIFICATION_ID` du module
    // background-geolocation). On écrit par-dessus : une seule notification, pas deux.
    private static final int RUN_ID = 28351;
    // Le bilan : celle du GPS disparaît avec lui.
    private static final int FAREWELL_ID = 1;
    private static final int TURN_ID = 2;
    private static final long FAREWELL_MS = 15 * 60 * 1000L;

    private JSObject words = new JSObject();
    private int color;
    // Une mise à jour en retard reposerait la notification d'une sortie finie.
    private boolean running = false;

    /** « Pause » ou « Reprendre », touché dans la notification : l'écran de course l'écoute (`onPauseButton`). */
    private final BroadcastReceiver pauseButton = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            notifyListeners("pause", new JSObject().put("paused", intent.getBooleanExtra("paused", true)));
        }
    };

    private String pauseAction() {
        return getContext().getPackageName() + ".PAUSE";
    }

    @Override
    protected void handleOnDestroy() {
        getContext().unregisterReceiver(pauseButton);
    }

    @Override
    public void load() {
        ContextCompat.registerReceiver(getContext(), pauseButton, new IntentFilter(pauseAction()), ContextCompat.RECEIVER_NOT_EXPORTED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // Importance normale, mais muette : en « basse », plusieurs marques
            // cachent la notification de l'écran verrouillé, son seul intérêt.
            createChannel(CHANNEL, R.string.run_channel);
            createChannel(WATCH_CHANNEL, R.string.watch_channel);
        }
        // Une sortie coupée net laisserait son bilan ou son virage affiché.
        manager().cancel(FAREWELL_ID);
        manager().cancel(TURN_ID);
    }

    private void createChannel(String id, int name) {
        NotificationChannel channel = new NotificationChannel(id, getContext().getString(name), NotificationManager.IMPORTANCE_DEFAULT);
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        manager().createNotificationChannel(channel);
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
        running = true;
        manager().cancel(FAREWELL_ID);
        show(call);
        call.resolve(new JSObject().put("started", true));
    }

    @PluginMethod
    public void update(PluginCall call) {
        if (running && enabled()) show(call);
        call.resolve();
    }

    /** Termine : sur le bilan, laissé un quart d'heure, ou tout de suite. */
    @PluginMethod
    public void end(PluginCall call) {
        running = false;
        manager().cancel(RUN_ID);
        manager().cancel(TURN_ID);
        if (call.getBoolean("done", false) && enabled()) farewell(call);
        call.resolve();
    }

    /** Le droit d'envoyer des notifications, demandé quand on allume « Virages sur ta montre ». */
    @PluginMethod
    public void allowNotices(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "noticesAnswered");
        } else {
            noticesAnswered(call);
        }
    }

    @PermissionCallback
    private void noticesAnswered(PluginCall call) {
        call.resolve(new JSObject().put("granted", enabled()));
    }

    /**
     * Le prochain virage dans une notification à part : une montre recopie celles qui
     * arrivent, pas celle, permanente, de la sortie.
     */
    @PluginMethod
    public void notifyTurn(PluginCall call) {
        if (running && enabled()) {
            manager().notify(TURN_ID, builder(WATCH_CHANNEL, call.getString("title", ""), call.getString("body", "")).setTimeoutAfter(30_000).build());
        }
        call.resolve();
    }

    /** Ce que l'écran verrouillé peut afficher, pour « Mon compte » (`LockScreenProblem`). */
    @PluginMethod
    public void status(PluginCall call) {
        // Pas encore demandée, l'autorisation n'est pas un problème à signaler.
        boolean refused = Build.VERSION.SDK_INT >= 33
            ? getPermissionState("notifications") == PermissionState.DENIED
            : !enabled();
        call.resolve(new JSObject().put("supported", true).put("enabled", !refused).put("extension", true));
    }

    private NotificationCompat.Builder builder(String channel, String title, String text) {
        Intent open = new Intent(getContext(), MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return new NotificationCompat.Builder(getContext(), channel)
            .setSmallIcon(R.drawable.ic_stat_lacet)
            .setColor(color)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(PendingIntent.getActivity(getContext(), 0, open, PendingIntent.FLAG_IMMUTABLE))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
            .setShowWhen(false);
    }

    private void show(PluginCall call) {
        String tone = call.getString("tone", "none");
        boolean paused = call.getBoolean("paused", false);
        String km = call.getString("km", "") + " " + call.getString("unit", "");
        String left = plain(call.getString("left", ""));
        // Sans bandeau, en course libre, les kilomètres prennent sa place.
        boolean banner = !tone.equals("none");
        String title = banner ? join(call.getString("title", ""), call.getString("line", "")) : join(km, figure(call, 1, " "));
        double progress = Math.min(1, Math.max(0, call.getDouble("progress", 0.0)));

        NotificationCompat.Builder builder = builder(CHANNEL, title, banner ? join(km, left) : left)
            .setSubText(plain(call.getString("right", "")))
            .setLargeIcon(drawing(call.getString("glyph", ""), tone))
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            // Android 16 : la sortie dans la barre d'état, « 120 m » à côté du logo.
            .setRequestPromotedOngoing(true)
            .setShortCriticalText(call.getString("short", ""))
            .addAction(0, words.getString(paused ? "resume" : "pause", ""), pauseIntent(!paused));
        if (!paused && call.getDouble("since") != null) {
            builder.setShowWhen(true).setUsesChronometer(true).setWhen(call.getDouble("since").longValue());
        }
        // Une course libre n'a pas de bout : pas de ligne à remplir.
        if (banner || progress < 1) {
            int at = (int) Math.round(progress * RunLine.LENGTH);
            if (Build.VERSION.SDK_INT >= 36) {
                NotificationCompat.ProgressStyle line = new NotificationCompat.ProgressStyle().setProgress(at);
                for (int[] part : RunLine.segments(watch(call))) {
                    line.addProgressSegment(new NotificationCompat.ProgressStyle.Segment(part[0]).setColor(part[1]));
                }
                builder.setStyle(line);
            } else {
                builder.setProgress(RunLine.LENGTH, at, false);
            }
        }
        manager().notify(RUN_ID, builder.build());
    }

    private void farewell(PluginCall call) {
        String title = join(call.getString("title", ""), figure(call, 0, null));
        manager().notify(
            FAREWELL_ID,
            builder(CHANNEL, title, join(figure(call, 1, " "), figure(call, 2, " ")))
                .setLargeIcon(drawing("finish", "blue"))
                .setSilent(true)
                .setAutoCancel(true)
                .setTimeoutAfter(FAREWELL_MS)
                .build()
        );
    }

    private PendingIntent pauseIntent(boolean wanted) {
        Intent tap = new Intent(pauseAction()).setPackage(getContext().getPackageName()).putExtra("paused", wanted);
        return PendingIntent.getBroadcast(getContext(), wanted ? 1 : 2, tap, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Le chiffre `index` du bloc, suivi de son unité si `gap` n'est pas nul. */
    private static String figure(PluginCall call, int index, String gap) {
        JSArray figures = call.getArray("figures", new JSArray());
        JSONObject shown = figures.optJSONObject(index);
        if (shown == null) return "";
        String unit = shown.optString("unit");
        return shown.optString("value") + (gap == null || unit.isEmpty() ? "" : gap + unit);
    }

    private static double[][] watch(PluginCall call) {
        JSArray list = call.getArray("watch", new JSArray());
        double[][] parts = new double[list.length()][];
        for (int i = 0; i < parts.length; i++) {
            JSONObject part = list.optJSONObject(i);
            if (part == null) part = new JSONObject();
            parts[i] = new double[] { part.optDouble("from", 0), part.optDouble("to", 0), part.optBoolean("red") ? 1 : 0 };
        }
        return parts;
    }

    /** L'interface entoure d'étoiles ce que l'iPhone écrit en gras. */
    private static String plain(String text) {
        return text.replace("*", "");
    }

    private static String join(String a, String b) {
        return a.isEmpty() || b.isEmpty() ? a + b : a + " · " + b;
    }

    /** Le dessin du bandeau, sur sa couleur : la grande icône de la notification. */
    private Bitmap drawing(String glyph, String tone) {
        int side = 192;
        Bitmap bitmap = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(tone.equals("warn") ? RunLine.YELLOW : tone.equals("dark") ? 0xFF323A46 : color);
        canvas.drawRoundRect(0, 0, side, side, side * 0.22f, side * 0.22f, paint);
        paint.setColor(tone.equals("warn") ? 0xFF1C1600 : 0xFFFFFFFF);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStrokeJoin(Paint.Join.ROUND);
        paint.setStrokeWidth(2.6f);
        // Les tracés de l'app tiennent dans un carré de 24.
        float scale = side * 0.68f / 24;
        canvas.translate(side * 0.16f, side * 0.16f);
        canvas.scale(scale, scale);
        canvas.drawPath(PathParser.createPathFromPathData(outline(glyph)), paint);
        return bitmap;
    }

    /** Les tracés d'`Icon.jsx`, pour les noms de `lockScreen.js`. */
    private static String outline(String glyph) {
        switch (glyph) {
            case "left":
            case "sharp_left":
                return "M18 21v-8a4 4 0 0 0-4-4H7M10.5 5.5l-4 3.5 4 3.5";
            case "right":
            case "sharp_right":
                return "M6 21v-8a4 4 0 0 1 4-4h7M13.5 5.5l4 3.5-4 3.5";
            case "slight_left":
                return "M18 18L6.5 6.5M6.5 14V6.5H14";
            case "slight_right":
                return "M6 18L17.5 6.5M10 6.5h7.5V14";
            case "uturn":
                return "M17 20V10a5 5 0 0 0-10 0v8M4 15l3 3 3-3";
            case "lap":
            case "reroute":
                return "M20.5 12a8.5 8.5 0 1 1-2.9-6.4M20.5 4v5.5H15";
            case "finish":
                return "M6 21V3.5M6 4.5h12l-2.6 4 2.6 4H6";
            case "stray":
            case "gps":
                return "M12 5v9M12 19v0.1";
            case "pause":
                return "M8.5 5v14M15.5 5v14";
            case "free":
                // Le fil du logo (`Logo.jsx`), ramené de 64 à 24.
                return "M1 19.7C9.8 19.1 17.8 17.3 17.8 10.1A5.8 5.8 0 0 0 6.2 10.1C6.2 17.3 14.2 19.1 23 19.7";
            default:
                return "M12 21V5M7.5 9.5L12 5l4.5 4.5";
        }
    }

    /** Les accents d'« Apparence », comme `lacetShade` dans `RunViews.swift`. */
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
