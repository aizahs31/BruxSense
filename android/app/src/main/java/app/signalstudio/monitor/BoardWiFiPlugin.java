package app.signalstudio.monitor;

import android.Manifest;
import android.content.Intent;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;

import androidx.annotation.RequiresApi;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;


@CapacitorPlugin(name="BoardWiFi", permissions={
    @Permission(alias="nearby", strings={Manifest.permission.NEARBY_WIFI_DEVICES}),
    @Permission(alias="location", strings={Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION})
})
public class BoardWiFiPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private BoardLink link;
    private PluginCall joining;
    private String viewId;
    @Override public void load() { link = BoardLink.get(getContext()); }

    private String permission() {
        return Build.VERSION.SDK_INT >= 33 ? "nearby" : "location";
    }

    @PluginMethod public void join(PluginCall call) {
        main.post(() -> {
            if (joining != null || link.requestPending()) {
                call.reject("A Wi-Fi request is already open.");
                return;
            }
            if (Build.VERSION.SDK_INT < 29 || getConfig().getString("passphrase", "").isEmpty()) {
                // Without a local accessory key, use the system network picker.
                try {
                    getActivity().startActivity(new Intent(Settings.ACTION_WIFI_SETTINGS));
                    call.resolve(new JSObject().put("settings", true));
                } catch (RuntimeException e) {
                    call.reject("Join ESP32-Graph in Wi-Fi settings, then return here.");
                }
                return;
            }
            if (link.hasNetwork()) {
                call.resolve();
                return;
            }
            WifiManager wifi = getContext().getApplicationContext().getSystemService(WifiManager.class);
            if (wifi == null || !wifi.isWifiEnabled()) {
                call.reject("Turn on Wi-Fi, then tap Join ESP32-Graph again.");
                return;
            }
            joining = call;
            if (getPermissionState(permission()) == PermissionState.GRANTED) requestBoard();
            else requestPermissionForAlias(permission(), call, "wifiPermission");
        });
    }

    @PermissionCallback private void wifiPermission(PluginCall call) {
        main.post(() -> {
            if (joining != call) return;
            if (Build.VERSION.SDK_INT >= 29 && getPermissionState(permission()) == PermissionState.GRANTED) {
                requestBoard();
            } else {
                failJoin("Wi-Fi permission was declined. Allow access in Settings or join ESP32-Graph manually.");
            }
        });
    }

    @RequiresApi(29)
    private void requestBoard() {
        PluginCall call = joining;
        joining = null;
        link.requestBoard(call, getConfig().getString("passphrase", ""));
    }

    private void failJoin(String message) {
        PluginCall call = joining;
        joining = null;
        if (call != null) call.reject(message);
    }

    @PluginMethod public void openStream(PluginCall call) {
        String id = call.getString("id");
        main.post(() -> {
            try {
                link.attach(call.getString("host"), id, event -> notifyListeners("stream", event));
                viewId = id;
                call.resolve();
            } catch (Exception e) { call.reject("Could not open the ESP32 stream."); }
        });
    }

    @PluginMethod public void closeStream(PluginCall call) {
        main.post(() -> {
            link.detach(call.getString("id"));
            call.resolve();
        });
    }

    @PluginMethod public void leave(PluginCall call) {
        main.post(() -> {
            link.leave();
            call.resolve();
        });
    }

    @Override protected void handleOnDestroy() {
        main.post(() -> {
            link.detach(viewId);
            if (!link.inUse()) link.leave();
            failJoin("Connection closed.");
        });
    }
}
