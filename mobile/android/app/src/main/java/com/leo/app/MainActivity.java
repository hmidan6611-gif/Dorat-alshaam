package com.leo.app;

import android.content.Intent;
import android.net.Uri;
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
        // bank text messages → expenses, read on the phone only
        registerPlugin(LeoSmsPlugin.class);
        // opens the "default digital assistant" settings page
        registerPlugin(LeoSystemPlugin.class);
        asVoiceLink(getIntent());
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        asVoiceLink(intent);
        super.onNewIntent(intent);
    }

    /** LEO as the phone's assistant (long-press power/home, or a voice command): open it listening, through leo://voice */
    private static void asVoiceLink(Intent intent) {
        if (intent == null) return;
        String a = intent.getAction();
        if (Intent.ACTION_ASSIST.equals(a) || Intent.ACTION_VOICE_COMMAND.equals(a) || "android.intent.action.SEARCH_LONG_PRESS".equals(a)) {
            intent.setAction(Intent.ACTION_VIEW);
            intent.setData(Uri.parse("leo://voice"));
        }
    }
}
