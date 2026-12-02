import 'package:flutter/material.dart';

import '../../core/config/app_config.dart';
import '../../core/models/openapi_models.dart';
import '../../core/network/cms_api_client.dart';
import '../../core/theme/cms_theme.dart';
import 'connection_settings_sheet.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({
    super.key,
    required this.config,
    required this.apiClient,
    required this.onLoginSuccess,
    this.sessionNotice,
  });

  final AppConfig config;
  final CmsApiClient apiClient;
  final ValueChanged<SessionModel> onLoginSuccess;
  final String? sessionNotice;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _usernameController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _submitting = false;
  String? _errorMessage;
  String? _requestId;

  @override
  void dispose() {
    _usernameController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final username = _usernameController.text.trim();
    final password = _passwordController.text;
    if (username.isEmpty || password.isEmpty) {
      setState(() {
        _errorMessage = 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.';
        _requestId = null;
      });
      return;
    }

    setState(() {
      _submitting = true;
      _errorMessage = null;
      _requestId = null;
    });

    try {
      final session = await widget.apiClient.login(
        username: username,
        password: password,
      );
      if (!mounted) return;
      widget.onLoginSuccess(session);
    } on CmsApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _requestId = e.requestId;
        if (e.statusCode == 401) {
          _errorMessage = 'Sai tên đăng nhập hoặc mật khẩu.';
        } else if (e.statusCode == 403) {
          _errorMessage = 'Tài khoản không có quyền truy cập ứng dụng này.';
        } else {
          _errorMessage = e.message;
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _errorMessage = 'Không thể đăng nhập lúc này.';
      });
    } finally {
      if (mounted) {
        setState(() => _submitting = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: CmsColors.houseGreen,
                borderRadius: BorderRadius.circular(18),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 6,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: const Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              Icons.coffee_rounded,
                              color: CmsColors.gold,
                              size: 16,
                            ),
                            SizedBox(width: 6),
                            Text(
                              'CMS Nhân viên',
                              style: TextStyle(
                                color: Colors.white,
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ],
                        ),
                      ),
                      IconButton(
                        onPressed: () => showConnectionSettingsSheet(
                          context,
                          widget.config,
                        ),
                        tooltip: 'Cấu hình API Base URL',
                        icon: const Icon(
                          Icons.settings_rounded,
                          color: Colors.white,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  const Text(
                    'Chấm công ca làm qua Wi-Fi',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 22,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Máy chủ: ${widget.config.apiBaseUrl}',
                    style: TextStyle(
                      color: Colors.white.withValues(alpha: 0.78),
                      fontSize: 12,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 20),
            if (widget.sessionNotice != null) ...[
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: CmsColors.warnBg,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: CmsColors.warnBorder),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.info_outline_rounded, color: CmsColors.warnFg),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        widget.sessionNotice!,
                        style: const TextStyle(
                          color: CmsColors.warnFg,
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
            ],
            Card(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'Đăng nhập nhân viên',
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Dùng tài khoản staff để xem ca hôm nay và vào/kết ca.',
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: CmsColors.inkSecondary,
                      ),
                    ),
                    const SizedBox(height: 18),
                    TextField(
                      controller: _usernameController,
                      textInputAction: TextInputAction.next,
                      decoration: const InputDecoration(
                        labelText: 'Tên đăng nhập',
                        hintText: 'staff',
                        prefixIcon: Icon(Icons.person_outline_rounded),
                      ),
                    ),
                    const SizedBox(height: 14),
                    TextField(
                      controller: _passwordController,
                      obscureText: true,
                      textInputAction: TextInputAction.done,
                      onSubmitted: (_) => _submit(),
                      decoration: const InputDecoration(
                        labelText: 'Mật khẩu',
                        prefixIcon: Icon(Icons.lock_outline_rounded),
                      ),
                    ),
                    if (_errorMessage != null) ...[
                      const SizedBox(height: 14),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: CmsColors.errorBg,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: CmsColors.errorBorder),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              _errorMessage!,
                              style: const TextStyle(
                                color: CmsColors.errorFg,
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            if (_requestId != null) ...[
                              const SizedBox(height: 4),
                              Text(
                                'Mã tra cứu: $_requestId',
                                style: const TextStyle(
                                  color: CmsColors.errorFg,
                                  fontSize: 11,
                                  fontFeatures: CmsTheme.tabularFigures,
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: 18),
                    FilledButton(
                      onPressed: _submitting ? null : _submit,
                      child: _submitting
                          ? const SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(
                                strokeWidth: 2.4,
                                color: Colors.white,
                              ),
                            )
                          : const Text('Đăng nhập'),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
