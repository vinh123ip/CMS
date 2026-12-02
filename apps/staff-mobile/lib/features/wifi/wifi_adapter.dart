import 'package:flutter/services.dart';

import '../../core/config/app_config.dart';

enum WifiReadingStatus {
  ok,
  permissionDenied,
  locationDisabled,
  notOnWifi,
  placeholderBssid,
  unavailable,
}

class WifiReading {
  const WifiReading({
    required this.status,
    this.ssid,
    this.bssid,
    this.isSimulated = false,
    this.message,
  });

  final WifiReadingStatus status;
  final String? ssid;
  final String? bssid;
  final bool isSimulated;
  final String? message;

  bool get isReadyForPunch =>
      status == WifiReadingStatus.ok &&
      ssid != null &&
      ssid!.isNotEmpty &&
      bssid != null &&
      bssid!.isNotEmpty;
}

abstract class WifiAdapter {
  Future<bool> requestPermission();
  Future<WifiReading> readWifi();
}

class MethodChannelWifiAdapter implements WifiAdapter {
  MethodChannelWifiAdapter({required this.config});

  static const MethodChannel _channel = MethodChannel('vn.cms.staff_mobile/wifi');
  static const Set<String> placeholderBssids = {
    '00:00:00:00:00:00',
    '02:00:00:00:00:00',
    'ff:ff:ff:ff:ff:ff',
  };

  final AppConfig config;

  @override
  Future<bool> requestPermission() async {
    if (config.wifiMode != WifiSourceMode.realDevice) {
      return true;
    }
    try {
      final granted = await _channel.invokeMethod<bool>('requestPermission');
      return granted ?? false;
    } on PlatformException {
      return false;
    } on MissingPluginException {
      return false;
    }
  }

  @override
  Future<WifiReading> readWifi() async {
    switch (config.wifiMode) {
      case WifiSourceMode.mockAllowed:
        return const WifiReading(
          status: WifiReadingStatus.ok,
          ssid: AppConfig.demoSsid,
          bssid: AppConfig.demoBssid,
          isSimulated: true,
          message: 'Đang dùng điểm phát mẫu hợp lệ cho demo/emulator.',
        );
      case WifiSourceMode.mockDenied:
        return const WifiReading(
          status: WifiReadingStatus.ok,
          ssid: AppConfig.deniedDemoSsid,
          bssid: AppConfig.deniedDemoBssid,
          isSimulated: true,
          message: 'Đang dùng điểm phát lạ mô phỏng để kiểm tra trường hợp bị từ chối.',
        );
      case WifiSourceMode.realDevice:
        return _readRealDeviceWifi();
    }
  }

  Future<WifiReading> _readRealDeviceWifi() async {
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>('readWifiInfo');
      if (raw == null) {
        return const WifiReading(
          status: WifiReadingStatus.unavailable,
          message: 'Không nhận được phản hồi Wi-Fi từ thiết bị Android.',
        );
      }
      final statusStr = raw['status'] as String? ?? 'unavailable';
      final ssid = raw['ssid'] as String?;
      final bssid = (raw['bssid'] as String?)?.toLowerCase();
      final msg = raw['message'] as String?;

      switch (statusStr) {
        case 'ok':
          if (bssid == null || placeholderBssids.contains(bssid)) {
            return WifiReading(
              status: WifiReadingStatus.placeholderBssid,
              ssid: ssid,
              bssid: bssid,
              message: msg ?? 'Thiết bị trả về BSSID giữ chỗ ($bssid).',
            );
          }
          return WifiReading(
            status: WifiReadingStatus.ok,
            ssid: ssid,
            bssid: bssid,
            isSimulated: false,
          );
        case 'permission_denied':
          return WifiReading(
            status: WifiReadingStatus.permissionDenied,
            message: msg ?? 'Cần cấp quyền vị trí để đọc SSID/BSSID.',
          );
        case 'location_disabled':
          return WifiReading(
            status: WifiReadingStatus.locationDisabled,
            message: msg ?? 'Hãy bật Dịch vụ vị trí (Location) trên thiết bị.',
          );
        case 'not_on_wifi':
          return WifiReading(
            status: WifiReadingStatus.notOnWifi,
            message: msg ?? 'Thiết bị chưa kết nối mạng Wi-Fi.',
          );
        case 'placeholder_bssid':
          return WifiReading(
            status: WifiReadingStatus.placeholderBssid,
            ssid: ssid,
            bssid: bssid,
            message: msg ?? 'BSSID là giá trị giữ chỗ ($bssid).',
          );
        default:
          return WifiReading(
            status: WifiReadingStatus.unavailable,
            message: msg ?? 'Không lấy được thông tin Wi-Fi.',
          );
      }
    } on PlatformException catch (e) {
      return WifiReading(
        status: WifiReadingStatus.unavailable,
        message: e.message ?? 'Lỗi đọc Wi-Fi từ Android.',
      );
    } on MissingPluginException {
      return const WifiReading(
        status: WifiReadingStatus.unavailable,
        message: 'Kênh đọc Wi-Fi chưa sẵn sàng trên nền tảng này.',
      );
    }
  }
}
