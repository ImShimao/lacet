package fr.lacet.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * La voix du guidage, et la musique qui baisse le temps d'une consigne : le
 * pendant de `VoicePlugin.swift`.
 *
 * Même règle que sur iPhone : la musique remonte quand la synthèse n'a plus rien
 * à dire, vérifié sur la synthèse elle-même et non sur un compte de phrases. Une
 * consigne qui en coupe une autre faisait perdre une fin de phrase, et la
 * musique restait en sourdine jusqu'au bout de la sortie.
 *
 * Pas de méthode `voices` : les voix d'Android portent des noms de code
 * (« fr-fr-x-frc-local »). La liste de « Mon compte › Voix » ne s'y montre donc
 * pas : la voix d'Android se choisit dans les paramètres de la tablette.
 */
@CapacitorPlugin(name = "Voice")
public class VoicePlugin extends Plugin {

    private static final long TAIL_MS = 350;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable restore = this::raiseOthers;
    // Les phrases arrivées avant que la synthèse soit prête. Fil principal seulement.
    private final List<Runnable> waiting = new ArrayList<>();
    private TextToSpeech tts;
    private boolean ready = false;
    private AudioManager audio;
    private AudioFocusRequest focus;
    private int utterance = 0;

    private final AudioAttributes attributes = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
        .build();

    @Override
    public void load() {
        audio = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        start();
    }

    private void start() {
        tts = new TextToSpeech(getContext(), status -> main.post(() -> {
            if (status != TextToSpeech.SUCCESS) {
                // Aucune synthèse installée : on réessaie à la prochaine phrase.
                waiting.clear();
                tts = null;
                return;
            }
            ready = true;
            tts.setAudioAttributes(attributes);
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override
                public void onStart(String id) {}

                @Override
                public void onDone(String id) {
                    main.post(VoicePlugin.this::scheduleRestore);
                }

                @Override
                public void onError(String id) {
                    main.post(VoicePlugin.this::scheduleRestore);
                }

                @Override
                public void onStop(String id, boolean interrupted) {
                    main.post(VoicePlugin.this::scheduleRestore);
                }
            });
            for (Runnable phrase : waiting) phrase.run();
            waiting.clear();
        }));
    }

    /** Dit une phrase. `flush` (par défaut) coupe celle en cours ; sans lui, elle attend son tour. */
    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (text.isEmpty()) {
            call.resolve();
            return;
        }
        boolean flush = call.getBoolean("flush", true);
        boolean pause = "pause".equals(call.getString("music"));
        float volume = (float) Math.min(1, Math.max(0.1, call.getDouble("volume", 1.0)));
        float rate = call.getDouble("rate", 1.0).floatValue();
        Locale locale = Locale.forLanguageTag(call.getString("lang", "fr-FR"));
        main.post(() -> {
            Runnable phrase = () -> say(text, flush, pause, volume, rate, locale);
            if (ready) {
                phrase.run();
            } else {
                // Une consigne urgente remplace celles qui attendaient encore : périmées.
                if (flush) waiting.clear();
                waiting.add(phrase);
                if (tts == null) start();
            }
            call.resolve();
        });
    }

    private void say(String text, boolean flush, boolean pause, float volume, float rate, Locale locale) {
        lowerOthers(pause);
        tts.setLanguage(locale);
        tts.setSpeechRate(rate);
        Bundle params = new Bundle();
        params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, volume);
        int mode = flush ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD;
        if (tts.speak(text, mode, params, "lacet-" + utterance++) == TextToSpeech.ERROR) scheduleRestore();
    }

    /** Se tait, et rend le son aux autres. */
    @PluginMethod
    public void stop(PluginCall call) {
        main.post(() -> {
            waiting.clear();
            if (ready) tts.stop();
            scheduleRestore();
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        main.removeCallbacksAndMessages(null);
        abandon();
        if (tts != null) tts.shutdown();
    }

    // === la musique =============================================================

    private void lowerOthers(boolean pause) {
        main.removeCallbacks(restore);
        int gain = pause ? AudioManager.AUDIOFOCUS_GAIN_TRANSIENT : AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (focus != null && focus.getFocusGain() == gain) return;
            abandon();
            focus = new AudioFocusRequest.Builder(gain).setAudioAttributes(attributes).build();
            audio.requestAudioFocus(focus);
        } else {
            audio.requestAudioFocus(null, AudioManager.STREAM_MUSIC, gain);
        }
    }

    private void scheduleRestore() {
        main.removeCallbacks(restore);
        main.postDelayed(restore, TAIL_MS);
    }

    private void raiseOthers() {
        // Une phrase en file, ou une nouvelle : on repasse plus tard.
        if (ready && tts.isSpeaking()) {
            scheduleRestore();
            return;
        }
        abandon();
    }

    private void abandon() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (focus != null) audio.abandonAudioFocusRequest(focus);
            focus = null;
        } else {
            audio.abandonAudioFocus(null);
        }
    }
}
