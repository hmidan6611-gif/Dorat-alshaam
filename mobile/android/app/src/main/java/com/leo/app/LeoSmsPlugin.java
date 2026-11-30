package com.leo.app;

import android.Manifest;
import android.database.Cursor;
import android.provider.Telephony;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Reads the phone's SMS inbox so Leo can log bank card purchases by itself. Read-only; nothing leaves the phone.
 * JS: LeoSms.status() → {granted}; LeoSms.request() → {granted}; LeoSms.read({since, limit}) → {messages: [{address, body, date}]}
 */
@CapacitorPlugin(name = "LeoSms", permissions = { @Permission(strings = { Manifest.permission.READ_SMS }, alias = "sms") })
public class LeoSmsPlugin extends Plugin {

    private boolean granted() {
        return getPermissionState("sms") == PermissionState.GRANTED;
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", granted());
        call.resolve(r);
    }

    @PluginMethod
    public void request(PluginCall call) {
        if (granted()) {
            status(call);
        } else {
            requestPermissionForAlias("sms", call, "afterPermission");
        }
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        status(call);
    }

    @PluginMethod
    public void read(PluginCall call) {
        if (!granted()) {
            call.reject("SMS permission not granted");
            return;
        }
        long since = call.getData().optLong("since", 0L);
        int limit = Math.max(1, Math.min(call.getData().optInt("limit", 300), 1000));
        JSArray out = new JSArray();
        String[] cols = { Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE };
        try (Cursor c = getContext().getContentResolver().query(Telephony.Sms.Inbox.CONTENT_URI, cols,
                Telephony.Sms.DATE + " > ?", new String[] { String.valueOf(since) }, Telephony.Sms.DATE + " DESC")) {
            if (c != null) {
                while (c.moveToNext() && out.length() < limit) {
                    JSObject m = new JSObject();
                    m.put("address", c.getString(0));
                    m.put("body", c.getString(1));
                    m.put("date", c.getLong(2));
                    out.put(m);
                }
            }
        } catch (Exception e) {
            call.reject("could not read SMS", e);
            return;
        }
        JSObject r = new JSObject();
        r.put("messages", out);
        call.resolve(r);
    }
}
