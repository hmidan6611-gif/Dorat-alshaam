package com.leo.app;

import android.content.Intent;
import android.provider.Settings;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Opens the phone's settings page where the user picks the default digital assistant,
 * so a long press on the power or home button opens LEO already listening.
 */
@CapacitorPlugin(name = "LeoSystem")
public class LeoSystemPlugin extends Plugin {

    @PluginMethod
    public void openAssistantSettings(PluginCall call) {
        String[] actions = { Settings.ACTION_VOICE_INPUT_SETTINGS, Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS, Settings.ACTION_SETTINGS };
        for (String a : actions) {
            try {
                Intent i = new Intent(a);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (i.resolveActivity(getContext().getPackageManager()) == null) continue;
                getActivity().startActivity(i);
                call.resolve();
                return;
            } catch (Exception e) {
                // try the next settings page
            }
        }
        call.reject("no settings page");
    }
}
