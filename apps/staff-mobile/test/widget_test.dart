import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:staff_mobile/core/config/app_config.dart';
import 'package:staff_mobile/core/models/openapi_models.dart';
import 'package:staff_mobile/core/network/cms_api_client.dart';
import 'package:staff_mobile/core/utils/vn_time.dart';
import 'package:staff_mobile/features/shifts/shift_controller.dart';
import 'package:staff_mobile/features/wifi/wifi_adapter.dart';
import 'package:staff_mobile/main.dart';

class FakeWifiAdapter implements WifiAdapter {
  FakeWifiAdapter(this.reading);

  WifiReading reading;
  bool permissionGranted = true;

  @override
  Future<WifiReading> readWifi() async => reading;

  @override
  Future<bool> requestPermission() async => permissionGranted;
}

ShiftModel buildShift({
  required int id,
  required DateTime startsUtc,
  required DateTime endsUtc,
  String? checkIn,
  String? checkOut,
}) {
  return ShiftModel(
    shiftId: id,
    userId: 1,
    startsAt: startsUtc.toUtc().toIso8601String(),
    endsAt: endsUtc.toUtc().toIso8601String(),
    checkIn: checkIn,
    checkOut: checkOut,
    source: checkIn != null ? 'wifi' : null,
    events: const [],
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('VnTime luôn chuyển sang UTC+7 (Asia/Ho_Chi_Minh)', () {
    expect(VnTime.formatTime('2026-11-30T01:00:00Z'), '08:00');
    expect(VnTime.formatDate('2026-11-30T17:30:00Z'), '01/12/2026');
  });

  test('ShiftController đánh giá đủ trạng thái ca làm', () {
    final now = DateTime.utc(2026, 12, 1, 5, 0);
    final api = CmsApiClient(
      baseUrlProvider: () => 'http://127.0.0.1:5000',
      httpClient: MockClient((_) async => http.Response('{}', 200)),
    );
    final ctrl = ShiftController(
      session: const SessionModel(
        accessToken: 't',
        tokenType: 'Bearer',
        expiresIn: 28800,
        branchId: 1,
        role: 'staff',
        username: 'staff',
      ),
      apiClient: api,
      wifiAdapter: FakeWifiAdapter(
        const WifiReading(
          status: WifiReadingStatus.ok,
          ssid: 'CMS-Demo',
          bssid: '02:00:00:00:00:01',
        ),
      ),
      onSessionExpired: () {},
      clock: () => now,
    );

    expect(ctrl.evaluateLifecycle(null), ShiftLifecycle.none);
    expect(
      ctrl.evaluateLifecycle(
        buildShift(
          id: 1,
          startsUtc: now.add(const Duration(hours: 1)),
          endsUtc: now.add(const Duration(hours: 5)),
        ),
      ),
      ShiftLifecycle.beforeStart,
    );
    expect(
      ctrl.evaluateLifecycle(
        buildShift(
          id: 2,
          startsUtc: now.subtract(const Duration(hours: 1)),
          endsUtc: now.add(const Duration(hours: 3)),
        ),
      ),
      ShiftLifecycle.activeReadyCheckIn,
    );
    expect(
      ctrl.evaluateLifecycle(
        buildShift(
          id: 3,
          startsUtc: now.subtract(const Duration(hours: 1)),
          endsUtc: now.add(const Duration(hours: 3)),
          checkIn: now.subtract(const Duration(minutes: 30)).toIso8601String(),
        ),
      ),
      ShiftLifecycle.activeReadyCheckOut,
    );
    expect(
      ctrl.evaluateLifecycle(
        buildShift(
          id: 4,
          startsUtc: now.subtract(const Duration(hours: 5)),
          endsUtc: now.subtract(const Duration(hours: 1)),
          checkIn: now.subtract(const Duration(hours: 5)).toIso8601String(),
          checkOut: now.subtract(const Duration(hours: 1)).toIso8601String(),
        ),
      ),
      ShiftLifecycle.completed,
    );
    expect(
      ctrl.evaluateLifecycle(
        buildShift(
          id: 5,
          startsUtc: now.subtract(const Duration(hours: 5)),
          endsUtc: now.subtract(const Duration(hours: 1)),
        ),
      ),
      ShiftLifecycle.missedWindow,
    );
  });

  test('Giữ nguyên request_id khi mất mạng và không báo thành công giả khi server trả 403', () async {
    final now = DateTime.utc(2026, 12, 1, 5, 0);
    final seenRequestIds = <String>[];
    var callNum = 0;

    final mockHttp = MockClient((req) async {
      if (req.url.path.endsWith('/shifts/today')) {
        return http.Response(
          jsonEncode({
            'items': [
              {
                'shift_id': 1,
                'user_id': 1,
                'starts_at': now.subtract(const Duration(hours: 1)).toIso8601String(),
                'ends_at': now.add(const Duration(hours: 4)).toIso8601String(),
                'check_in': null,
                'check_out': null,
                'source': null,
                'events': [],
              },
            ],
          }),
          200,
        );
      }
      if (req.url.path.endsWith('/attendance/check-in')) {
        callNum += 1;
        final body = jsonDecode(req.body) as Map<String, dynamic>;
        seenRequestIds.add(body['request_id'] as String);
        if (callNum == 1) {
          throw const SocketException('Network lost');
        }
        if (callNum == 2) {
          return http.Response.bytes(
            utf8.encode(
              jsonEncode({
                'request_id': '11111111-1111-4111-8111-111111111111',
                'status': 'error',
                'error': {
                  'code': 'wifi_denied',
                  'message': 'Điểm phát Wi-Fi chưa được đăng ký cho quán.',
                },
              }),
            ),
            403,
            headers: {
              'content-type': 'application/json; charset=utf-8',
              'x-request-id': '11111111-1111-4111-8111-111111111111',
            },
          );
        }
        return http.Response(
          jsonEncode({
            'shift_id': 1,
            'action': 'check_in',
            'actual_time': now.toIso8601String(),
            'recorded_at': now.toIso8601String(),
            'recorded_by': 1,
            'source': 'wifi',
            'reason': null,
          }),
          200,
        );
      }
      return http.Response('{}', 404);
    });

    final api = CmsApiClient(
      baseUrlProvider: () => 'http://127.0.0.1:5000',
      httpClient: mockHttp,
    );
    final wifi = FakeWifiAdapter(
      const WifiReading(
        status: WifiReadingStatus.ok,
        ssid: 'Wrong-Wifi',
        bssid: '02:00:00:00:00:99',
        isSimulated: true,
      ),
    );
    final ctrl = ShiftController(
      session: const SessionModel(
        accessToken: 'tok',
        tokenType: 'Bearer',
        expiresIn: 28800,
        branchId: 1,
        role: 'staff',
        username: 'staff',
      ),
      apiClient: api,
      wifiAdapter: wifi,
      onSessionExpired: () {},
      clock: () => now,
    );

    await ctrl.initialize();

    // Lần 1: lỗi mạng -> phải giữ nguyên request_id
    await ctrl.submitPunch(isCheckOut: false);
    expect(ctrl.canRetrySameUuid, isTrue);
    expect(ctrl.lastPunchResult, isNull);

    // Lần 2: retry -> cùng request_id, nhưng server trả 403 -> KHÔNG báo thành công giả
    await ctrl.submitPunch(isCheckOut: false);
    expect(seenRequestIds[0], equals(seenRequestIds[1]));
    expect(ctrl.lastPunchResult, isNull);
    expect(ctrl.selectedShift?.checkIn, isNull);
    expect(ctrl.punchErrorTitle, contains('403'));

    // Lần 3: đổi sang Wi-Fi hợp lệ -> tạo UUID mới và thành công
    wifi.reading = const WifiReading(
      status: WifiReadingStatus.ok,
      ssid: 'CMS-Demo',
      bssid: '02:00:00:00:00:01',
      isSimulated: true,
    );
    await ctrl.submitPunch(isCheckOut: false);
    expect(seenRequestIds[2], isNot(equals(seenRequestIds[1])));
    expect(ctrl.lastPunchResult?.action, 'check_in');
  });

  testWidgets('UI hiển thị nhãn Wi-Fi mô phỏng và luồng đăng nhập -> vào ca', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final config = AppConfig(prefs: prefs, initialBaseUrl: 'http://127.0.0.1:5000');

    final now = DateTime.now().toUtc();
    var checkedIn = false;

    final mockHttp = MockClient((req) async {
      if (req.url.path.endsWith('/auth/login')) {
        return http.Response(
          jsonEncode({
            'access_token': 'staff-token',
            'token_type': 'Bearer',
            'expires_in': 28800,
            'branch_id': 1,
            'role': 'staff',
          }),
          200,
        );
      }
      if (req.url.path.endsWith('/shifts/today')) {
        return http.Response(
          jsonEncode({
            'items': [
              {
                'shift_id': 10,
                'user_id': 1,
                'starts_at': now.subtract(const Duration(hours: 1)).toIso8601String(),
                'ends_at': now.add(const Duration(hours: 5)).toIso8601String(),
                'check_in': checkedIn ? now.toIso8601String() : null,
                'check_out': null,
                'source': checkedIn ? 'wifi' : null,
                'events': [],
              },
            ],
          }),
          200,
        );
      }
      if (req.url.path.endsWith('/attendance/check-in')) {
        checkedIn = true;
        return http.Response(
          jsonEncode({
            'shift_id': 10,
            'action': 'check_in',
            'actual_time': now.toIso8601String(),
            'recorded_at': now.toIso8601String(),
            'recorded_by': 1,
            'source': 'wifi',
            'reason': null,
          }),
          200,
        );
      }
      return http.Response('{}', 404);
    });

    final apiClient = CmsApiClient(
      baseUrlProvider: () => config.apiBaseUrl,
      httpClient: mockHttp,
    );
    final wifi = FakeWifiAdapter(
      const WifiReading(
        status: WifiReadingStatus.ok,
        ssid: 'CMS-Demo',
        bssid: '02:00:00:00:00:01',
        isSimulated: true,
      ),
    );

    await tester.pumpWidget(
      CmsStaffApp(
        config: config,
        apiClientOverride: apiClient,
        wifiAdapterOverride: wifi,
      ),
    );

    await tester.enterText(find.byType(TextField).at(0), 'staff');
    await tester.enterText(find.byType(TextField).at(1), 'demo-pass');
    await tester.tap(find.text('Đăng nhập'));
    await tester.pumpAndSettle();

    expect(find.text('Ca hôm nay'), findsOneWidget);
    expect(find.text('Wi-Fi mô phỏng'), findsOneWidget);
    expect(find.text('SSID: CMS-Demo'), findsOneWidget);
    expect(find.text('Vào ca'), findsOneWidget);

    await tester.tap(find.text('Vào ca'));
    await tester.pumpAndSettle();

    expect(find.text('Đã xác nhận Vào ca'), findsOneWidget);
    expect(find.text('Kết ca'), findsOneWidget);
  });

  testWidgets('Xử lý thiếu quyền vị trí và BSSID giữ chỗ 02:00:00:00:00:00', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final config = AppConfig(prefs: prefs, initialBaseUrl: 'http://127.0.0.1:5000');
    final now = DateTime.now().toUtc();

    final mockHttp = MockClient((req) async {
      if (req.url.path.endsWith('/auth/login')) {
        return http.Response(
          jsonEncode({
            'access_token': 'staff-token',
            'token_type': 'Bearer',
            'expires_in': 28800,
            'branch_id': 1,
            'role': 'staff',
          }),
          200,
        );
      }
      if (req.url.path.endsWith('/shifts/today')) {
        return http.Response(
          jsonEncode({
            'items': [
              {
                'shift_id': 11,
                'user_id': 1,
                'starts_at': now.subtract(const Duration(hours: 1)).toIso8601String(),
                'ends_at': now.add(const Duration(hours: 4)).toIso8601String(),
                'check_in': null,
                'check_out': null,
                'source': null,
                'events': [],
              },
            ],
          }),
          200,
        );
      }
      return http.Response('{}', 404);
    });

    final wifi = FakeWifiAdapter(
      const WifiReading(
        status: WifiReadingStatus.permissionDenied,
        message: 'Cần cấp quyền vị trí để đọc SSID/BSSID.',
      ),
    );

    await tester.pumpWidget(
      CmsStaffApp(
        config: config,
        apiClientOverride: CmsApiClient(
          baseUrlProvider: () => config.apiBaseUrl,
          httpClient: mockHttp,
        ),
        wifiAdapterOverride: wifi,
      ),
    );

    await tester.enterText(find.byType(TextField).at(0), 'staff');
    await tester.enterText(find.byType(TextField).at(1), 'demo-pass');
    await tester.tap(find.text('Đăng nhập'));
    await tester.pumpAndSettle();

    expect(find.text('Cấp quyền vị trí'), findsOneWidget);

    // Chuyển sang BSSID giữ chỗ sau khi cấp quyền
    wifi.reading = const WifiReading(
      status: WifiReadingStatus.placeholderBssid,
      ssid: 'CMS-Demo',
      bssid: '02:00:00:00:00:00',
      message: 'BSSID là giá trị giữ chỗ (02:00:00:00:00:00).',
    );
    await tester.tap(find.text('Cấp quyền vị trí'));
    await tester.pumpAndSettle();

    expect(find.textContaining('02:00:00:00:00:00'), findsWidgets);
  });
}
