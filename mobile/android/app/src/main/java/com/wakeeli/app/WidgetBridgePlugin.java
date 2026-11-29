package com.wakeeli.app;

import android.content.Context;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The app sends what the widget shows (a small JSON string); the widget redraws right away. */
@CapacitorPlugin(name = "WakeeliWidget")
public class WidgetBridgePlugin extends Plugin {
    @PluginMethod
    public void update(PluginCall call) {
        String json = call.getString("json", "{}");
        Context ctx = getContext();
        ctx.getSharedPreferences(WakeeliWidget.PREFS, Context.MODE_PRIVATE).edit().putString("data", json).apply();
        WakeeliWidget.updateAll(ctx);
        call.resolve();
    }
}
