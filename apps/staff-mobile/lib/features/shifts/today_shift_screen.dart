import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/config/app_config.dart';
import '../../core/models/openapi_models.dart';
import '../../core/theme/cms_theme.dart';
import '../../core/utils/vn_time.dart';
import '../auth/connection_settings_sheet.dart';
import '../wifi/wifi_adapter.dart';
import 'shift_controller.dart';

class TodayShiftScreen extends StatefulWidget {
  const TodayShiftScreen({
    super.key,
    required this.controller,
    required this.config,
    required this.onLogout,
  });

  final ShiftController controller;
  final AppConfig config;
  final VoidCallback onLogout;

  @override
  State<TodayShiftScreen> createState() => _TodayShiftScreenState();
}

class _TodayShiftScreenState extends State<TodayShiftScreen> {
  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_onChanged);
    widget.config.addListener(_onConfigChanged);
    widget.controller.initialize();
  }

  @override
  void didUpdateWidget(covariant TodayShiftScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      oldWidget.controller.removeListener(_onChanged);
      widget.controller.addListener(_onChanged);
    }
    if (oldWidget.config != widget.config) {
      oldWidget.config.removeListener(_onConfigChanged);
      widget.config.addListener(_onConfigChanged);
    }
  }

  @override
  void dispose() {
    widget.controller.removeListener(_onChanged);
    widget.config.removeListener(_onConfigChanged);
    super.dispose();
  }

  void _onChanged() {
    if (mounted) setState(() {});
  }

  void _onConfigChanged() {
    widget.controller.refreshWifi();
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final shift = c.selectedShift;
    final lifecycle = c.evaluateLifecycle(shift);
    final isManagerRole = c.session.role != 'staff';

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Ca hôm nay',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
            ),
            Text(
              '${c.session.username} · Chi nhánh #${c.session.branchId}',
              style: TextStyle(
                fontSize: 12,
                color: Colors.white.withValues(alpha: 0.78),
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Cấu hình máy chủ & Wi-Fi',
            onPressed: () => showConnectionSettingsSheet(context, widget.config),
            icon: const Icon(Icons.tune_rounded),
          ),
          IconButton(
            tooltip: 'Đăng xuất',
            onPressed: widget.onLogout,
            icon: const Icon(Icons.logout_rounded),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          await c.refreshShifts();
          await c.refreshWifi();
        },
        child: SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (isManagerRole) ...[
                _StatusNoticeCard(
                  color: CmsColors.warnBg,
                  borderColor: CmsColors.warnBorder,
                  textColor: CmsColors.warnFg,
                  icon: Icons.admin_panel_settings_outlined,
                  title: 'Tài khoản quản lý không chấm công trên app nhân viên',
                  body:
                      'Bạn đang đăng nhập bằng tài khoản "${c.session.username}" (manager). Hãy dùng tài khoản staff để xem ca và chấm công, hoặc mở Web Quản lý.',
                ),
                const SizedBox(height: 12),
              ],

              // 1. Thẻ Ca hôm nay (Hero card)
              _ShiftHeroCard(
                controller: c,
                shift: shift,
                lifecycle: lifecycle,
              ),
              const SizedBox(height: 12),

              // 2. Thẻ trạng thái Wi-Fi
              _WifiStatusCard(
                reading: c.wifiReading,
                loading: c.loadingWifi,
                onRefresh: c.refreshWifi,
                onRequestPermission: c.requestWifiPermission,
                onOpenSettings: () =>
                    showConnectionSettingsSheet(context, widget.config),
              ),
              const SizedBox(height: 12),

              // 3. Vùng nút thao tác chính cố định ngay dưới thẻ Wi-Fi (không bị trôi khỏi màn hình)
              if (!isManagerRole) ...[
                _buildPrimaryActionArea(c, shift, lifecycle),
                const SizedBox(height: 12),
              ],

              // 4. Kết quả chấm công vừa xác nhận từ server
              if (c.lastPunchResult != null) ...[
                _LastPunchBanner(event: c.lastPunchResult!),
                const SizedBox(height: 12),
              ],

              // 5. Thông báo lỗi từ chối hoặc mất mạng (giữ nguyên trạng thái thực tế)
              if (c.punchErrorTitle != null) ...[
                _ErrorFeedbackCard(
                  title: c.punchErrorTitle!,
                  detail: c.punchErrorDetail ?? '',
                  requestId: c.punchRequestId,
                  pendingUuid: c.canRetrySameUuid ? c.currentPendingRequestId : null,
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildPrimaryActionArea(
    ShiftController c,
    ShiftModel? shift,
    ShiftLifecycle lifecycle,
  ) {
    if (shift == null ||
        lifecycle == ShiftLifecycle.beforeStart ||
        lifecycle == ShiftLifecycle.completed ||
        lifecycle == ShiftLifecycle.missedWindow) {
      return OutlinedButton.icon(
        onPressed: c.loadingShifts ? null : c.refreshShifts,
        icon: const Icon(Icons.refresh_rounded),
        label: const Text('Tải lại ca hôm nay'),
      );
    }

    final isCheckOut = lifecycle == ShiftLifecycle.activeReadyCheckOut;
    final label = c.canRetrySameUuid
        ? (isCheckOut
              ? 'Thử gửi lại Kết ca (giữ mã yêu cầu)'
              : 'Thử gửi lại Vào ca (giữ mã yêu cầu)')
        : (isCheckOut ? 'Kết ca' : 'Vào ca');

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        FilledButton.icon(
          onPressed: c.submittingPunch
              ? null
              : () => c.submitPunch(isCheckOut: isCheckOut),
          icon: c.submittingPunch
              ? const SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(
                    strokeWidth: 2.4,
                    color: Colors.white,
                  ),
                )
              : Icon(
                  isCheckOut
                      ? Icons.logout_rounded
                      : Icons.login_rounded,
                ),
          label: Text(c.submittingPunch ? 'Đang gửi chấm công...' : label),
        ),
        const SizedBox(height: 8),
        Text(
          'Giờ chấm công do máy chủ xác nhận theo Wi-Fi của quán. Chấm công và quyền bán hàng tại quầy POS hoạt động độc lập.',
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.bodySmall?.copyWith(
            color: CmsColors.inkMuted,
          ),
        ),
      ],
    );
  }
}

