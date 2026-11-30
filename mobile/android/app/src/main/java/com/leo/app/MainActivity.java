package com.leo.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // the home-screen widget gets its numbers from the app through this small plugin
        registerPlugin(WidgetBridgePlugin.class);
        // steps and sleep from Health Connect
        registerPlugin(LeoHealthPlugin.class);
        // calls from the phone to a contact, after the user confirms
        registerPlugin(LeoCallPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
