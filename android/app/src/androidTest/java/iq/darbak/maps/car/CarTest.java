package iq.darbak.maps.car;

import static org.junit.Assert.*;

import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.media.Image;
import android.media.ImageReader;
import android.net.Uri;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Log;
import androidx.car.app.SurfaceContainer;
import androidx.car.app.model.Template;
import androidx.car.app.navigation.model.NavigationTemplate;
import androidx.car.app.navigation.model.PlaceListNavigationTemplate;
import androidx.car.app.navigation.model.RoutingInfo;
import androidx.car.app.testing.TestCarContext;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.io.FileOutputStream;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Stands in for the car: gives the app a screen of a car's size, asks for a place, and drives. */
@RunWith(AndroidJUnit4.class)
public class CarTest {
    private volatile Bitmap seen; private MapScreen s;

    private void main(Runnable r) { InstrumentationRegistry.getInstrumentation().runOnMainSync(r); }
    private Template shown() { Template[] t = new Template[1]; main(() -> t[0] = s.onGetTemplate()); return t[0]; }
    /** guidance, or null before and after a trip */
    private RoutingInfo now() { Template t = shown(); return t instanceof NavigationTemplate ? (RoutingInfo) ((NavigationTemplate) t).getNavigationInfo() : null; }
    private PlaceListNavigationTemplate list() { return (PlaceListNavigationTemplate) shown(); }
    private int colours() { Bitmap b = seen; if (b == null) return 0; java.util.HashSet<Integer> c = new java.util.HashSet<>(); for (int x = 20; x < b.getWidth(); x += 17) for (int y = 20; y < b.getHeight(); y += 13) c.add(b.getPixel(x, y)); return c.size(); }
    private void save(String n) throws Exception { File f = new File(InstrumentationRegistry.getInstrumentation().getTargetContext().getExternalFilesDir(null), n + ".jpg"); try (FileOutputStream o = new FileOutputStream(f)) { Bitmap.createScaledBitmap(seen, 640, 360, true).compress(Bitmap.CompressFormat.JPEG, 60, o); } }

    @Test public void drives() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext(); HandlerThread th = new HandlerThread("car"); th.start();
        ImageReader r = ImageReader.newInstance(1280, 720, PixelFormat.RGBA_8888, 3);
        r.setOnImageAvailableListener(q -> { try (Image i = q.acquireLatestImage()) { if (i == null) return; Image.Plane p = i.getPlanes()[0]; Bitmap b = Bitmap.createBitmap(p.getRowStride() / p.getPixelStride(), 720, Bitmap.Config.ARGB_8888); b.copyPixelsFromBuffer(p.getBuffer()); seen = Bitmap.createBitmap(b, 0, 0, 1280, 720); } catch (Exception e) { Log.w("DarbakCar", e); } }, new Handler(th.getLooper()));
        main(() -> { TestCarContext car = TestCarContext.createCarContext(app); try { java.lang.reflect.Method h = androidx.car.app.CarContext.class.getDeclaredMethod("updateHandshakeInfo", androidx.car.app.HandshakeInfo.class); h.setAccessible(true); h.invoke(car, new androidx.car.app.HandshakeInfo("com.google.android.projection.gearhead", 5)); } catch (Exception e) { Log.w("DarbakCar", "no handshake: " + e); } s = new MapScreen(car); s.map.onSurfaceAvailable(new SurfaceContainer(r.getSurface(), 1280, 720, 200)); s.map.onVisibleAreaChanged(new Rect(420, 0, 1280, 720)); });
        long t = System.currentTimeMillis(); while (colours() < 110 && System.currentTimeMillis() - t < 75_000) Thread.sleep(500); Log.i("DarbakCar", "map on the car screen after " + (System.currentTimeMillis() - t) + " ms, colours " + colours()); save("car1"); assertTrue("the map is drawn, not only its background", colours() >= 110);
        for (int i = 0; i < 4; i++) { main(() -> s.map.call("fix", 44.34, 33.31, 5, -1, 0)); Thread.sleep(1000); } save("car1"); assertNull(now()); assertTrue("places to go to", list().getItemList().getItems().size() >= 3); Log.i("DarbakCar", "first screen: " + list().getItemList().getItems());
        main(() -> s.near("fuel")); t = System.currentTimeMillis(); while (list().isLoading() && System.currentTimeMillis() - t < 40_000) Thread.sleep(500); assertTrue("nearest fuel", list().getItemList().getItems().size() >= 3); Log.i("DarbakCar", "nearest fuel: " + list().getItemList().getItems().get(0)); boolean[] went = new boolean[2]; main(() -> { went[0] = s.back(); went[1] = s.back(); }); assertTrue("back to the first list", went[0] && !went[1]);
        main(() -> s.open(new Intent("androidx.car.app.action.NAVIGATE", Uri.parse("geo:33.3258,44.4137?q=33.3258,44.4137(Tahrir)")))); t = System.currentTimeMillis(); while (now() == null && System.currentTimeMillis() - t < 60_000) Thread.sleep(500);
        RoutingInfo i = now(); assertNotNull("guidance is shown", i); NavigationTemplate n = (NavigationTemplate) shown(); Log.i("DarbakCar", "guidance after " + (System.currentTimeMillis() - t) + " ms: " + i.getCurrentStep().getCue() + " in " + i.getCurrentDistance() + "; left " + n.getDestinationTravelEstimate().getRemainingTimeSeconds() + " s"); Thread.sleep(6000); save("car2");
        main(() -> s.map.call("dark", true)); Thread.sleep(4000); save("car3"); SearchScreen[] q = new SearchScreen[1]; main(() -> { q[0] = new SearchScreen(s.getCarContext(), s); q[0].onGetTemplate(); new ReportScreen(s.getCarContext(), s).onGetTemplate(); s.map.call("stop"); }); t = System.currentTimeMillis(); while (now() != null && System.currentTimeMillis() - t < 15_000) Thread.sleep(300); assertNull("the trip ends", now()); Log.i("DarbakCar", "trip ended, all screens built"); Thread.sleep(9000); main(() -> s.map.release());
    }
}
