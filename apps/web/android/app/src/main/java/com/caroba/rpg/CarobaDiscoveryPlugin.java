package com.caroba.rpg;

import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.LinkedHashMap;

@CapacitorPlugin(name = "CarobaDiscovery")
public class CarobaDiscoveryPlugin extends Plugin {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final LinkedHashMap<String, JSObject> servers = new LinkedHashMap<>();
    private final ArrayDeque<NsdServiceInfo> queue = new ArrayDeque<>();
    private NsdManager manager;
    private NsdManager.DiscoveryListener listener;
    private PluginCall pending;
    private boolean resolving;
    private final Runnable timeout = () -> finish(null);

    @PluginMethod
    public void discover(PluginCall call) {
        handler.post(() -> {
            if (pending != null) { call.reject("Uma busca já está em andamento."); return; }
            pending = call;
            servers.clear(); queue.clear(); resolving = false;
            manager = (NsdManager) getContext().getSystemService(Context.NSD_SERVICE);
            if (manager == null) { finish("Busca de rede indisponível."); return; }
            final NsdManager.DiscoveryListener current = new NsdManager.DiscoveryListener() {
                public void onDiscoveryStarted(String type) {}
                public void onDiscoveryStopped(String type) {}
                public void onStartDiscoveryFailed(String type, int error) { handler.post(() -> { if (listener == this) finish("Não foi possível buscar na rede Wi-Fi."); }); }
                public void onStopDiscoveryFailed(String type, int error) {}
                public void onServiceFound(NsdServiceInfo info) {
                    handler.post(() -> { if (listener == this && queue.size() < 32) { queue.add(info); resolveNext(); } });
                }
                public void onServiceLost(NsdServiceInfo info) { handler.post(() -> { if (listener == this) servers.remove(info.getServiceName()); }); }
            };
            listener = current;
            try {
                manager.discoverServices("_caroba-rpg._tcp.", NsdManager.PROTOCOL_DNS_SD, current);
                handler.postDelayed(timeout, 7000);
            } catch (Exception error) { finish("Não foi possível buscar na rede Wi-Fi."); }
        });
    }

    @SuppressWarnings("deprecation")
    private void resolveNext() {
        if (pending == null || resolving || queue.isEmpty()) return;
        resolving = true;
        final PluginCall current = pending;
        final NsdServiceInfo info = queue.remove();
        try {
            manager.resolveService(info, new NsdManager.ResolveListener() {
                public void onResolveFailed(NsdServiceInfo service, int error) { handler.post(() -> { if (pending == current) { resolving = false; resolveNext(); } }); }
                public void onServiceResolved(NsdServiceInfo service) {
                    handler.post(() -> {
                        if (pending != current) return;
                        if ("caroba-rpg".equals(attribute(service, "app")) && "1".equals(attribute(service, "version")) && service.getHost() != null) {
                            String address = service.getHost().getHostAddress();
                            JSObject item = new JSObject();
                            item.put("id", attribute(service, "id"));
                            item.put("name", attribute(service, "name"));
                            item.put("origin", "http://" + address + ":" + service.getPort());
                            servers.put(service.getServiceName(), item);
                        }
                        resolving = false; resolveNext();
                    });
                }
            });
        } catch (Exception error) { resolving = false; resolveNext(); }
    }

    private String attribute(NsdServiceInfo info, String name) {
        byte[] value = info.getAttributes().get(name);
        return value == null ? "" : new String(value, StandardCharsets.UTF_8);
    }

    private void finish(String error) {
        handler.removeCallbacks(timeout);
        PluginCall call = pending;
        pending = null;
        NsdManager.DiscoveryListener current = listener;
        listener = null;
        if (current != null && manager != null) try { manager.stopServiceDiscovery(current); } catch (Exception ignored) {}
        queue.clear(); resolving = false;
        if (call != null) {
            if (error != null) call.reject(error);
            else {
                JSArray results = new JSArray();
                for (JSObject server : servers.values()) results.put(server);
                JSObject response = new JSObject(); response.put("servers", results); call.resolve(response);
            }
        }
    }

    @Override protected void handleOnPause() { handler.post(() -> finish(null)); }
    @Override protected void handleOnDestroy() { handler.post(() -> finish(null)); }
}
