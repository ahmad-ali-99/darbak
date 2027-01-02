package iq.darbak.maps;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/** A call goes on while the screen is off or another app is open. Music pauses until it ends. */
public class CallService extends Service {
    private static final String CH = "call"; private PowerManager.WakeLock awake; private AudioFocusRequest ask;
    @Override public IBinder onBind(Intent i) { return null; }
    @Override public int onStartCommand(Intent i, int flags, int id) {
        int now = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 26) getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CH, "المكالمة الجارية", NotificationManager.IMPORTANCE_LOW));
        Notification n = new NotificationCompat.Builder(this, CH).setSmallIcon(R.drawable.ic_mark).setColor(0xFF0A7F8C).setContentTitle("مكالمة مع " + (i == null ? "" : i.getStringExtra("name"))).setOngoing(true).setUsesChronometer(true).setWhen(System.currentTimeMillis()).setCategory(NotificationCompat.CATEGORY_CALL)
            .setContentIntent(PendingIntent.getActivity(this, 5, new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), now)).addAction(0, "إنهاء المكالمة", PendingIntent.getBroadcast(this, 6, new Intent(Phone.ACT).setPackage(getPackageName()).putExtra("a", "hangup"), now)).build();
        try { ServiceCompat.startForeground(this, 79, n, Build.VERSION.SDK_INT >= 30 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : 0); } catch (Exception e) { android.util.Log.w("Darbak", "the call stays with the screen: " + e); stopSelf(); return START_NOT_STICKY; }
        if (awake == null) { awake = ((PowerManager) getSystemService(Context.POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "darbak:call"); awake.acquire(3_700_000); }
        if (Build.VERSION.SDK_INT >= 26 && ask == null) { ask = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()).build(); getSystemService(AudioManager.class).requestAudioFocus(ask); }
        return START_NOT_STICKY;
    }
    @Override public void onTaskRemoved(Intent i) { stopSelf(); }
    @Override public void onDestroy() { if (awake != null && awake.isHeld()) awake.release(); if (Build.VERSION.SDK_INT >= 26 && ask != null) getSystemService(AudioManager.class).abandonAudioFocusRequest(ask); super.onDestroy(); }
}
