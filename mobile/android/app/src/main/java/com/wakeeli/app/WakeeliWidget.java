package com.wakeeli.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

/** Home-screen widget: what is left of the budget, today's tasks, and a button that opens the agent listening. */
public class WakeeliWidget extends AppWidgetProvider {
    static final String PREFS = "wakeeli_widget";

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) mgr.updateAppWidget(id, build(ctx));
    }

    static void updateAll(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, WakeeliWidget.class));
        for (int id : ids) mgr.updateAppWidget(id, build(ctx));
    }

    private static PendingIntent open(Context ctx, String url, int code) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url), ctx, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static RemoteViews build(Context ctx) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.wakeeli_widget);
        String title = "وكيلي", leftLabel = "المتبقي", left = "—", empty = "افتح وكيلي مرة عشان تظهر مهامك هنا";
        StringBuilder tasks = new StringBuilder();
        try {
            JSONObject d = new JSONObject(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("data", "{}"));
            title = d.optString("title", title);
            leftLabel = d.optString("leftLabel", leftLabel);
            left = d.optString("left", left);
            empty = d.optString("empty", empty);
            JSONArray t = d.optJSONArray("tasks");
            if (t != null) for (int k = 0; k < t.length() && k < 4; k++) tasks.append(k > 0 ? "\n" : "").append("• ").append(t.optString(k));
        } catch (Exception ignored) { }
        v.setTextViewText(R.id.wTitle, title);
        v.setTextViewText(R.id.wLeftLabel, leftLabel);
        v.setTextViewText(R.id.wLeft, left);
        v.setTextViewText(R.id.wTasks, tasks.length() > 0 ? tasks.toString() : empty);
        v.setOnClickPendingIntent(R.id.wRoot, open(ctx, "wakeeli://home", 1));
        v.setOnClickPendingIntent(R.id.wMic, open(ctx, "wakeeli://voice", 2));
        return v;
    }
}
