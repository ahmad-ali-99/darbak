package iq.darbak.maps;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle state) { Update.guard(this); registerPlugin(Update.class); registerPlugin(Incoming.class); super.onCreate(state); }
}
