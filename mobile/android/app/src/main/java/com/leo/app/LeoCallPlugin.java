package com.leo.app;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Places a phone call from the user's own phone after they confirm it in the app.
 * JS: LeoCall.call({number}) → {placed: true, direct: boolean}
 * With the CALL_PHONE permission the call starts right away; without it the dialer opens with the number filled in.
 */
@CapacitorPlugin(name = "LeoCall", permissions = { @Permission(strings = { Manifest.permission.CALL_PHONE }, alias = "call") })
public class LeoCallPlugin extends Plugin {

    private static String clean(String n) {
        return n == null ? "" : n.replaceAll("[^0-9+*#]", "");
    }

    @PluginMethod
    public void call(PluginCall call) {
        String number = clean(call.getString("number"));
        if (number.isEmpty()) {
            call.reject("no number");
            return;
        }
        if (getPermissionState("call") == PermissionState.GRANTED) {
            dial(call, number, true);
        } else {
            requestPermissionForAlias("call", call, "afterPermission");
        }
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        String number = clean(call.getString("number"));
        dial(call, number, getPermissionState("call") == PermissionState.GRANTED);
    }

    private void dial(PluginCall call, String number, boolean direct) {
        try {
            Intent i = new Intent(direct ? Intent.ACTION_CALL : Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(number)));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(i);
            JSObject ret = new JSObject();
            ret.put("placed", true);
            ret.put("direct", direct);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("could not start the call", e);
        }
    }
}
