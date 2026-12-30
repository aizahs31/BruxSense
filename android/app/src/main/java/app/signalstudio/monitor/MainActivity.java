package app.signalstudio.monitor;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BoardWiFiPlugin.class);
        registerPlugin(BackgroundMonitorPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
