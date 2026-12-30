package app.signalstudio.monitor;

import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.wifi.WifiNetworkSpecifier;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.RequiresApi;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;

import java.net.InetAddress;
import java.net.Proxy;
import java.util.concurrent.TimeUnit;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okio.ByteString;

import android.content.Context;
import android.os.SystemClock;
import java.util.function.Consumer;

// The activity may disappear while the foreground service keeps the same
// Wi-Fi request and socket. The service never holds a WebView or Activity.
final class BoardLink {
    private static BoardLink instance;
    static synchronized BoardLink get(Context context) {
        if (instance == null) instance = new BoardLink(context.getApplicationContext());
        return instance;
    }
    private BoardLink(Context app) {
        manager = app.getSystemService(ConnectivityManager.class);
    }
    boolean hasNetwork() { return selected != null; }
    boolean requestPending() { return joining != null; }
    boolean inUse() { return view != null || MonitorService.current != null; }
    boolean live() { return socket != null && lastFrame > 0 && SystemClock.elapsedRealtime() - lastFrame < 1200; }

    private static final String SSID = "ESP32-Graph";
    private final Handler main = new Handler(Looper.getMainLooper());
    private final OkHttpClient client = new OkHttpClient.Builder()
        .connectTimeout(3, TimeUnit.SECONDS)
        .proxy(Proxy.NO_PROXY)
        .followRedirects(false)
        .retryOnConnectionFailure(false)
        .build();

    // All mutable connection state is owned by the main looper.
    private ConnectivityManager manager;
    private ConnectivityManager.NetworkCallback wifiRequest;
    private Network selected;
    private WebSocket socket;
    private String socketId, host;
    private Consumer<JSObject> view;
    private long opened;
    private long lastFrame;
    private PluginCall joining;

    @RequiresApi(29)
    void requestBoard(PluginCall call, String passphrase) {
        joining = call;
        try {
            WifiNetworkSpecifier spec = new WifiNetworkSpecifier.Builder()
                .setSsid(SSID).setWpa2Passphrase(passphrase).build();
            NetworkRequest request = new NetworkRequest.Builder()
                .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .setNetworkSpecifier(spec).build();
            wifiRequest = new ConnectivityManager.NetworkCallback() {
                @Override public void onAvailable(Network network) {
                    if (wifiRequest != this) return;
                    selected = network;
                    PluginCall call = joining;
                    joining = null;
                    if (call != null) call.resolve();
                }
                @Override public void onUnavailable() {
                    if (wifiRequest != this) return;
                    failJoin("Join cancelled or board unavailable. Check power and Wi-Fi, then retry.");
                }
                @Override public void onLost(Network network) {
                    if (wifiRequest != this || !network.equals(selected)) return;
                    releaseNetwork();
                    if (socket != null) signalClosed(socket);
                }
            };
            manager.requestNetwork(request, wifiRequest, main, 45000);
        } catch (SecurityException e) {
            failJoin("Allow Wi-Fi access in Settings. On Android 10–12 also enable Location.");
        } catch (RuntimeException e) {
            failJoin("Could not request this network. Join ESP32-Graph in Wi-Fi settings.");
        }
    }

    private void failJoin(String message) {
        PluginCall call = joining;
        joining = null;
        releaseNetwork();
        if (call != null) call.reject(message);
    }

    private void releaseNetwork() {
        ConnectivityManager.NetworkCallback old = wifiRequest;
        wifiRequest = null;
        selected = null;
        if (old != null) {
            try { manager.unregisterNetworkCallback(old); }
            catch (IllegalArgumentException ignored) { /* Request already released. */ }
        }
    }

