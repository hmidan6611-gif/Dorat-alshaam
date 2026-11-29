package com.wakeeli.app

import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.time.Duration
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Reads the day's steps and the night's sleep from Health Connect (read only), after the user allows it.
 * JS: WakeeliHealth.status() → {available, needsUpdate, granted, steps, sleep}
 *     WakeeliHealth.request() → same, after the Health Connect permission screen
 *     WakeeliHealth.read({days}) → {days: [{date: "YYYY-MM-DD", steps?, sleepMinutes?}]}
 */
@CapacitorPlugin(name = "WakeeliHealth")
class WakeeliHealthPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val stepsPerm = HealthPermission.getReadPermission(StepsRecord::class)
    private val sleepPerm = HealthPermission.getReadPermission(SleepSessionRecord::class)
    private val perms = setOf(stepsPerm, sleepPerm)
    private val contract = PermissionController.createRequestPermissionResultContract()

    override fun handleOnDestroy() {
        super.handleOnDestroy()
        scope.cancel()
    }

    private fun sdk(): Int = HealthConnectClient.getSdkStatus(context)

    private suspend fun statusObj(): JSObject {
        val st = sdk()
        val ret = JSObject()
        ret.put("available", st == HealthConnectClient.SDK_AVAILABLE)
        ret.put("needsUpdate", st == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED)
        if (st != HealthConnectClient.SDK_AVAILABLE) {
            ret.put("granted", false)
            return ret
        }
        val g = HealthConnectClient.getOrCreate(context).permissionController.getGrantedPermissions()
        ret.put("steps", g.contains(stepsPerm))
        ret.put("sleep", g.contains(sleepPerm))
        ret.put("granted", g.contains(stepsPerm) || g.contains(sleepPerm))
        return ret
    }

    @PluginMethod
    fun status(call: PluginCall) {
        scope.launch {
            try { call.resolve(statusObj()) } catch (e: Exception) { call.reject(e.message ?: "error") }
        }
    }

    @PluginMethod
    fun request(call: PluginCall) {
        val st = sdk()
        if (st == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) {
            // Health Connect is missing or too old: open its page in the Play Store
            try {
                val i = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=com.google.android.apps.healthdata&url=healthconnect%3A%2F%2Fonboarding"))
                i.setPackage("com.android.vending")
                i.putExtra("overlay", true)
                i.putExtra("callerId", context.packageName)
                activity.startActivity(i)
            } catch (e: Exception) { /* no Play Store */ }
            call.reject("update_required")
            return
        }
        if (st != HealthConnectClient.SDK_AVAILABLE) {
            call.reject("unavailable")
            return
        }
        scope.launch {
            try {
                val g = HealthConnectClient.getOrCreate(context).permissionController.getGrantedPermissions()
                if (g.containsAll(perms)) {
                    call.resolve(statusObj())
                    return@launch
                }
                startActivityForResult(call, contract.createIntent(context, perms), "onPermissions")
            } catch (e: Exception) {
                call.reject(e.message ?: "error")
            }
        }
    }

    @ActivityCallback
    private fun onPermissions(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        scope.launch {
            try { call.resolve(statusObj()) } catch (e: Exception) { call.reject(e.message ?: "error") }
        }
    }

    @PluginMethod
    fun read(call: PluginCall) {
        val days = (call.getInt("days", 7) ?: 7).coerceIn(1, 31)
        scope.launch {
            try {
                if (sdk() != HealthConnectClient.SDK_AVAILABLE) {
                    call.reject("unavailable")
                    return@launch
                }
                val client = HealthConnectClient.getOrCreate(context)
                val g = client.permissionController.getGrantedPermissions()
                val zone = ZoneId.systemDefault()
                val today = LocalDate.now(zone)
                val arr = JSArray()
                for (i in days - 1 downTo 0) {
                    val d = today.minusDays(i.toLong())
                    val o = JSObject()
                    o.put("date", d.toString())
                    if (g.contains(stepsPerm)) {
                        val start = d.atStartOfDay(zone).toInstant()
                        val end = d.plusDays(1).atStartOfDay(zone).toInstant()
                        val agg = client.aggregate(AggregateRequest(setOf(StepsRecord.COUNT_TOTAL), TimeRangeFilter.between(start, end)))
                        o.put("steps", agg[StepsRecord.COUNT_TOTAL] ?: 0L)
                    }
                    if (g.contains(sleepPerm)) {
                        // the night that ends on day d: sessions ending between 18:00 the day before and 18:00 that day
                        val s0 = d.minusDays(1).atTime(18, 0).atZone(zone).toInstant()
                        val s1 = d.atTime(18, 0).atZone(zone).toInstant()
                        val recs = client.readRecords(ReadRecordsRequest(SleepSessionRecord::class, TimeRangeFilter.between(s0, s1))).records
                        var mins = 0L
                        for (r in recs) {
                            if (r.endTime.isAfter(s0) && !r.endTime.isAfter(s1)) mins += Duration.between(r.startTime, r.endTime).toMinutes()
                        }
                        if (mins > 0) o.put("sleepMinutes", mins)
                    }
                    arr.put(o)
                }
                val ret = JSObject()
                ret.put("days", arr)
                call.resolve(ret)
            } catch (e: Exception) {
                call.reject(e.message ?: "error")
            }
        }
    }
}
