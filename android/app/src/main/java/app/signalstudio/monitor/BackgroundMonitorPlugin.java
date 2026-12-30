package app.signalstudio.monitor;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.IOException;
import org.json.JSONArray;

@CapacitorPlugin(name="BackgroundMonitor", permissions={
    @Permission(alias="notices",strings={Manifest.permission.POST_NOTIFICATIONS})
})
public class BackgroundMonitorPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());

    private static final String PREFERENCE = "monitorOnLive";
    static void remember(android.content.Context context, boolean enabled) {
        context.getSharedPreferences("monitor", 0).edit().putBoolean(PREFERENCE, enabled).apply();
    }

    @PluginMethod public void authorize(PluginCall call) {
        main.post(() -> {
            if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notices") != PermissionState.GRANTED)
                requestPermissionForAlias("notices",call,"noticePermission");
            else noticePermission(call);
        });
    }

    @PermissionCallback private void noticePermission(PluginCall call) {
        if (!MonitorService.noticesAllowed(getContext()))
            call.reject("Enable notifications in Settings to see and stop background monitoring.");
        else {
            remember(getContext(), true);
            call.resolve();
        }
    }

    @PluginMethod public void enable(PluginCall call) {
        main.post(() -> {
            if (!MonitorService.noticesAllowed(getContext())) {
                call.reject("Allow monitoring notifications in Settings first."); return;
            }
            if (!BoardLink.get(getContext()).live()) {
                call.reject("Wait for the board to send data."); return;
            }
            if (MonitorService.current != null) { call.resolve(); return; }
            try {
                Intent start = new Intent(getContext(),MonitorService.class)
                    .putExtra("settings",call.getData().toString());
                ContextCompat.startForegroundService(getContext(),start);
                awaitService(call,40);
            } catch (RuntimeException e) { call.reject("Open the app and try enabling monitoring again."); }
        });
    }
    private void awaitService(PluginCall call, int remaining) {
        if (MonitorService.current != null) call.resolve();
        else if (remaining <= 0) call.reject("Background monitoring did not start.");
        else main.postDelayed(() -> awaitService(call,remaining-1),100);
    }

    @PluginMethod public void disable(PluginCall call) {
        main.post(() -> {
            remember(getContext(), false);
            if (MonitorService.current != null) MonitorService.current.shutdown();
            call.resolve();
        });
    }
    @PluginMethod public void configure(PluginCall call) {
        main.post(() -> {
            if (MonitorService.current != null) MonitorService.current.configure(call.getData());
            call.resolve();
        });
    }
    @PluginMethod public void record(PluginCall call) {
        main.post(() -> {
            MonitorService service = MonitorService.current;
            try {
                if (call.getBoolean("start",false)) {
                    if (service == null) throw new IOException("Background monitoring has stopped.");
                    service.startRecord();
                } else if (service != null) service.finishRecord(false);
                call.resolve();
            } catch (IOException e) { call.reject(e.getMessage()); }
        });
    }

    private CaptureArchive archive() {
        return MonitorService.current == null ? new CaptureArchive(getContext().getFilesDir()) : MonitorService.current.archive();
    }
    @PluginMethod public void status(PluginCall call) {
        main.post(() -> {
            MonitorService service = MonitorService.current;
            JSObject result = new JSObject().put("running",service!=null)
                .put("recording",service!=null && service.recording())
                .put("frames",service!=null ? service.frames() : 0)
                .put("events",MonitorService.since(call.getInt("after",0)));
            android.content.SharedPreferences preferences = getContext().getSharedPreferences("monitor", 0);
            if (preferences.contains(PREFERENCE)) {
                boolean preferred = preferences.getBoolean(PREFERENCE, false);
                if (preferred && !MonitorService.noticesAllowed(getContext())) {
                    remember(getContext(), false);
                    preferred = false;
                }
                result.put("backgroundPreferred", preferred);
            }
            if (service!=null) result.put("settings",service.settings());
            JSONArray files = new JSONArray();
            for (File item : archive().pending()) {
                files.put(new JSObject().put("key",item.getName()).put("frames",item.length()/CaptureArchive.ROW));
            }
            call.resolve(result.put("files",files));
        });
    }
    @PluginMethod public void read(PluginCall call) {
        main.post(() -> {
            try {
                byte[] page = archive().read(call.getString("key"),call.getInt("offset",0));
                call.resolve(new JSObject().put("data",Base64.encodeToString(page,Base64.NO_WRAP)));
            } catch (IOException e) { call.reject(e.getMessage()); }
        });
    }
    @PluginMethod public void acknowledge(PluginCall call) {
        main.post(() -> {
            try {
                if (!archive().checked(call.getString("key")).delete()) throw new IOException("Unable to clear temporary copy.");
                call.resolve();
            } catch (IOException e) { call.reject(e.getMessage()); }
        });
    }
}
