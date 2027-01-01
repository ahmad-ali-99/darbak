package iq.darbak.maps.car;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.content.pm.PackageManager;
import android.text.SpannableString;
import androidx.annotation.NonNull;
import androidx.car.app.CarContext;
import androidx.car.app.CarToast;
import androidx.car.app.Screen;
import androidx.car.app.model.Action;
import androidx.car.app.model.ActionStrip;
import androidx.car.app.model.CarColor;
import androidx.car.app.model.CarIcon;
import androidx.car.app.model.DateTimeWithZone;
import androidx.car.app.model.Distance;
import androidx.car.app.model.Template;
import androidx.car.app.navigation.NavigationManager;
import androidx.car.app.navigation.NavigationManagerCallback;
import androidx.car.app.navigation.model.Maneuver;
import androidx.car.app.navigation.model.NavigationTemplate;
import androidx.car.app.navigation.model.RoutingInfo;
import androidx.car.app.navigation.model.Step;
import androidx.car.app.navigation.model.TravelEstimate;
import androidx.car.app.navigation.model.Destination;
import androidx.car.app.navigation.model.Trip;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.drawable.IconCompat;
import androidx.lifecycle.DefaultLifecycleObserver;
import androidx.lifecycle.LifecycleOwner;
import iq.darbak.maps.R;
import java.util.TimeZone;
import java.util.Collections;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** Car home screen: the map, plus search / report / stop. */
public final class MapScreen extends Screen implements DefaultLifecycleObserver {
    final CarMap map; private String wanted = ""; private boolean ready; private TextToSpeech voice; private LocationManager gps;
    private final LocationListener fix = new LocationListener() {
        @Override public void onLocationChanged(@NonNull Location l) { map.call("fix", l.getLongitude(), l.getLatitude(), l.hasAccuracy() ? l.getAccuracy() : 20, l.hasBearing() ? l.getBearing() : -1, l.hasSpeed() ? l.getSpeed() : -1); }
        @Override public void onProviderEnabled(@NonNull String p) { } @Override public void onProviderDisabled(@NonNull String p) { } @Override public void onStatusChanged(String p, int s, android.os.Bundle b) { }
    };
    private JSONObject nav; private boolean navigating; private SearchScreen search; private final NavigationManager manager;

    static boolean canLocate(Context c) { return ContextCompat.checkSelfPermission(c, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED; }

    MapScreen(@NonNull CarContext c) {
        super(c); map = new CarMap(c, this::onMessage); manager = c.getCarService(NavigationManager.class);
        manager.setNavigationManagerCallback(new NavigationManagerCallback() { @Override public void onStopNavigation() { map.call("stop"); } });
        getLifecycle().addObserver(this);
        if (!canLocate(c)) c.requestPermissions(Collections.singletonList(Manifest.permission.ACCESS_FINE_LOCATION), (ok, no) -> { if (!ok.isEmpty()) { follow(); map.call("locate"); } });
        else follow();
        voice = new TextToSpeech(c, s -> { if (s == TextToSpeech.SUCCESS && voice != null) { voice.setLanguage(new Locale("ar")); voice.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()); } });
    }
    @SuppressLint("MissingPermission") private void follow() {
        if (gps != null || !canLocate(getCarContext())) return; gps = getCarContext().getSystemService(LocationManager.class);
        try { String p = Build.VERSION.SDK_INT >= 31 && gps.isProviderEnabled(LocationManager.FUSED_PROVIDER) ? LocationManager.FUSED_PROVIDER : LocationManager.GPS_PROVIDER; gps.requestLocationUpdates(p, 1000, 0, fix, Looper.getMainLooper()); Location l = gps.getLastKnownLocation(p); if (l != null && System.currentTimeMillis() - l.getTime() < 120_000) fix.onLocationChanged(l); } catch (Exception e) { gps = null; }
    }
    /** a place asked for from outside: geo:... */
    void open(Intent i) { String s = i.getDataString(); if (s == null || s.isEmpty()) return; wanted = s; if (ready) { map.call("open", wanted); wanted = ""; } }
    void light() { map.call("dark", getCarContext().isDarkMode()); invalidate(); }
    @Override public void onDestroy(@NonNull LifecycleOwner o) { if (navigating) manager.navigationEnded(); if (gps != null) gps.removeUpdates(fix); if (voice != null) { voice.shutdown(); voice = null; } map.release(); }

