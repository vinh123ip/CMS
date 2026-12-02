import 'package:flutter/foundation.dart';
import 'package:uuid/uuid.dart';

import '../../core/models/openapi_models.dart';
import '../../core/network/cms_api_client.dart';
import '../wifi/wifi_adapter.dart';

enum ShiftLifecycle {
  none,
  beforeStart,
  activeReadyCheckIn,
  activeReadyCheckOut,
  completed,
  missedWindow,
}

class ShiftController extends ChangeNotifier {
  ShiftController({
    required this.session,
    required this.apiClient,
    required this.wifiAdapter,
    required this.onSessionExpired,
    DateTime Function()? clock,
    Uuid? uuid,
  })  : _clock = clock ?? DateTime.now,
        _uuid = uuid ?? const Uuid();

  final SessionModel session;
  final CmsApiClient apiClient;
  final WifiAdapter wifiAdapter;
  final VoidCallback onSessionExpired;
  final DateTime Function() _clock;
  final Uuid _uuid;

  bool loadingShifts = false;
  bool loadingWifi = false;
  bool submittingPunch = false;

  String? shiftsError;
  List<ShiftModel> shifts = const [];
  int? selectedShiftId;

  WifiReading? wifiReading;

  String? _pendingRequestId;
  String? _pendingActionKey;
  bool canRetrySameUuid = false;

  AttendanceEventModel? lastPunchResult;
  String? punchErrorTitle;
  String? punchErrorDetail;
  String? punchRequestId;

  String? get currentPendingRequestId => _pendingRequestId;

  ShiftModel? get selectedShift {
    if (shifts.isEmpty) return null;
    for (final s in shifts) {
      if (s.shiftId == selectedShiftId) return s;
    }
    return shifts.first;
  }

  ShiftLifecycle evaluateLifecycle(ShiftModel? shift) {
    if (shift == null) return ShiftLifecycle.none;
    if (shift.checkIn != null && shift.checkOut != null) {
      return ShiftLifecycle.completed;
    }
    final nowUtc = _clock().toUtc();
    if (nowUtc.isBefore(shift.startsAtUtc)) {
      return ShiftLifecycle.beforeStart;
    }
    if (!nowUtc.isBefore(shift.endsAtUtc)) {
      return ShiftLifecycle.missedWindow;
    }
    if (shift.checkIn == null) {
      return ShiftLifecycle.activeReadyCheckIn;
    }
    return ShiftLifecycle.activeReadyCheckOut;
  }

  void selectShift(int shiftId) {
    if (selectedShiftId == shiftId) return;
    selectedShiftId = shiftId;
    _clearPendingPunchState();
    notifyListeners();
  }

  void _clearPendingPunchState() {
    _pendingRequestId = null;
    _pendingActionKey = null;
    canRetrySameUuid = false;
  }

  Future<void> initialize() async {
    await Future.wait([
      refreshShifts(),
      refreshWifi(),
    ]);
  }

  Future<void> refreshShifts() async {
    loadingShifts = true;
    shiftsError = null;
    notifyListeners();

    try {
      final fetched = await apiClient.getTodayShifts(session.accessToken);
      shifts = fetched;
      if (fetched.isNotEmpty) {
        final keepExisting =
            selectedShiftId != null &&
            fetched.any((s) => s.shiftId == selectedShiftId);
        if (!keepExisting) {
          final nowUtc = _clock().toUtc();
          final active = fetched.where(
            (s) =>
                !nowUtc.isBefore(s.startsAtUtc) &&
                nowUtc.isBefore(s.endsAtUtc),
          );
          selectedShiftId = active.isNotEmpty
              ? active.first.shiftId
              : fetched.first.shiftId;
        }
      } else {
        selectedShiftId = null;
      }
    } on CmsApiException catch (e) {
      if (e.isAuthExpired) {
        onSessionExpired();
        return;
      }
      shiftsError = e.requestId != null
          ? '${e.message} (Mã: ${e.requestId})'
          : e.message;
    } catch (_) {
      shiftsError = 'Không tải được danh sách ca hôm nay.';
    } finally {
      loadingShifts = false;
      notifyListeners();
    }
  }

