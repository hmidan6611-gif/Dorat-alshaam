package com.wakeeli.app

import android.app.Activity
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/** Health Connect shows this when the user asks why Wakeeli wants their steps and sleep. */
class HealthRationaleActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val pad = (24 * resources.displayMetrics.density).toInt()
        val box = LinearLayout(this)
        box.orientation = LinearLayout.VERTICAL
        box.gravity = Gravity.CENTER
        box.setPadding(pad, pad, pad, pad)
        val text = TextView(this)
        text.textSize = 17f
        text.text = "وكيلي يقرأ خطواتك ونومك من Health Connect بس عشان يعرضها لك في «صحتي» ويحسب معدلاتك وتحدياتك. ما يكتب أي بيانات، ولا يرسلها لأحد غيرك.\n\n" +
            "Wakeeli reads your steps and sleep from Health Connect only to show them in Health and to work out your averages and challenges. It writes nothing and shares nothing."
        val close = Button(this)
        close.text = "تمام / OK"
        close.setOnClickListener { finish() }
        box.addView(text)
        box.addView(close)
        setContentView(box)
    }
}