class _ShiftHeroCard extends StatelessWidget {
  const _ShiftHeroCard({
    required this.controller,
    required this.shift,
    required this.lifecycle,
  });

  final ShiftController controller;
  final ShiftModel? shift;
  final ShiftLifecycle lifecycle;

  @override
  Widget build(BuildContext context) {
    final badge = _badgeForLifecycle(lifecycle);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Ca được phân hôm nay',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: badge.bg,
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: badge.border),
                  ),
                  child: Text(
                    badge.label,
                    style: TextStyle(
                      color: badge.fg,
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),

            const SizedBox(height: 10),
            const _ShopClockPill(),
            const SizedBox(height: 10),
            _ShiftProgressStrip(lifecycle: lifecycle),

            if (controller.loadingShifts) ...[
              const SizedBox(height: 16),
              const LinearProgressIndicator(color: CmsColors.ctaGreen),
            ],

            if (controller.shiftsError != null) ...[
              const SizedBox(height: 12),
              Text(
                controller.shiftsError!,
                style: const TextStyle(
                  color: CmsColors.errorFg,
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],

            if (controller.shifts.length > 1) ...[
              const SizedBox(height: 12),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: controller.shifts.map((item) {
                    final selected = item.shiftId == shift?.shiftId;
                    return Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        selected: selected,
                        label: Text(
                          'Ca #${item.shiftId} (${VnTime.formatTime(item.startsAt)}–${VnTime.formatTime(item.endsAt)})',
                          style: const TextStyle(
                            fontFeatures: CmsTheme.tabularFigures,
                          ),
                        ),
                        onSelected: (_) => controller.selectShift(item.shiftId),
                      ),
                    );
                  }).toList(),
                ),
              ),
            ],

            const SizedBox(height: 14),
            if (shift == null)
              const Text(
                'Hôm nay bạn không có ca nào được phân công trên hệ thống. Nếu có thay đổi lịch làm, hãy liên hệ quản lý.',
                style: TextStyle(color: CmsColors.inkSecondary, fontSize: 14),
              )
            else ...[
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: CmsColors.bgSubtle,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: CmsColors.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          'Ca #${shift!.shiftId} · ${VnTime.formatDate(shift!.startsAt)}',
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 15,
                            fontFeatures: CmsTheme.tabularFigures,
                          ),
                        ),
                        Text(
                          '${VnTime.formatTime(shift!.startsAt)} – ${VnTime.formatTime(shift!.endsAt)}',
                          style: const TextStyle(
                            color: CmsColors.brandGreen,
                            fontWeight: FontWeight.w700,
                            fontSize: 16,
                            fontFeatures: CmsTheme.tabularFigures,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: _TimeSlotBox(
                            label: 'Giờ vào ca',
                            value: VnTime.formatDateTime(shift!.checkIn),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: _TimeSlotBox(
                            label: 'Giờ kết ca',
                            value: VnTime.formatDateTime(shift!.checkOut),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              if (lifecycle == ShiftLifecycle.beforeStart) ...[
                const SizedBox(height: 10),
                const Text(
                  'Chưa đến giờ bắt đầu ca. Bạn có thể vào ca khi khung giờ ca mở.',
                  style: TextStyle(color: CmsColors.inkSecondary, fontSize: 13),
                ),
              ] else if (lifecycle == ShiftLifecycle.missedWindow) ...[
                const SizedBox(height: 10),
                const Text(
                  'Đã qua khung giờ ca. Nếu thiếu giờ vào hoặc kết ca, báo quản lý nhập bù theo phiếu giấy.',
                  style: TextStyle(color: CmsColors.warnFg, fontSize: 13, fontWeight: FontWeight.w600),
                ),
              ],
              if (shift!.latestEvent != null) ...[
                const SizedBox(height: 10),
                Text(
                  'Bản ghi gần nhất: ${shift!.latestEvent!.action == 'check_in' ? 'Vào ca' : 'Kết ca'} · Nguồn ${shift!.latestEvent!.source == 'wifi' ? 'Wi-Fi' : 'Quản lý xác nhận'} lúc ${VnTime.formatDateTime(shift!.latestEvent!.actualTime)}',
                  style: const TextStyle(
                    color: CmsColors.inkSecondary,
                    fontSize: 12,
                    fontFeatures: CmsTheme.tabularFigures,
                  ),
                ),
              ],
            ],
          ],
        ),
      ),
    );
  }

  _BadgeMeta _badgeForLifecycle(ShiftLifecycle state) {
    switch (state) {
      case ShiftLifecycle.none:
        return const _BadgeMeta(
          label: 'Không có ca',
          fg: CmsColors.inkSecondary,
          bg: CmsColors.bgCeramic,
          border: CmsColors.borderStrong,
        );
      case ShiftLifecycle.beforeStart:
        return const _BadgeMeta(
          label: 'Chưa đến giờ',
          fg: CmsColors.warnFg,
          bg: CmsColors.warnBg,
          border: CmsColors.warnBorder,
        );
      case ShiftLifecycle.activeReadyCheckIn:
        return const _BadgeMeta(
          label: 'Sẵn sàng vào ca',
          fg: CmsColors.warnFg,
          bg: CmsColors.warnBg,
          border: CmsColors.warnBorder,
        );
      case ShiftLifecycle.activeReadyCheckOut:
        return const _BadgeMeta(
          label: 'Đang trong ca',
          fg: CmsColors.successFg,
          bg: CmsColors.successBg,
          border: CmsColors.successBorder,
        );
      case ShiftLifecycle.completed:
        return const _BadgeMeta(
          label: 'Đã kết ca',
          fg: CmsColors.successFg,
          bg: CmsColors.successBg,
          border: CmsColors.successBorder,
        );
      case ShiftLifecycle.missedWindow:
        return const _BadgeMeta(
          label: 'Đã hết khung ca',
          fg: CmsColors.errorFg,
          bg: CmsColors.errorBg,
          border: CmsColors.errorBorder,
        );
    }
  }
}