    private void onMessage(JSONObject m) {
        switch (m.optString("t")) {
            case "ready": ready = true; map.sendArea(); light(); if (gps != null) { android.location.Location l = last(); if (l != null) fix.onLocationChanged(l); } if (!wanted.isEmpty()) { map.call("open", wanted); wanted = ""; } break;
            case "say": if (voice != null) voice.speak(m.optString("m"), TextToSpeech.QUEUE_FLUSH, null, "d"); break;
            case "toast": CarToast.makeText(getCarContext(), m.optString("m"), CarToast.LENGTH_LONG).show(); break;
            case "hits": if (search != null) search.show(m.optJSONArray("h")); break;
            case "nav": if (!navigating) { navigating = true; manager.navigationStarted(); } nav = m; invalidate(); break;
            case "end": if (navigating) { navigating = false; manager.navigationEnded(); } nav = null; invalidate(); break;
        }
    }
    @SuppressLint("MissingPermission") private Location last() { try { return gps.getLastKnownLocation(LocationManager.GPS_PROVIDER); } catch (Exception e) { return null; } }
    private int level() { try { return getCarContext().getCarAppApiLevel(); } catch (IllegalStateException e) { return 1; } }
    void searching(SearchScreen s) { search = s; }
    private CarIcon icon(int id) { return new CarIcon.Builder(IconCompat.createWithResource(getCarContext(), id)).build(); }
    private static Distance dist(double m) { return m < 1000 ? Distance.create(Math.max(10, Math.round(m / 10) * 10), Distance.UNIT_METERS) : Distance.create(Math.round(m / 100) / 10.0, Distance.UNIT_KILOMETERS_P1); }
    private static int type(String k) {
        switch (k) {
            case "right": return Maneuver.TYPE_TURN_NORMAL_RIGHT; case "left": return Maneuver.TYPE_TURN_NORMAL_LEFT;
            case "sharp-right": return Maneuver.TYPE_TURN_SHARP_RIGHT; case "sharp-left": return Maneuver.TYPE_TURN_SHARP_LEFT;
            case "keep-right": return Maneuver.TYPE_KEEP_RIGHT; case "keep-left": return Maneuver.TYPE_KEEP_LEFT;
            case "exit-right": return Maneuver.TYPE_OFF_RAMP_SLIGHT_RIGHT; case "exit-left": return Maneuver.TYPE_OFF_RAMP_SLIGHT_LEFT;
            case "uturn": return Maneuver.TYPE_U_TURN_LEFT; case "arrive": return Maneuver.TYPE_DESTINATION; default: return Maneuver.TYPE_STRAIGHT;
        }
    }
    private static int image(String k) {
        switch (k) {
            case "right": case "sharp-right": return R.drawable.car_right; case "left": case "sharp-left": return R.drawable.car_left;
            case "keep-right": case "exit-right": return R.drawable.car_keep_right; case "keep-left": case "exit-left": return R.drawable.car_keep_left;
            case "uturn": return R.drawable.car_uturn; case "roundabout": return R.drawable.car_round; case "arrive": return R.drawable.car_flag; default: return R.drawable.car_up;
        }
    }
    @NonNull @Override public Template onGetTemplate() {
        ActionStrip.Builder strip = new ActionStrip.Builder();
        if (nav == null) strip.addAction(new Action.Builder().setTitle("إلى أين؟").setIcon(icon(R.drawable.car_search)).setOnClickListener(() -> getScreenManager().push(new SearchScreen(getCarContext(), this))).build());
        else strip.addAction(new Action.Builder().setTitle("إنهاء").setOnClickListener(() -> map.call("stop")).build());
        strip.addAction(new Action.Builder().setIcon(icon(R.drawable.car_report)).setOnClickListener(() -> getScreenManager().push(new ReportScreen(getCarContext(), this))).build());
        NavigationTemplate.Builder b = new NavigationTemplate.Builder().setBackgroundColor(CarColor.createCustom(0xFF0B2B36, 0xFF0B2B36));
        if (level() >= 2) b.setMapActionStrip(new ActionStrip.Builder().addAction(Action.PAN).addAction(new Action.Builder().setIcon(icon(R.drawable.car_locate)).setOnClickListener(() -> map.call("locate")).build()).build());
        else strip.addAction(new Action.Builder().setIcon(icon(R.drawable.car_locate)).setOnClickListener(() -> map.call("locate")).build());
        b.setActionStrip(strip.build());
        if (nav != null) {
            String k = nav.optString("k"); Maneuver.Builder mv;
            if (k.equals("roundabout")) mv = new Maneuver.Builder(Maneuver.TYPE_ROUNDABOUT_ENTER_AND_EXIT_CCW).setRoundaboutExitNumber(Math.max(1, nav.optInt("x", 1))); else mv = new Maneuver.Builder(type(k));
            Step step = new Step.Builder(new SpannableString(nav.optString("s"))).setManeuver(mv.setIcon(icon(image(k))).build()).build();
            b.setNavigationInfo(new RoutingInfo.Builder().setCurrentStep(step, dist(nav.optDouble("d"))).build());
            long left = nav.optLong("left");
            TravelEstimate all = new TravelEstimate.Builder(dist(nav.optDouble("rem")), DateTimeWithZone.create(System.currentTimeMillis() + left * 1000, TimeZone.getDefault())).setRemainingTimeSeconds(left).build(); b.setDestinationTravelEstimate(all);
            // the small screen behind the wheel, in cars that have one
            try { if (navigating) manager.updateTrip(new Trip.Builder().addStep(step, all).addDestination(new Destination.Builder().setName(nav.optString("to", "الوجهة")).build(), all).build()); } catch (Exception ignored) { }
        }
        return b.build();
    }
}
