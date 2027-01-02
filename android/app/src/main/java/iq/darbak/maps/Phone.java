package iq.darbak.maps;

import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.BatteryManager;
import android.os.Build;
import android.speech.RecognizerIntent;
import android.view.HapticFeedbackConstants;
import android.view.WindowManager;
import androidx.activity.result.ActivityResult;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;

/** What a web page cannot do by itself: a voice that lowers the music, hearing a spoken place, the next turn on a locked screen, and keeping the screen on. */
@CapacitorPlugin(name = "Phone", permissions = @Permission(alias = "notes", strings = { "android.permission.POST_NOTIFICATIONS" }))
public class Phone extends Plugin {
    /** the notice of the location service: while navigating, the next turn is written into it */
    private static final int TRIP = 28351; private static final String CH = "trip", RING = "ring"; static final String ACT = "iq.darbak.maps.ACT";
    private Voice voice;
    private final BroadcastReceiver acts = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { JSObject o = new JSObject(); o.put("a", String.valueOf(i.getStringExtra("a"))); notifyListeners("act", o); } };

    @Override public void load() {
        voice = new Voice(getContext()); ContextCompat.registerReceiver(getContext(), acts, new IntentFilter(ACT), ContextCompat.RECEIVER_NOT_EXPORTED);
        if (Build.VERSION.SDK_INT >= 26) { NotificationChannel c = new NotificationChannel(CH, "الملاحة", NotificationManager.IMPORTANCE_LOW); c.setShowBadge(false); getContext().getSystemService(NotificationManager.class).createNotificationChannel(c); }
    }
    @Override protected void handleOnDestroy() { try { getContext().unregisterReceiver(acts); } catch (IllegalArgumentException e) { /* already gone */ } voice.close(); getContext().stopService(new Intent(getContext(), CallService.class)); super.handleOnDestroy(); }

    /** a screen bolted into a dashboard: it says so, or it has no battery, or it cannot feel being moved */
    static boolean unit(Context c) {
        PackageManager p = c.getPackageManager(); if ((c.getResources().getConfiguration().uiMode & Configuration.UI_MODE_TYPE_MASK) == Configuration.UI_MODE_TYPE_CAR || p.hasSystemFeature(PackageManager.FEATURE_AUTOMOTIVE)) return true;
        Intent b = c.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED)); if (b != null && !b.getBooleanExtra(BatteryManager.EXTRA_PRESENT, true)) return true;
        return !p.hasSystemFeature(PackageManager.FEATURE_SENSOR_ACCELEROMETER) && c.getResources().getConfiguration().smallestScreenWidthDp >= 400;
    }
    @PluginMethod public void info(PluginCall call) { JSObject o = new JSObject(); o.put("unit", unit(getContext())); o.put("mic", true); o.put("calls", true); o.put("arabic", voice.arabic() == null ? org.json.JSONObject.NULL : voice.arabic()); call.resolve(o); }
    /** the map is on the screen: the opening picture may leave */
    @PluginMethod public void up(PluginCall call) { MainActivity.shown = true; call.resolve(); }

    @PluginMethod public void say(PluginCall call) { voice.say(call.getString("text", "")); call.resolve(); }
    /** a friend is speaking: the music goes down until they finish */
    @PluginMethod public void duck(PluginCall call) { voice.duck(Boolean.TRUE.equals(call.getBoolean("on", false))); call.resolve(); }
    @PluginMethod public void hush(PluginCall call) { voice.hush(); call.resolve(); }
    /** the phone's page for adding a voice */
    @PluginMethod public void voices(PluginCall call) {
        for (String a : new String[] { "com.android.settings.TTS_SETTINGS", android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS, android.provider.Settings.ACTION_SETTINGS }) try { getActivity().startActivity(new Intent(a)); break; } catch (Exception e) { /* the next one */ }
        call.resolve();
    }
    /** the phone's own listening window; it asks for the microphone itself */
    @PluginMethod public void hear(PluginCall call) {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar-IQ").putExtra(RecognizerIntent.EXTRA_PROMPT, "إلى أين؟").putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        if (i.resolveActivity(getContext().getPackageManager()) == null) { call.reject("none"); return; } startActivityForResult(call, i, "heard");
    }
    @ActivityCallback private void heard(PluginCall call, ActivityResult r) {
        if (call == null) return; ArrayList<String> l = r.getResultCode() == Activity.RESULT_OK && r.getData() != null ? r.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null; JSObject o = new JSObject(); o.put("text", l == null || l.isEmpty() ? "" : l.get(0)); call.resolve(o);
    }
    @PluginMethod public void awake(PluginCall call) { boolean on = Boolean.TRUE.equals(call.getBoolean("on", false)); getActivity().runOnUiThread(() -> { if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }); call.resolve(); }
    /** a light touch under the finger, if the person has not switched that off */
    @PluginMethod public void tick(PluginCall call) { getActivity().runOnUiThread(() -> getActivity().getWindow().getDecorView().performHapticFeedback(Build.VERSION.SDK_INT >= 27 ? HapticFeedbackConstants.TEXT_HANDLE_MOVE : HapticFeedbackConstants.KEYBOARD_TAP)); call.resolve(); }

    /** may we show the next turn outside the app? Asked when the first trip begins, when the reason is plain */
    @PluginMethod public void allow(PluginCall call) { if (Build.VERSION.SDK_INT < 33 || getPermissionState("notes") == PermissionState.GRANTED || getPermissionState("notes") == PermissionState.DENIED) call.resolve(); else requestPermissionForAlias("notes", call, "asked"); }
    @PermissionCallback private void asked(PluginCall call) { call.resolve(); }

    public static int picture(String k) {
        switch (k) {
            case "right": case "sharp-right": return R.drawable.car_right; case "left": case "sharp-left": return R.drawable.car_left;
            case "keep-right": case "exit-right": return R.drawable.car_keep_right; case "keep-left": case "exit-left": return R.drawable.car_keep_left;
            case "uturn": return R.drawable.car_uturn; case "roundabout": return R.drawable.car_round; case "arrive": case "stop": return R.drawable.car_flag; default: return R.drawable.car_up;
        }
    }
    /** ring: somebody calls while the app is out of sight; live: talking; empty: over */
    @PluginMethod public void call(PluginCall call) {
        String state = call.getString("state", ""), name = call.getString("name", ""); Context c = getContext(); NotificationManager m = c.getSystemService(NotificationManager.class); call.resolve();
        if (!state.equals("ring")) m.cancel(78); Intent talk = new Intent(c, CallService.class).putExtra("name", name);
        if (state.equals("live")) { try { ContextCompat.startForegroundService(c, talk); } catch (Exception e) { android.util.Log.w("Darbak", "call service: " + e); } return; } if (state.isEmpty()) { c.stopService(talk); return; } if (!state.equals("ring")) return;
        if (Build.VERSION.SDK_INT >= 26 && m.getNotificationChannel(RING) == null) { NotificationChannel n = new NotificationChannel(RING, "مكالمة واردة", NotificationManager.IMPORTANCE_HIGH); n.setSound(android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_RINGTONE), new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build()); n.enableVibration(true); n.setVibrationPattern(new long[] { 0, 700, 500, 700, 500 }); n.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC); m.createNotificationChannel(n); }
        int now = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT; PendingIntent open = PendingIntent.getActivity(c, 7, new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), now), yes = PendingIntent.getActivity(c, 8, new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("darbak:answer"), c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), now), no = PendingIntent.getBroadcast(c, 9, new Intent(ACT).setPackage(c.getPackageName()).putExtra("a", "decline"), now);
        android.app.Notification n = new NotificationCompat.Builder(c, RING).setSmallIcon(R.drawable.ic_mark).setColor(0xFF1A9C5B).setContentTitle(name).setContentText("مكالمة صوتية في دربك").setPriority(NotificationCompat.PRIORITY_MAX).setCategory(NotificationCompat.CATEGORY_CALL).setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setOngoing(true).setTimeoutAfter(46_000).setContentIntent(open).addAction(0, "رد", yes).addAction(0, "رفض", no).build(); n.flags |= android.app.Notification.FLAG_INSISTENT;
        try { m.notify(78, n); } catch (SecurityException e) { /* notifications are off */ }
    }
    @PluginMethod public void trip(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false)); Context c = getContext(); ((MainActivity) getActivity()).driving(on); call.resolve(); if (!on) return;
        int now = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT; Intent open = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CH).setSmallIcon(picture(call.getString("icon", ""))).setColor(0xFF0A7F8C).setContentTitle(call.getString("title", "")).setContentText(call.getString("text", "")).setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false).setCategory(NotificationCompat.CATEGORY_NAVIGATION).setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(PendingIntent.getActivity(c, 1, open, now)).addAction(0, "إنهاء الملاحة", PendingIntent.getBroadcast(c, 2, new Intent(ACT).setPackage(c.getPackageName()).putExtra("a", "stop"), now))
            .setStyle(new NotificationCompat.ProgressStyle().addProgressSegment(new NotificationCompat.ProgressStyle.Segment(100).setColor(0xFF12C2CC)).setProgress(Math.max(0, Math.min(100, call.getInt("at", 0))))).setShortCriticalText(call.getString("short", "")).setRequestPromotedOngoing(true);
        try { c.getSystemService(NotificationManager.class).notify(TRIP, b.build()); } catch (SecurityException e) { /* not allowed: the trip goes on without it */ }
    }
}
