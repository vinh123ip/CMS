import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:staff_mobile/core/config/app_config.dart';
import 'package:staff_mobile/main.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('Android Emulator thật: từ chối 403 -> đổi CMS-Demo -> vào ca 200', (tester) async {
    const apiUrl = String.fromEnvironment(
      'CMS_TEST_API_URL',
      defaultValue: 'http://10.0.2.2:5000',
    );
    const staffPassword = String.fromEnvironment('CMS_TEST_STAFF_PW');
    expect(staffPassword, isNotEmpty, reason: 'Cần CMS_TEST_STAFF_PW lúc chạy integration test');

    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final config = AppConfig(prefs: prefs, initialBaseUrl: apiUrl);

    await tester.pumpWidget(CmsStaffApp(config: config));
    await tester.pumpAndSettle();

    // 1. Mở cấu hình kết nối, kiểm tra chọn Wi-Fi lạ bị từ chối 403
    await tester.tap(find.byTooltip('Cấu hình API Base URL'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Wi-Fi mô phỏng · Điểm phát lạ (Bị từ chối 403)'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Lưu cấu hình'));
    await tester.pumpAndSettle();

    // 2. Đăng nhập thật vào Flask qua http://10.0.2.2:<port>
    await tester.enterText(find.byType(TextField).at(0), 'staff');
    await tester.enterText(find.byType(TextField).at(1), staffPassword);
    await tester.tap(find.text('Đăng nhập'));
    await tester.pumpAndSettle(const Duration(seconds: 2));

    expect(find.text('Ca hôm nay'), findsOneWidget);
    expect(find.text('Wi-Fi mô phỏng'), findsOneWidget);
    expect(find.text('SSID: Khach-Guest'), findsOneWidget);

    // 3. Thử vào ca với Wi-Fi lạ -> nhận 403, giữ nguyên trạng thái chưa vào ca
    await tester.tap(find.text('Vào ca'));
    await tester.pumpAndSettle(const Duration(seconds: 2));

    expect(find.text('Điểm phát Wi-Fi bị từ chối (403)'), findsOneWidget);
    expect(find.text('Vào ca'), findsOneWidget);
    expect(find.text('Kết ca'), findsNothing);

    // 4. Đổi sang Wi-Fi mô phỏng hợp lệ CMS-Demo
    await tester.tap(find.byTooltip('Cấu hình máy chủ & Wi-Fi'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Wi-Fi mô phỏng · CMS-Demo (Hợp lệ)'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Lưu cấu hình'));
    await tester.pumpAndSettle(const Duration(seconds: 1));

    expect(find.text('SSID: CMS-Demo'), findsOneWidget);

    // 5. Bấm Vào ca -> thành công 200 từ server, đổi nút sang Kết ca
    await tester.tap(find.text('Vào ca'));
    await tester.pumpAndSettle(const Duration(seconds: 2));

    expect(find.text('Đã xác nhận Vào ca'), findsOneWidget);
    expect(find.text('Kết ca'), findsOneWidget);
  });
}
