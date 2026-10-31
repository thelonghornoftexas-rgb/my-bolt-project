package com.votenandi.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import android.view.WindowManager;

@CapacitorPlugin(name = "ScreenshotBlocker")
public class ScreenshotBlockerPlugin extends Plugin {

    private boolean isBlocked = false;

    @PluginMethod
    public void enable(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            getActivity().getWindow().setFlags(
                WindowManager.LayoutParams.FLAG_SECURE,
                WindowManager.LayoutParams.FLAG_SECURE
            );
            isBlocked = true;
            call.resolve();
        });
    }

    @PluginMethod
    public void disable(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            getActivity().getWindow().clearFlags(
                WindowManager.LayoutParams.FLAG_SECURE
            );
            isBlocked = false;
            call.resolve();
        });
    }

    @PluginMethod
    public void isBlocked(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("blocked", isBlocked);
        call.resolve(ret);
    }
}