    // Only an active Wi-Fi link is eligible. The ESP32 has no internet
    // capability, so the phone's default route might still be cellular.
    @SuppressWarnings("deprecation")
    private Network wifiNetwork(InetAddress board) {
        if (selected != null) return selected;
        Network fallback = null;
        for (Network network : manager.getAllNetworks()) {
            NetworkCapabilities caps = manager.getNetworkCapabilities(network);
            if (caps == null || !caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                    || caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) continue;
            android.net.LinkProperties props = manager.getLinkProperties(network);
            if (props == null) continue;
            for (android.net.RouteInfo route : props.getRoutes()) {
                if (!route.isDefaultRoute() && route.matches(board)) return network;
            }
            if (network.equals(manager.getActiveNetwork())) fallback = network;
        }
        return fallback;
    }

    private static InetAddress privateAddress(String host) throws Exception {
        if (host == null || !host.matches("[0-9]{1,3}([.][0-9]{1,3}){3}")) return null;
        String[] parts = host.split("[.]");
        byte[] ip = new byte[4];
        for (int i = 0; i < 4; i++) {
            int value = Integer.parseInt(parts[i]);
            if (value > 255 || !Integer.toString(value).equals(parts[i])) return null;
            ip[i] = (byte)value;
        }
        InetAddress result = InetAddress.getByAddress(ip);
        return result.isSiteLocalAddress() ? result : null;
    }

    void attach(String host, String id, Consumer<JSObject> sink) throws Exception {
        if (id == null || privateAddress(host) == null) throw new IllegalArgumentException();
        if (!host.equals(this.host)) {
            if (MonitorService.current != null) throw new IllegalStateException("Monitoring another board");
            closeSocket();
            this.host = host;
        }
        if (socket == null) connect();
        socketId = id;
        view = sink;
    }

    void detach(String id) {
        if (id == null || !id.equals(socketId)) return;
        view = null;
        socketId = null;
        if (!inUse()) closeSocket();
    }

    void leave() {
        if (MonitorService.current != null) return;
        closeSocket();
        failJoin("Join cancelled.");
    }

    // Called once per second by the native service even if JavaScript is frozen.
    void keepAlive(long now) {
        if (socket != null && now - Math.max(opened,lastFrame) > 4000) signalClosed(socket);
        if (socket == null && host != null) {
            try { connect(); } catch (Exception ignored) { /* Retry on the next tick. */ }
        }
    }

    private void connect() throws Exception {
        Network network = wifiNetwork(privateAddress(host));
        if (network == null) throw new IllegalStateException("No Wi-Fi");
        OkHttpClient local = client.newBuilder().socketFactory(network.getSocketFactory()).build();
        Request request = new Request.Builder().url("ws://" + host + ":81/").build();
        opened = SystemClock.elapsedRealtime();
        socket = local.newWebSocket(request, new WebSocketListener() {
            @Override public void onMessage(WebSocket ws, ByteString bytes) {
                long elapsed = SystemClock.elapsedRealtime(), wall = System.currentTimeMillis();
                main.post(() -> {
                    if (ws != socket) return;
                    boolean valid = bytes.size() == 172;
                    if (valid) {
                        lastFrame = elapsed;
                        MonitorService monitor = MonitorService.current;
                        if (monitor != null) monitor.accept(bytes.toByteArray(),elapsed,wall);
                    }
                    if (view != null) view.accept(new JSObject().put("id",socketId)
                            .put("packet",valid ? bytes.base64() : ""));
                });
            }
            @Override public void onFailure(WebSocket ws, Throwable error, Response response) {
                main.post(() -> signalClosed(ws));
            }
            @Override public void onClosing(WebSocket ws, int code, String reason) {
                main.post(() -> signalClosed(ws));
            }
            @Override public void onClosed(WebSocket ws, int code, String reason) {
                main.post(() -> signalClosed(ws));
            }
        });
    }

    private void signalClosed(WebSocket ws) {
        if (ws != socket) return;
        closeSocket();
        if (MonitorService.current != null) MonitorService.current.disconnected();
        if (view != null) {
            view.accept(new JSObject().put("id",socketId).put("closed",true));
            view = null;
            socketId = null;
        }
    }

    private void closeSocket() {
        WebSocket old = socket;
        socket = null;
        lastFrame = 0;
        if (old != null) old.cancel();
    }
}
