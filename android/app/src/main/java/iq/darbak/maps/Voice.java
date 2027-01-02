package iq.darbak.maps;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import java.util.Locale;

/** Arabic guidance for the phone and the car. Music goes quiet while it speaks, and comes back after. */
public final class Voice implements TextToSpeech.OnInitListener {
    private static final AudioAttributes HOW = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
    private final AudioManager sound; private TextToSpeech engine; private AudioFocusRequest ask; private String first; private int n; private volatile String last = "";
    /** null until the phone has answered */
    private volatile Boolean arabic;

    public Voice(Context c) { sound = c.getSystemService(AudioManager.class); engine = new TextToSpeech(c.getApplicationContext(), this); }
    @Override public void onInit(int status) {
        TextToSpeech e = engine; if (e == null) return; if (status != TextToSpeech.SUCCESS) { arabic = false; return; }
        arabic = e.setLanguage(new Locale("ar")) >= TextToSpeech.LANG_AVAILABLE; e.setAudioAttributes(HOW);
        e.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { }
            @Override public void onDone(String id) { if (id.equals(last)) quiet(); }
            @Override public void onError(String id) { if (id.equals(last)) quiet(); }
        });
        if (first != null) { String s = first; first = null; say(s); }
    }
    public Boolean arabic() { return arabic; }
    /** the newest sentence replaces the one before: an old turn is worth nothing */
    public void say(String s) {
        if (engine == null || s == null || s.isEmpty()) return; if (arabic == null) { first = s; return; } if (!arabic) return;
        loud();
        last = "d" + ++n; if (engine.speak(s, TextToSpeech.QUEUE_FLUSH, null, last) != TextToSpeech.SUCCESS) quiet();
    }
    private volatile boolean friend;
    public void duck(boolean on) { friend = on; if (on) loud(); else if (engine == null || !engine.isSpeaking()) quiet(); }
    private void loud() { if (Build.VERSION.SDK_INT >= 26) { if (ask == null) ask = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(HOW).build(); sound.requestAudioFocus(ask); } }
    private void quiet() { if (!friend && Build.VERSION.SDK_INT >= 26 && ask != null) sound.abandonAudioFocusRequest(ask); }
    public void hush() { if (engine != null) engine.stop(); quiet(); }
    public void close() { hush(); if (engine != null) engine.shutdown(); engine = null; }
}
