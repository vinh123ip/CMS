class SessionModel {
  const SessionModel({
    required this.accessToken,
    required this.tokenType,
    required this.expiresIn,
    required this.branchId,
    required this.role,
    required this.username,
  });

  final String accessToken;
  final String tokenType;
  final int expiresIn;
  final int branchId;
  final String role;
  final String username;

  factory SessionModel.fromJson(Map<String, dynamic> json, String username) {
    return SessionModel(
      accessToken: json['access_token'] as String,
      tokenType: json['token_type'] as String,
      expiresIn: (json['expires_in'] as num).toInt(),
      branchId: (json['branch_id'] as num).toInt(),
      role: json['role'] as String,
      username: username,
    );
  }
}

class AttendanceEventModel {
  const AttendanceEventModel({
    required this.shiftId,
    required this.action,
    required this.actualTime,
    required this.recordedAt,
    required this.recordedBy,
    required this.source,
    this.reason,
  });

  final int shiftId;
  final String action; // 'check_in' | 'check_out'
  final String actualTime;
  final String recordedAt;
  final int recordedBy;
  final String source; // 'wifi' | 'manual'
  final String? reason;

  factory AttendanceEventModel.fromJson(Map<String, dynamic> json) {
    return AttendanceEventModel(
      shiftId: (json['shift_id'] as num).toInt(),
      action: json['action'] as String,
      actualTime: json['actual_time'] as String,
      recordedAt: json['recorded_at'] as String,
      recordedBy: (json['recorded_by'] as num).toInt(),
      source: json['source'] as String,
      reason: json['reason'] as String?,
    );
  }
}

class ShiftModel {
  const ShiftModel({
    required this.shiftId,
    required this.userId,
    required this.startsAt,
    required this.endsAt,
    required this.checkIn,
    required this.checkOut,
    required this.source,
    required this.events,
  });

  final int shiftId;
  final int userId;
  final String startsAt;
  final String endsAt;
  final String? checkIn;
  final String? checkOut;
  final String? source;
  final List<AttendanceEventModel> events;

  factory ShiftModel.fromJson(Map<String, dynamic> json) {
    final rawEvents = json['events'] as List<dynamic>? ?? const [];
    return ShiftModel(
      shiftId: (json['shift_id'] as num).toInt(),
      userId: (json['user_id'] as num).toInt(),
      startsAt: json['starts_at'] as String,
      endsAt: json['ends_at'] as String,
      checkIn: json['check_in'] as String?,
      checkOut: json['check_out'] as String?,
      source: json['source'] as String?,
      events: rawEvents
          .map((e) => AttendanceEventModel.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }

  DateTime get startsAtUtc => DateTime.parse(startsAt).toUtc();
  DateTime get endsAtUtc => DateTime.parse(endsAt).toUtc();

  AttendanceEventModel? get latestEvent =>
      events.isEmpty ? null : events.last;
}
