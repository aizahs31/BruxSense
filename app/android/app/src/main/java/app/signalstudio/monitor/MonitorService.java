package app.signalstudio.monitor;

import android.app.*;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.net.wifi.WifiManager;
import android.os.*;
import com.getcapacitor.JSObject;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** User-initiated monitoring of a connected Wi-Fi accessory. All state changes
 * run on the main looper. No dependence on browser timers or a visible Activity. */
public final class MonitorService extends Service {
    static MonitorService current;
    static final String STOP = "app.signalstudio.monitor.STOP";
    private static final int ID = 81;
    private static final String CHANNEL = "board-monitor";
    private static long eventId;
    private static final ArrayDeque<JSObject> events = new ArrayDeque<>();
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final SignalDetector detector = new SignalDetector();
    private PowerManager.WakeLock wake;
    private WifiManager.WifiLock wifi;
    private NotificationManager notifications;
    private BoardLink link;
    private CaptureArchive store;
    private boolean armed, vibrate, connected, ending;
    private int volume = 12, duration = 150;
    private long started, lastWake;
    private String notified = "";
    private AudioTrack tone;

    static JSONArray since(long after) {
        JSONArray result = new JSONArray();
        for (JSObject event : events) if (event.optLong("id") > after) result.put(event);
        return result;
    }

