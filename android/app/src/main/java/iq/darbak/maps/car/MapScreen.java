package iq.darbak.maps.car;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Looper;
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
import androidx.car.app.model.DistanceSpan;
import androidx.car.app.model.ItemList;
import androidx.car.app.model.Row;
import androidx.car.app.model.Template;
import androidx.car.app.navigation.NavigationManager;
import androidx.car.app.navigation.NavigationManagerCallback;
import androidx.car.app.navigation.model.Maneuver;
import androidx.car.app.navigation.model.NavigationTemplate;
import androidx.car.app.navigation.model.PlaceListNavigationTemplate;
import androidx.car.app.navigation.model.RoutingInfo;
import androidx.car.app.navigation.model.Step;
import androidx.car.app.navigation.model.TravelEstimate;
import androidx.car.app.navigation.model.Destination;
import androidx.car.app.navigation.model.Trip;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.drawable.IconCompat;
import androidx.lifecycle.DefaultLifecycleObserver;
import androidx.lifecycle.LifecycleOwner;
import iq.darbak.maps.Phone;
import iq.darbak.maps.R;
import iq.darbak.maps.Voice;
import java.util.TimeZone;
import java.util.Collections;
import org.json.JSONArray;
import org.json.JSONObject;

/** Car home screen: the map, plus search / report / stop. */
public final class MapScreen extends Screen implements DefaultLifecycleObserver {
    final CarMap map; private String wanted = ""; private boolean ready; private final Voice voice; private LocationManager gps;
    /** the list beside the map: places of your own first, or the nearest of one kind */
    private JSONArray list; private String kind = ""; private boolean bare;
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
        c.getOnBackPressedDispatcher().addCallback(this, new androidx.activity.OnBackPressedCallback(true) { @Override public void handleOnBackPressed() { if (!back()) { setEnabled(false); c.getOnBackPressedDispatcher().onBackPressed(); setEnabled(true); } } });
        if (!canLocate(c)) c.requestPermissions(Collections.singletonList(Manifest.permission.ACCESS_FINE_LOCATION), (ok, no) -> { if (!ok.isEmpty()) { follow(); map.call("locate"); } });
        else follow();
        voice = new Voice(c);
    }
    @SuppressLint("MissingPermission") private void follow() {
        if (gps != null || !canLocate(getCarContext())) return; gps = getCarContext().getSystemService(LocationManager.class);
        try { String p = Build.VERSION.SDK_INT >= 31 && gps.isProviderEnabled(LocationManager.FUSED_PROVIDER) ? LocationManager.FUSED_PROVIDER : LocationManager.GPS_PROVIDER; gps.requestLocationUpdates(p, 1000, 0, fix, Looper.getMainLooper()); Location l = gps.getLastKnownLocation(p); if (l != null && System.currentTimeMillis() - l.getTime() < 120_000) fix.onLocationChanged(l); } catch (Exception e) { gps = null; }
    }
    /** a place asked for from outside: geo:... */
    void open(Intent i) { String s = i.getDataString(); if (s == null || s.isEmpty()) return; wanted = s; if (ready) { map.call("open", wanted); wanted = ""; } }
    void light() { map.call("dark", getCarContext().isDarkMode()); invalidate(); }
    @Override public void onDestroy(@NonNull LifecycleOwner o) { if (navigating) manager.navigationEnded(); if (gps != null) gps.removeUpdates(fix); voice.close(); map.release(); }

    private void onMessage(JSONObject m) {
        switch (m.optString("t")) {
            case "ready": ready = true; map.sendArea(); light(); if (gps != null) { android.location.Location l = last(); if (l != null) fix.onLocationChanged(l); } if (!wanted.isEmpty()) { map.call("open", wanted); wanted = ""; } else if (nav == null) map.call("search", ""); break;
            case "say": voice.say(m.optString("m")); break;
            case "toast": CarToast.makeText(getCarContext(), m.optString("m"), CarToast.LENGTH_LONG).show(); break;
            case "hits": if (search != null) search.show(m.optJSONArray("h")); else if (m.optString("k").equals(kind)) { list = m.optJSONArray("h"); if (nav == null) invalidate(); } break;
            case "nav": if (!navigating) { navigating = true; manager.navigationStarted(); } nav = m; invalidate(); break;
            case "end": if (navigating) { navigating = false; manager.navigationEnded(); } nav = null; home(); invalidate(); break;
        }
    }
    @SuppressLint("MissingPermission") private Location last() { try { return gps.getLastKnownLocation(LocationManager.GPS_PROVIDER); } catch (Exception e) { return null; } }
    private int level() { try { return getCarContext().getCarAppApiLevel(); } catch (IllegalStateException e) { return 1; } }
    void searching(SearchScreen s) { search = s; if (s == null && nav == null) home(); }
    private void home() { kind = ""; list = null; map.call("search", ""); }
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
    private static final String[][] KINDS = {{"fuel", "أقرب محطات الوقود"}, {"food", "أقرب المطاعم"}, {"parking", "أقرب مواقف السيارات"}};
    private Action act(int id, Runnable f) { return new Action.Builder().setIcon(icon(id)).setOnClickListener(f::run).build(); }
    /** before a trip: where to? One touch for the places you go to, the map beside it */
    private Template places() {
        ItemList.Builder l = new ItemList.Builder(); int n = list == null ? 0 : Math.min(kind.isEmpty() ? 3 : 6, list.length());
        for (int i = 0; i < n; i++) {
            JSONObject p = list.optJSONObject(i); final int at = i; String more = p.optString("s"); SpannableString far = new SpannableString(more.isEmpty() ? " " : "  · " + more); far.setSpan(DistanceSpan.create(dist(p.optDouble("d"))), 0, 1, 0);
            l.addItem(new Row.Builder().setTitle(p.optString("n")).addText(far).setOnClickListener(() -> map.call("go", at)).build());
        }
        if (kind.isEmpty()) for (String[] k : KINDS) l.addItem(new Row.Builder().setTitle(k[1]).setBrowsable(true).setOnClickListener(() -> near(k[0])).build());
        else if (list != null && n == 0) l.setNoItemsMessage("لا يوجد قريب منك في البيانات");
        PlaceListNavigationTemplate.Builder b = new PlaceListNavigationTemplate.Builder(); String title = "دربك"; for (String[] k : KINDS) if (k[0].equals(kind)) title = k[1]; b.setTitle(title); if (!kind.isEmpty()) b.setHeaderAction(Action.BACK); if (!kind.isEmpty() && list == null) b.setLoading(true); else b.setItemList(l.build());
        return b.setActionStrip(new ActionStrip.Builder().addAction(new Action.Builder().setTitle("بحث").setIcon(icon(R.drawable.car_search)).setOnClickListener(this::search).build()).addAction(act(R.drawable.car_report, this::report)).addAction(act(R.drawable.car_map, () -> { bare = true; invalidate(); })).build()).build();
    }
    /** one step back inside the lists; false = nothing to go back to */
    boolean back() { if (nav != null || kind.isEmpty()) return false; home(); invalidate(); return true; }
    void near(String k) { kind = k; list = null; invalidate(); map.call("near", k); }
    private void search() { getScreenManager().push(new SearchScreen(getCarContext(), this)); }
    private void report() { getScreenManager().push(new ReportScreen(getCarContext(), this)); }
    @NonNull @Override public Template onGetTemplate() {
        if (nav == null && !bare) return places();
        ActionStrip.Builder strip = new ActionStrip.Builder();
        if (nav == null) strip.addAction(new Action.Builder().setTitle("إلى أين؟").setIcon(icon(R.drawable.car_search)).setOnClickListener(() -> { bare = false; home(); invalidate(); }).build());
        else strip.addAction(new Action.Builder().setTitle("إنهاء").setOnClickListener(() -> map.call("stop")).build());
        strip.addAction(act(R.drawable.car_report, this::report));
        NavigationTemplate.Builder b = new NavigationTemplate.Builder().setBackgroundColor(CarColor.createCustom(0xFF0B2B36, 0xFF0B2B36));
        if (level() >= 2) b.setMapActionStrip(new ActionStrip.Builder().addAction(Action.PAN).addAction(new Action.Builder().setIcon(icon(R.drawable.car_locate)).setOnClickListener(() -> map.call("locate")).build()).build());
        else strip.addAction(new Action.Builder().setIcon(icon(R.drawable.car_locate)).setOnClickListener(() -> map.call("locate")).build());
        b.setActionStrip(strip.build());
        if (nav != null) {
            String k = nav.optString("k"); Maneuver.Builder mv;
            if (k.equals("roundabout")) mv = new Maneuver.Builder(Maneuver.TYPE_ROUNDABOUT_ENTER_AND_EXIT_CCW).setRoundaboutExitNumber(Math.max(1, nav.optInt("x", 1))); else mv = new Maneuver.Builder(type(k));
            Step step = new Step.Builder(new SpannableString(nav.optString("s"))).setManeuver(mv.setIcon(icon(Phone.picture(k))).build()).build();
            b.setNavigationInfo(new RoutingInfo.Builder().setCurrentStep(step, dist(nav.optDouble("d"))).build());
            long left = nav.optLong("left");
            TravelEstimate all = new TravelEstimate.Builder(dist(nav.optDouble("rem")), DateTimeWithZone.create(System.currentTimeMillis() + left * 1000, TimeZone.getDefault())).setRemainingTimeSeconds(left).build(); b.setDestinationTravelEstimate(all);
            // the small screen behind the wheel, in cars that have one
            try { if (navigating) manager.updateTrip(new Trip.Builder().addStep(step, all).addDestination(new Destination.Builder().setName(nav.optString("to", "الوجهة")).build(), all).build()); } catch (Exception ignored) { }
        }
        return b.build();
    }
}
