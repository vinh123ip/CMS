import 'package:flutter/material.dart';

import '../../core/config/app_config.dart';
import '../../core/theme/cms_theme.dart';

Future<void> showConnectionSettingsSheet(
  BuildContext context,
  AppConfig config,
) async {
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: CmsColors.bgCard,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (ctx) => _ConnectionSettingsSheet(config: config),
  );
}

class _ConnectionSettingsSheet extends StatefulWidget {
  const _ConnectionSettingsSheet({required this.config});

  final AppConfig config;

  @override
  State<_ConnectionSettingsSheet> createState() =>
      _ConnectionSettingsSheetState();
}

class _ConnectionSettingsSheetState extends State<_ConnectionSettingsSheet> {
  late final TextEditingController _urlController;
  late WifiSourceMode _selectedWifiMode;

  @override
  void initState() {
    super.initState();
    _urlController = TextEditingController(text: widget.config.apiBaseUrl);
    _selectedWifiMode = widget.config.wifiMode;
  }

  @override
  void dispose() {
    _urlController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    await widget.config.setApiBaseUrl(_urlController.text);
    if (AppConfig.demoWifiEnabled) {
      await widget.config.setWifiMode(_selectedWifiMode);
    }
    if (mounted) {
      Navigator.of(context).pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + bottomInset),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.tune_rounded, color: CmsColors.brandGreen),
                const SizedBox(width: 8),
                Text(
                  'Cấu hình máy chủ & Demo',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              'Không cần sửa mã nguồn khi đổi giữa Android Emulator và điện thoại thật cùng Wi-Fi/hotspot.',
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: CmsColors.inkSecondary,
              ),
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _urlController,
              keyboardType: TextInputType.url,
              decoration: const InputDecoration(
                labelText: 'Địa chỉ Flask API Base URL',
                hintText: 'http://10.0.2.2:5000',
              ),
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                ActionChip(
                  label: const Text('Emulator (10.0.2.2:5000)'),
                  onPressed: () {
                    _urlController.text = 'http://10.0.2.2:5000';
                  },
                ),
                ActionChip(
                  label: const Text('ADB Reverse (127.0.0.1:5000)'),
                  onPressed: () {
                    _urlController.text = 'http://127.0.0.1:5000';
                  },
                ),
                ActionChip(
                  label: const Text('LAN mẫu (192.168.1.x:5000)'),
                  onPressed: () {
                    _urlController.text = 'http://192.168.1.10:5000';
                  },
                ),
              ],
            ),
            if (AppConfig.demoWifiEnabled) ...[
              const SizedBox(height: 20),
              const Divider(color: CmsColors.border),
              const SizedBox(height: 12),
              Row(
                children: [
                  const Icon(Icons.wifi_rounded, color: CmsColors.warnFg, size: 18),
                  const SizedBox(width: 6),
                  Text(
                    'Nguồn Wi-Fi (Chế độ Demo / Debug)',
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              ...<(WifiSourceMode, String, String)>[
                (
                  WifiSourceMode.realDevice,
                  'Wi-Fi thiết bị thật (Android SDK)',
                  'Đọc SSID/BSSID trực tiếp từ điện thoại',
                ),
                (
                  WifiSourceMode.mockAllowed,
                  'Wi-Fi mô phỏng · CMS-Demo (Hợp lệ)',
                  '${AppConfig.demoSsid} / ${AppConfig.demoBssid}',
                ),
                (
                  WifiSourceMode.mockDenied,
                  'Wi-Fi mô phỏng · Điểm phát lạ (Bị từ chối 403)',
                  '${AppConfig.deniedDemoSsid} / ${AppConfig.deniedDemoBssid}',
                ),
              ].map((opt) {
                final (mode, title, subtitle) = opt;
                final selected = _selectedWifiMode == mode;
                return Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(12),
                    onTap: () => setState(() => _selectedWifiMode = mode),
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 10,
                      ),
                      decoration: BoxDecoration(
                        color: selected ? CmsColors.greenLight : CmsColors.bgSubtle,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: selected
                              ? CmsColors.brandGreen
                              : CmsColors.borderStrong,
                        ),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            selected
                                ? Icons.radio_button_checked_rounded
                                : Icons.radio_button_unchecked_rounded,
                            color: selected
                                ? CmsColors.brandGreen
                                : CmsColors.inkMuted,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  title,
                                  style: const TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                Text(
                                  subtitle,
                                  style: const TextStyle(
                                    fontSize: 11,
                                    color: CmsColors.inkSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                );
              }),
            ],
            const SizedBox(height: 16),
            FilledButton(
              onPressed: _save,
              child: const Text('Lưu cấu hình'),
            ),
          ],
        ),
      ),
    );
  }
}
