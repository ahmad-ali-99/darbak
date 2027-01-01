package iq.darbak.maps.car;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.car.app.CarAppService;
import androidx.car.app.Screen;
import androidx.car.app.Session;
import androidx.car.app.validation.HostValidator;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.lifecycle.DefaultLifecycleObserver;
import androidx.lifecycle.LifecycleOwner;
import iq.darbak.maps.R;

public class DarbakCarService extends CarAppService {
    @NonNull @Override public HostValidator createHostValidator() {
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) return HostValidator.ALLOW_ALL_HOSTS_VALIDATOR;
        return new HostValidator.Builder(getApplicationContext()).addAllowedHosts(androidx.car.app.R.array.hosts_allowlist_sample).build();
    }
    /** the phone is in a pocket with its screen off: without this, Android stops giving us the position */
    private void stay() {
        try {
            if (Build.VERSION.SDK_INT >= 26) getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("car", "شاشة السيارة", NotificationManager.IMPORTANCE_LOW));
            Notification n = new NotificationCompat.Builder(this, "car").setSmallIcon(R.drawable.ic_mark).setColor(0xFF0A7F8C).setContentTitle("دربك يعمل على شاشة السيارة").setOngoing(true).setCategory(NotificationCompat.CATEGORY_NAVIGATION).build();
            ServiceCompat.startForeground(this, 77, n, Build.VERSION.SDK_INT >= 29 && MapScreen.canLocate(this) ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0);
        } catch (Exception e) { android.util.Log.w("Darbak", "car service stays in the background: " + e); }
    }
    @NonNull @Override public Session onCreateSession() {
        return new Session() {
            private MapScreen map;
            { getLifecycle().addObserver(new DefaultLifecycleObserver() { @Override public void onDestroy(@NonNull LifecycleOwner o) { ServiceCompat.stopForeground(DarbakCarService.this, ServiceCompat.STOP_FOREGROUND_REMOVE); } }); }
            @NonNull @Override public Screen onCreateScreen(@NonNull Intent i) { stay(); map = new MapScreen(getCarContext()); map.open(i); return map; }
            /** "navigate to ..." from the assistant or another app */
            @Override public void onNewIntent(@NonNull Intent i) { if (map != null) { getCarContext().getCarService(androidx.car.app.ScreenManager.class).popToRoot(); map.open(i); } }
            @Override public void onCarConfigurationChanged(@NonNull Configuration c) { if (map != null) map.light(); }
        };
    }
}
