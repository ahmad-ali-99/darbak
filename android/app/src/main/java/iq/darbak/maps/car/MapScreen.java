package iq.darbak.maps.car;

import android.Manifest;
import android.content.Context;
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
import androidx.core.content.ContextCompat;
import androidx.core.graphics.drawable.IconCompat;
import androidx.lifecycle.DefaultLifecycleObserver;
import androidx.lifecycle.LifecycleOwner;
import iq.darbak.maps.R;
import java.util.TimeZone;
import java.util.Collections;
import org.json.JSONArray;
import org.json.JSONObject;

/** Car home screen: the map, plus search / report / stop. */
public final class MapScreen extends Screen implements DefaultLifecycleObserver {
    final CarMap map; private JSONObject nav; private boolean navigating; private SearchScreen search; private final NavigationManager manager;

    static boolean canLocate(Context c) { return ContextCompat.checkSelfPermission(c, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED; }

    MapScreen(@NonNull CarContext c) {
        super(c); map = new CarMap(c, this::onMessage); manager = c.getCarService(NavigationManager.class);
        manager.setNavigationManagerCallback(new NavigationManagerCallback() { @Override public void onStopNavigation() { map.call("stop"); } });
        getLifecycle().addObserver(this);
        if (!canLocate(c)) c.requestPermissions(Collections.singletonList(Manifest.permission.ACCESS_FINE_LOCATION), (ok, no) -> { if (!ok.isEmpty()) map.call("locate"); });
    }
    @Override public void onDestroy(@NonNull LifecycleOwner o) { if (navigating) manager.navigationEnded(); map.release(); }

    private void onMessage(JSONObject m) {
        switch (m.optString("t")) {
            case "ready": map.sendArea(); break;
            case "toast": CarToast.makeText(getCarContext(), m.optString("m"), CarToast.LENGTH_LONG).show(); break;
            case "hits": if (search != null) search.show(m.optJSONArray("h")); break;
            case "nav": if (!navigating) { navigating = true; manager.navigationStarted(); } nav = m; invalidate(); break;
            case "end": if (navigating) { navigating = false; manager.navigationEnded(); } nav = null; invalidate(); break;
        }
    }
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
        if (nav == null) strip.addAction(new Action.Builder().setTitle("وين رايح؟").setIcon(icon(R.drawable.car_search)).setOnClickListener(() -> getScreenManager().push(new SearchScreen(getCarContext(), this))).build());
        else strip.addAction(new Action.Builder().setTitle("إنهاء").setOnClickListener(() -> map.call("stop")).build());
        strip.addAction(new Action.Builder().setIcon(icon(R.drawable.car_report)).setOnClickListener(() -> getScreenManager().push(new ReportScreen(getCarContext(), this))).build());
        NavigationTemplate.Builder b = new NavigationTemplate.Builder().setActionStrip(strip.build()).setBackgroundColor(CarColor.createCustom(0xFF0B2B36, 0xFF0B2B36))
            .setMapActionStrip(new ActionStrip.Builder().addAction(Action.PAN).addAction(new Action.Builder().setIcon(icon(R.drawable.car_locate)).setOnClickListener(() -> map.call("locate")).build()).build());
        if (nav != null) {
            String k = nav.optString("k"); Maneuver.Builder mv;
            if (k.equals("roundabout")) mv = new Maneuver.Builder(Maneuver.TYPE_ROUNDABOUT_ENTER_AND_EXIT_CCW).setRoundaboutExitNumber(Math.max(1, nav.optInt("x", 1))); else mv = new Maneuver.Builder(type(k));
            Step step = new Step.Builder(new SpannableString(nav.optString("s"))).setManeuver(mv.setIcon(icon(image(k))).build()).build();
            b.setNavigationInfo(new RoutingInfo.Builder().setCurrentStep(step, dist(nav.optDouble("d"))).build());
            long left = nav.optLong("left");
            b.setDestinationTravelEstimate(new TravelEstimate.Builder(dist(nav.optDouble("rem")), DateTimeWithZone.create(System.currentTimeMillis() + left * 1000, TimeZone.getDefault())).setRemainingTimeSeconds(left).build());
        }
        return b.build();
    }
}