class _WifiStatusCard extends StatelessWidget {
  const _WifiStatusCard({
    required this.reading,
    required this.loading,
    required this.onRefresh,
    required this.onRequestPermission,
    required this.onOpenSettings,
  });

  final WifiReading? reading;
  final bool loading;
  final VoidCallback onRefresh;
  final VoidCallback onRequestPermission;
  final VoidCallback onOpenSettings;

  @override
  Widget build(BuildContext context) {
    final r = reading;
    final isSimulated = r?.isSimulated ?? false;
    final ready = r?.isReadyForPunch ?? false;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  ready ? Icons.wifi_rounded : Icons.wifi_off_rounded,
                  color: ready ? CmsColors.brandGreen : CmsColors.warnFg,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Trạng thái Wi-Fi thiết bị',
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                if (isSimulated)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: CmsColors.warnBg,
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: CmsColors.warnBorder),
                    ),
                    child: const Text(
                      'Wi-Fi mô phỏng',
                      style: TextStyle(
                        color: CmsColors.warnFg,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 10),
            if (loading)
              const Text(
                'Đang đọc thông tin Wi-Fi...',
                style: TextStyle(color: CmsColors.inkSecondary, fontSize: 13),
              )
            else if (r == null)
              const Text(
                'Chưa có thông tin Wi-Fi.',
                style: TextStyle(color: CmsColors.inkSecondary, fontSize: 13),
              )
            else if (ready) ...[
              Text(
                'SSID: ${r.ssid}',
                style: const TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                'BSSID: ${r.bssid}',
                style: const TextStyle(
                  fontSize: 12,
                  color: CmsColors.inkSecondary,
                  fontFeatures: CmsTheme.tabularFigures,
                ),
              ),
              if (r.message != null) ...[
                const SizedBox(height: 6),
                Text(
                  r.message!,
                  style: const TextStyle(
                    fontSize: 12,
                    color: CmsColors.warnFg,
                  ),
                ),
              ],
            ] else ...[
              Text(
                r.message ?? 'Không đọc được Wi-Fi hợp lệ.',
                style: const TextStyle(
                  color: CmsColors.errorFg,
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                ),
              ),
              if (r.status == WifiReadingStatus.placeholderBssid) ...[
                const SizedBox(height: 4),
                Text(
                  'BSSID nhận được: ${r.bssid ?? "không rõ"}',
                  style: const TextStyle(
                    fontSize: 12,
                    color: CmsColors.inkSecondary,
                  ),
                ),
              ],
            ],
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                if (r?.status == WifiReadingStatus.permissionDenied)
                  OutlinedButton.icon(
                    onPressed: onRequestPermission,
                    icon: const Icon(Icons.location_on_outlined, size: 18),
                    label: const Text('Cấp quyền vị trí'),
                  ),
                OutlinedButton.icon(
                  onPressed: onRefresh,
                  icon: const Icon(Icons.refresh_rounded, size: 18),
                  label: const Text('Đọc lại Wi-Fi'),
                ),
                if (AppConfig.demoWifiEnabled)
                  OutlinedButton.icon(
                    onPressed: onOpenSettings,
                    icon: const Icon(Icons.tune_rounded, size: 18),
                    label: const Text('Đổi nguồn Wi-Fi'),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _LastPunchBanner extends StatelessWidget {
  const _LastPunchBanner({required this.event});

  final AttendanceEventModel event;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: CmsColors.successBg,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: CmsColors.successBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.check_circle_rounded, color: CmsColors.successFg, size: 18),
              const SizedBox(width: 8),
              Text(
                'Đã xác nhận ${event.action == 'check_in' ? 'Vào ca' : 'Kết ca'}',
                style: const TextStyle(
                  color: CmsColors.successFg,
                  fontWeight: FontWeight.w700,
                  fontSize: 14,
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            'Giờ máy chủ ghi nhận: ${VnTime.formatDateTime(event.actualTime)} · Nguồn: ${event.source == 'wifi' ? 'Wi-Fi' : 'Quản lý xác nhận'}',
            style: const TextStyle(
              color: CmsColors.successFg,
              fontSize: 12,
              fontFeatures: CmsTheme.tabularFigures,
            ),
          ),
        ],
      ),
    );
  }
}

