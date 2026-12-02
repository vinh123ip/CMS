import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

enum WifiSourceMode {
  realDevice,
  mockAllowed,
  mockDenied,
}

class AppConfig extends ChangeNotifier {
  AppConfig({
    required SharedPreferences prefs,
    String? initialBaseUrl,
  })  : _prefs = prefs,
        _apiBaseUrl = normalizeBaseUrl(
          prefs.getString(_keyBaseUrl) ?? initialBaseUrl ?? defaultBaseUrl,
        );

  static const String defaultBaseUrl = String.fromEnvironment(
    'CMS_API_BASE_URL',
    defaultValue: 'http://10.0.2.2:5000',
  );

  /// Cho phép mô phỏng Wi-Fi trong bản debug hoặc bản demo build có cờ CMS_DEMO_WIFI=true.
  static const bool demoWifiEnabled =
      kDebugMode || bool.fromEnvironment('CMS_DEMO_WIFI', defaultValue: false);

  static const String demoSsid = 'CMS-Demo';
  static const String demoBssid = '02:00:00:00:00:01';
  static const String deniedDemoSsid = 'Khach-Guest';
  static const String deniedDemoBssid = '02:00:00:00:00:99';

  static const String _keyBaseUrl = 'cms_api_base_url';
  static const String _keyWifiMode = 'cms_demo_wifi_mode';

  final SharedPreferences _prefs;
  String _apiBaseUrl;
  WifiSourceMode? _wifiModeOverride;

  String get apiBaseUrl => _apiBaseUrl;

  WifiSourceMode get wifiMode {
    if (!demoWifiEnabled) return WifiSourceMode.realDevice;
    if (_wifiModeOverride != null) return _wifiModeOverride!;
    final saved = _prefs.getString(_keyWifiMode);
    return WifiSourceMode.values.firstWhere(
      (m) => m.name == saved,
      orElse: () => WifiSourceMode.realDevice,
    );
  }

  static String normalizeBaseUrl(String raw) {
    var cleaned = raw.trim();
    if (cleaned.isEmpty) return defaultBaseUrl;
    if (!cleaned.startsWith('http://') && !cleaned.startsWith('https://')) {
      cleaned = 'http://$cleaned';
    }
    while (cleaned.endsWith('/')) {
      cleaned = cleaned.substring(0, cleaned.length - 1);
    }
    return cleaned;
  }

  Future<void> setApiBaseUrl(String url) async {
    _apiBaseUrl = normalizeBaseUrl(url);
    await _prefs.setString(_keyBaseUrl, _apiBaseUrl);
    notifyListeners();
  }

  Future<void> setWifiMode(WifiSourceMode mode) async {
    if (!demoWifiEnabled) return;
    _wifiModeOverride = mode;
    await _prefs.setString(_keyWifiMode, mode.name);
    notifyListeners();
  }
}
