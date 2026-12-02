import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'core/config/app_config.dart';
import 'core/models/openapi_models.dart';
import 'core/network/cms_api_client.dart';
import 'core/theme/cms_theme.dart';
import 'features/auth/login_screen.dart';
import 'features/shifts/shift_controller.dart';
import 'features/shifts/today_shift_screen.dart';
import 'features/wifi/wifi_adapter.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final prefs = await SharedPreferences.getInstance();
  final config = AppConfig(prefs: prefs);
  runApp(CmsStaffApp(config: config));
}

class CmsStaffApp extends StatefulWidget {
  const CmsStaffApp({
    super.key,
    required this.config,
    this.apiClientOverride,
    this.wifiAdapterOverride,
  });

  final AppConfig config;
  final CmsApiClient? apiClientOverride;
  final WifiAdapter? wifiAdapterOverride;

  @override
  State<CmsStaffApp> createState() => _CmsStaffAppState();
}

class _CmsStaffAppState extends State<CmsStaffApp> {
  late final CmsApiClient _apiClient;
  late final WifiAdapter _wifiAdapter;
  SessionModel? _session;
  ShiftController? _shiftController;
  String? _sessionNotice;

  @override
  void initState() {
    super.initState();
    _apiClient =
        widget.apiClientOverride ??
        CmsApiClient(baseUrlProvider: () => widget.config.apiBaseUrl);
    _wifiAdapter =
        widget.wifiAdapterOverride ??
        MethodChannelWifiAdapter(config: widget.config);
    widget.config.addListener(_onConfigChanged);
  }

  @override
  void dispose() {
    widget.config.removeListener(_onConfigChanged);
    _shiftController?.dispose();
    super.dispose();
  }

  void _onConfigChanged() {
    if (mounted) setState(() {});
  }

  void _handleLoginSuccess(SessionModel session) {
    _shiftController?.dispose();
    final controller = ShiftController(
      session: session,
      apiClient: _apiClient,
      wifiAdapter: _wifiAdapter,
      onSessionExpired: () => _handleLogout(
        notice: 'Phiên đăng nhập đã hết hạn (401). Vui lòng đăng nhập lại.',
      ),
    );
    setState(() {
      _session = session;
      _shiftController = controller;
      _sessionNotice = null;
    });
  }

  void _handleLogout({String? notice}) {
    _shiftController?.dispose();
    setState(() {
      _session = null;
      _shiftController = null;
      _sessionNotice = notice;
    });
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'CMS Ca làm',
      debugShowCheckedModeBanner: false,
      theme: CmsTheme.light(),
      home: _session == null || _shiftController == null
          ? LoginScreen(
              config: widget.config,
              apiClient: _apiClient,
              sessionNotice: _sessionNotice,
              onLoginSuccess: _handleLoginSuccess,
            )
          : TodayShiftScreen(
              controller: _shiftController!,
              config: widget.config,
              onLogout: () => _handleLogout(),
            ),
    );
  }
}