  Future<void> refreshWifi() async {
    loadingWifi = true;
    notifyListeners();
    try {
      wifiReading = await wifiAdapter.readWifi();
    } finally {
      loadingWifi = false;
      notifyListeners();
    }
  }

  Future<void> requestWifiPermission() async {
    await wifiAdapter.requestPermission();
    await refreshWifi();
  }

  Future<void> submitPunch({required bool isCheckOut}) async {
    final shift = selectedShift;
    if (shift == null || submittingPunch) return;

    await refreshWifi();
    final reading = wifiReading;
    if (reading == null || !reading.isReadyForPunch) {
      punchErrorTitle = 'Chưa đọc được điểm phát Wi-Fi hợp lệ';
      punchErrorDetail =
          reading?.message ??
          'Hãy kết nối Wi-Fi của quán và cấp quyền vị trí rồi thử lại.';
      punchRequestId = null;
      notifyListeners();
      return;
    }

    final actionPath = isCheckOut ? 'check-out' : 'check-in';
    final actionKey = '${shift.shiftId}:$actionPath';
    if (_pendingActionKey != actionKey || _pendingRequestId == null) {
      _pendingActionKey = actionKey;
      _pendingRequestId = _uuid.v4().toLowerCase();
      canRetrySameUuid = false;
    }

    submittingPunch = true;
    punchErrorTitle = null;
    punchErrorDetail = null;
    punchRequestId = null;
    notifyListeners();

    try {
      final result = await apiClient.punchAttendance(
        token: session.accessToken,
        actionPath: actionPath,
        requestId: _pendingRequestId!,
        shiftId: shift.shiftId,
        ssid: reading.ssid!,
        bssid: reading.bssid!,
      );
      lastPunchResult = result;
      _clearPendingPunchState();
      await refreshShifts();
    } on CmsApiException catch (e) {
      if (e.isAuthExpired) {
        onSessionExpired();
        return;
      }
      punchRequestId = e.requestId;
      if (e.isNetworkError) {
        // Mất mạng / timeout: GIỮ NGUYÊN _pendingRequestId để retry an toàn
        canRetrySameUuid = true;
        punchErrorTitle = 'Mất phản hồi từ máy chủ';
        punchErrorDetail =
            '${e.message} Đã giữ nguyên mã yêu cầu ${_pendingRequestId!.substring(0, 8)} để thử gửi lại.';
      } else {
        // Máy chủ từ chối (403/409/422): giữ nguyên trạng thái ca thực tế trên server
        _clearPendingPunchState();
        punchErrorTitle = _titleForErrorCode(e.code, e.statusCode);
        punchErrorDetail = _guidanceForError(e);
      }
    } catch (_) {
      canRetrySameUuid = true;
      punchErrorTitle = 'Lỗi gửi yêu cầu chấm công';
      punchErrorDetail = 'Đã giữ nguyên mã yêu cầu để thử lại.';
    } finally {
      submittingPunch = false;
      notifyListeners();
    }
  }

  String _titleForErrorCode(String code, int statusCode) {
    switch (code) {
      case 'wifi_denied':
        return 'Điểm phát Wi-Fi bị từ chối (403)';
      case 'already_recorded':
        return 'Ca đã có bản ghi chấm công (409)';
      case 'invalid_sequence':
        return 'Chưa hợp lệ thứ tự vào/kết ca (409)';
      case 'outside_shift':
        return 'Ngoài khung giờ ca cho phép (422)';
      default:
        return 'Chấm công không thành công (HTTP $statusCode)';
    }
  }

  String _guidanceForError(CmsApiException e) {
    switch (e.code) {
      case 'wifi_denied':
        return '${e.message} Hãy chuyển sang Wi-Fi của quán (ví dụ CMS-Demo) hoặc nhờ quản lý ghi nhận theo phiếu giấy.';
      case 'already_recorded':
        return '${e.message} Bấm làm mới ca để xem lại giờ đã ghi.';
      case 'invalid_sequence':
        return '${e.message} Cần có bản ghi vào ca trước khi kết ca.';
      case 'outside_shift':
        return '${e.message} Nếu làm bù hoặc quên chấm đúng giờ, liên hệ quản lý nhập bù.';
      default:
        return e.message;
    }
  }
}