class _ErrorFeedbackCard extends StatelessWidget {
  const _ErrorFeedbackCard({
    required this.title,
    required this.detail,
    this.requestId,
    this.pendingUuid,
  });

  final String title;
  final String detail;
  final String? requestId;
  final String? pendingUuid;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: CmsColors.errorBg,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: CmsColors.errorBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.error_outline_rounded, color: CmsColors.errorFg, size: 18),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  title,
                  style: const TextStyle(
                    color: CmsColors.errorFg,
                    fontWeight: FontWeight.w700,
                    fontSize: 14,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            detail,
            style: const TextStyle(color: CmsColors.errorFg, fontSize: 13),
          ),
          if (requestId != null) ...[
            const SizedBox(height: 6),
            Text(
              'Mã tra cứu: $requestId',
              style: const TextStyle(
                color: CmsColors.errorFg,
                fontSize: 11,
                fontFeatures: CmsTheme.tabularFigures,
              ),
            ),
          ],
          if (pendingUuid != null) ...[
            const SizedBox(height: 4),
            Text(
              'Mã yêu cầu đang giữ: $pendingUuid',
              style: const TextStyle(
                color: CmsColors.errorFg,
                fontSize: 11,
                fontFeatures: CmsTheme.tabularFigures,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _StatusNoticeCard extends StatelessWidget {
  const _StatusNoticeCard({
    required this.color,
    required this.borderColor,
    required this.textColor,
    required this.icon,
    required this.title,
    required this.body,
  });

  final Color color;
  final Color borderColor;
  final Color textColor;
  final IconData icon;
  final String title;
  final String body;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: borderColor),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, color: textColor, size: 18),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  title,
                  style: TextStyle(
                    color: textColor,
                    fontWeight: FontWeight.w700,
                    fontSize: 14,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(body, style: TextStyle(color: textColor, fontSize: 13)),
        ],
      ),
    );
  }
}

