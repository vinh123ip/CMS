package vn.cms.staff_mobile

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.LocationManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.wifi.WifiInfo
import android.net.wifi.WifiManager
import android.os.Build
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    companion object {
        private const val CHANNEL = "vn.cms.staff_mobile/wifi"
        private const val REQ_LOCATION = 4012
        private val PLACEHOLDER_BSSIDS = setOf(
            "00:00:00:00:00:00",
            "02:00:00:00:00:00",
            "ff:ff:ff:ff:ff:ff",
        )
    }

    private var pendingPermissionResult: MethodChannel.Result? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "checkPermission" -> result.success(hasLocationPermission())
                    "requestPermission" -> {
                        if (hasLocationPermission()) {
                            result.success(true)
                        } else if (pendingPermissionResult != null) {
                            result.error("permission_busy", "Đang chờ phản hồi cấp quyền.", null)
                        } else {
                            pendingPermissionResult = result
                            ActivityCompat.requestPermissions(
                                this,
                                arrayOf(Manifest.permission.ACCESS_FINE_LOCATION),
                                REQ_LOCATION,
                            )
                        }
                    }
                    "readWifiInfo" -> result.success(readWifiInfoMap())
                    else -> result.notImplemented()
                }
            }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        if (requestCode == REQ_LOCATION) {
            val granted = grantResults.isNotEmpty() &&
                grantResults[0] == PackageManager.PERMISSION_GRANTED
            pendingPermissionResult?.success(granted)
            pendingPermissionResult = null
            return
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    }

    private fun hasLocationPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.ACCESS_FINE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
    }

    private fun isLocationServiceEnabled(): Boolean {
        val lm = getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return false
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            lm.isLocationEnabled
        } else {
            @Suppress("DEPRECATION")
            lm.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
                lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
        }
    }

    private fun readWifiInfoMap(): Map<String, Any?> {
        if (!hasLocationPermission()) {
            return mapOf(
                "status" to "permission_denied",
                "message" to "Chưa cấp quyền vị trí để đọc tên Wi-Fi (SSID/BSSID).",
            )
        }
        if (!isLocationServiceEnabled()) {
            return mapOf(
                "status" to "location_disabled",
                "message" to "Hãy bật Dịch vụ vị trí (Location) trên Android để đọc Wi-Fi.",
            )
        }

        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        val activeNetwork = cm?.activeNetwork
        val capabilities = activeNetwork?.let { cm.getNetworkCapabilities(it) }
        val onWifi = capabilities?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
        if (!onWifi) {
            return mapOf(
                "status" to "not_on_wifi",
                "message" to "Thiết bị chưa kết nối mạng Wi-Fi.",
            )
        }

        var wifiInfo: WifiInfo? = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            wifiInfo = capabilities?.transportInfo as? WifiInfo
        }
        if (wifiInfo == null) {
            val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
            @Suppress("DEPRECATION")
            wifiInfo = wm?.connectionInfo
        }

        if (wifiInfo == null) {
            return mapOf(
                "status" to "unavailable",
                "message" to "Không đọc được thông tin điểm phát Wi-Fi từ hệ điều hành.",
            )
        }

        val rawSsid = wifiInfo.ssid ?: ""
        val ssid = rawSsid.removePrefix("\"").removeSuffix("\"")
        val bssid = (wifiInfo.bssid ?: "").lowercase()

        if (ssid.isEmpty() || ssid.equals("<unknown ssid>", ignoreCase = true)) {
            return mapOf(
                "status" to "unavailable",
                "message" to "Hệ điều hành trả về <unknown ssid>. Kiểm tra lại quyền vị trí và kết nối Wi-Fi.",
            )
        }
        if (bssid.isEmpty() || bssid in PLACEHOLDER_BSSIDS) {
            return mapOf(
                "status" to "placeholder_bssid",
                "ssid" to ssid,
                "bssid" to bssid,
                "message" to "Thiết bị trả về BSSID giữ chỗ ($bssid), không dùng được để chấm công thật.",
            )
        }

        return mapOf(
            "status" to "ok",
            "ssid" to ssid,
            "bssid" to bssid,
        )
    }
}