    private void log(String kind, String value, long time) {
        events.add(new JSObject().put("id",++eventId).put("time",time).put("kind",kind).put("value",value));
        while (events.size() > 100) events.removeFirst();
    }
    private void log(String kind) { log(kind,"",System.currentTimeMillis()); }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public void onCreate() {
        super.onCreate();
        link = BoardLink.get(this);
        store = new CaptureArchive(getFilesDir());
        notifications = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL,"ESP32 monitoring",NotificationManager.IMPORTANCE_LOW);
            channel.setShowBadge(false);
            notifications.createNotificationChannel(channel);
        }
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && STOP.equals(intent.getAction())) BackgroundMonitorPlugin.remember(this, false);
        if (intent == null || STOP.equals(intent.getAction())) {
            shutdown();
            return START_NOT_STICKY;
        }
        if (current == this) return START_NOT_STICKY;
        try {
            configure(new JSONObject(intent.getStringExtra("settings")));
            Notification first = notification("Monitoring ESP32");
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID,first,ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
            else startForeground(ID,first);
            current = this;
            started = SystemClock.elapsedRealtime();
            wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"SignalStudio:Monitor");
            wake.setReferenceCounted(false);
            WifiManager wm = getApplicationContext().getSystemService(WifiManager.class);
            if (wm != null) {
                wifi = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF,"SignalStudio:WiFi");
                wifi.acquire();
            }
            log("Background monitoring started");
            tick.run();
        } catch (Exception ex) {
            log("Background monitoring unavailable");
            shutdown();
        }
        return START_NOT_STICKY;
    }

    static boolean noticesAllowed(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || !manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
            if (channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        }
        return true;
    }

    private Notification notification(String text) {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent open = PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),flags);
        PendingIntent stop = PendingIntent.getService(this,1,new Intent(this,MonitorService.class).setAction(STOP),flags);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this,CHANNEL) : new Notification.Builder(this);
        if (Build.VERSION.SDK_INT >= 31) builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return builder.setSmallIcon(R.drawable.ic_monitor).setContentTitle("Signal Studio")
                .setContentText(text).setContentIntent(open).setOnlyAlertOnce(true)
                .setOngoing(true).setCategory(Notification.CATEGORY_SERVICE)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .addAction(new Notification.Action.Builder(null,"Stop",stop).build()).build();
    }

    private void notifyState() {
        String source = detector.mode == 1 ? "simulation" : "GPIO 32";
        String state = connected ? (store.active() ? "Recording " : "Monitoring ") + source
                + (armed ? " · Alerts on" : " · Alerts off") : "Reconnecting to ESP32";
        if (!state.equals(notified)) {
            notified = state;
            notifications.notify(ID,notification(state));
        }
    }

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (ending) return;
            if (!noticesAllowed(MonitorService.this)) {
                log("Monitoring notifications disabled");
                shutdown();
                return;
            }
            long now = SystemClock.elapsedRealtime();
            if (!wake.isHeld() || now - lastWake >= 45000) {
                wake.acquire(90000);
                lastWake = now;
            }
            if (connected && now - detector.last > 1200) disconnected();
            if (now - Math.max(started,detector.last) >= 120000) {
                log("No board data for two minutes");
                shutdown();
                return;
            }
            if (store.expired(now)) finishRecord(false);
            link.keepAlive(now);
            notifyState();
            handler.postDelayed(this,1000);
        }
    };

    private static int bound(int x, int lo, int hi) { return Math.max(lo,Math.min(hi,x)); }
    void configure(JSONObject options) {
        detector.threshold = bound(options.optInt("threshold",350),10,1500);
        detector.hold = bound(options.optInt("hold",160),40,1000);
        detector.cooldown = 1000 * bound(options.optInt("cool",4),1,30);
        volume = bound(options.optInt("vol",12),0,100);
        duration = bound(options.optInt("dur",150),50,800);
        armed = options.optBoolean("arm",false);
        vibrate = options.optBoolean("vib",false);
    }

    JSObject settings() {
        return new JSObject().put("threshold",detector.threshold).put("hold",detector.hold)
                .put("cool",detector.cooldown/1000).put("vol",volume).put("dur",duration)
                .put("arm",armed).put("vib",vibrate);
    }

    void accept(byte[] packet,long elapsed,long wall) {
        if (ending) return;
        if (connected && elapsed - detector.last > 1200) disconnected();
        if (!detector.accept(packet,elapsed)) return;
        if (!connected) { connected = true; notifyState(); }
        if (detector.sourceChanged) { finishRecord(true); log("Source changed"); }
        if (detector.gap) log("Timing gap");
        if (detector.crossed) {
            log("RMS crossing",String.format(Locale.ROOT,"%.1f",detector.rms),wall);
            if (armed) alert();
        }
        if (store.active()) {
            if (store.expired(elapsed)) { finishRecord(false); return; }
            try {
                store.append(wall,detector.rms,packet);
                if (!store.active()) { log("Recording completed"); notifyState(); }
            } catch (IOException e) { finishRecord(true); log("Recording storage error"); }
        }
    }

    void disconnected() {
        if (!connected) return;
        connected = false;
        finishRecord(true);
        log("Stream interrupted");
        notifyState();
    }

    void startRecord() throws IOException {
        long now = SystemClock.elapsedRealtime();
        if (!connected || now - detector.last >= 1200) throw new IOException("Waiting for board data.");
        store.start(now);
        log("Recording started");
        notifyState();
    }
    void finishRecord(boolean interrupted) {
        if (!store.active()) return;
        try {
            store.finish(interrupted);
            log(interrupted ? "Recording interrupted" : "Recording stopped");
        } catch (IOException e) { log("Recording storage error"); }
        if (!ending) notifyState();
    }
    boolean recording() { return store.active(); }
    int frames() { return store.count; }
    CaptureArchive archive() { return store; }

    @SuppressWarnings("deprecation")
    private void alert() {
        if (vibrate) {
            try {
                Vibrator v = getSystemService(Vibrator.class);
                if (v != null && v.hasVibrator()) {
                    if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(duration,VibrationEffect.DEFAULT_AMPLITUDE));
                    else v.vibrate(duration);
                }
            } catch (RuntimeException e) { log("Vibration unavailable"); }
        }
        if (volume == 0) return;
        try {
            int rate = 24000, length = rate * duration / 1000;
            short[] pcm = new short[length];
            for (int i=0;i<length;i++) {
                double fade = Math.min(1,Math.min(i/240.0,(length-1-i)/360.0));
                pcm[i] = (short)(32767*.0015*volume*fade*Math.sin(2*Math.PI*740*i/rate));
            }
            if (tone != null) tone.release();
            AudioTrack sound = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                .setAudioFormat(new AudioFormat.Builder().setSampleRate(rate)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
                .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(length*2).build();
            tone = sound;
            sound.write(pcm,0,length);
            sound.play();
            handler.postDelayed(() -> { if (tone == sound) { sound.release(); tone = null; } },duration+100);
        } catch (RuntimeException e) { log("Tone unavailable"); }
    }

    void shutdown() {
        cleanup();
        stopSelf();
    }
    private void cleanup() {
        if (ending) return;
        ending = true;
        handler.removeCallbacksAndMessages(null);
        finishRecord(true);
        if (tone != null) tone.release();
        if (wifi != null && wifi.isHeld()) wifi.release();
        if (wake != null && wake.isHeld()) wake.release();
        if (current == this) {
            current = null;
            log("Background monitoring stopped");
        }
        if (!link.inUse()) link.leave();
        stopForeground(STOP_FOREGROUND_REMOVE);
    }
    @Override public void onDestroy() { cleanup(); super.onDestroy(); }
}