class _TimeSlotBox extends StatelessWidget {
  const _TimeSlotBox({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: CmsColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: const TextStyle(fontSize: 11, color: CmsColors.inkMuted),
          ),
          const SizedBox(height: 3),
          Text(
            value,
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              fontFeatures: CmsTheme.tabularFigures,
            ),
          ),
        ],
      ),
    );
  }
}

class _ShopClockPill extends StatefulWidget {
  const _ShopClockPill();

  @override
  State<_ShopClockPill> createState() => _ShopClockPillState();
}

class _ShopClockPillState extends State<_ShopClockPill> {
  Timer? _timer;
  DateTime _shopNow = VnTime.nowInShop();

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) {
        setState(() {
          _shopNow = VnTime.nowInShop();
        });
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  String _two(int v) => v.toString().padLeft(2, '0');

  @override
  Widget build(BuildContext context) {
    final clock =
        '${_two(_shopNow.hour)}:${_two(_shopNow.minute)}:${_two(_shopNow.second)}';
    final date =
        '${_two(_shopNow.day)}/${_two(_shopNow.month)}/${_shopNow.year}';
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: CmsColors.houseGreen,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        children: [
          const Icon(Icons.schedule_rounded, size: 16, color: CmsColors.gold),
          const SizedBox(width: 8),
          const Text(
            'Giờ quán (UTC+7)',
            style: TextStyle(
              color: Colors.white70,
              fontSize: 12,
              fontWeight: FontWeight.w500,
            ),
          ),
          const Spacer(),
          Text(
            '$clock · $date',
            style: const TextStyle(
              color: Colors.white,
              fontSize: 13,
              fontWeight: FontWeight.w700,
              fontFeatures: CmsTheme.tabularFigures,
            ),
          ),
        ],
      ),
    );
  }
}

class _ShiftProgressStrip extends StatelessWidget {
  const _ShiftProgressStrip({required this.lifecycle});

  final ShiftLifecycle lifecycle;

  @override
  Widget build(BuildContext context) {
    final step = switch (lifecycle) {
      ShiftLifecycle.activeReadyCheckOut => 2,
      ShiftLifecycle.completed => 3,
      ShiftLifecycle.activeReadyCheckIn => 1,
      ShiftLifecycle.beforeStart => 0,
      ShiftLifecycle.none || ShiftLifecycle.missedWindow => 0,
    };

    const steps = ['1. Mở ca', '2. Trong ca', '3. Hoàn tất'];
    return Row(
      children: List.generate(steps.length, (index) {
        final stepNumber = index + 1;
        final done = step > stepNumber || lifecycle == ShiftLifecycle.completed;
        final active = !done && step == stepNumber;
        final bg = done
            ? CmsColors.greenLight
            : active
                ? CmsColors.warnBg
                : CmsColors.bgCeramic;
        final border = done
            ? CmsColors.successBorder
            : active
                ? CmsColors.warnBorder
                : CmsColors.border;
        final fg = done
            ? CmsColors.brandGreen
            : active
                ? CmsColors.warnFg
                : CmsColors.inkMuted;

        return Expanded(
          child: Padding(
            padding: EdgeInsets.only(right: index < steps.length - 1 ? 6 : 0),
            child: Container(
              padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 4),
              decoration: BoxDecoration(
                color: bg,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: border),
              ),
              child: Text(
                steps[index],
                textAlign: TextAlign.center,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: fg,
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ),
        );
      }),
    );
  }
}

class _BadgeMeta {
  const _BadgeMeta({
    required this.label,
    required this.fg,
    required this.bg,
    required this.border,
  });

  final String label;
  final Color fg;
  final Color bg;
  final Color border;
}
