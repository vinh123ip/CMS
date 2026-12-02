import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

import '../models/openapi_models.dart';

class CmsApiException implements Exception {
  CmsApiException({
    required this.statusCode,
    required this.code,
    required this.message,
    this.requestId,
    this.isNetworkError = false,
  });

  final int statusCode;
  final String code;
  final String message;
  final String? requestId;
  final bool isNetworkError;

  bool get isAuthExpired => statusCode == 401;
}

class CmsApiClient {
  CmsApiClient({
    required this.baseUrlProvider,
    http.Client? httpClient,
    this.timeout = const Duration(seconds: 15),
  }) : _httpClient = httpClient ?? http.Client();

  final String Function() baseUrlProvider;
  final http.Client _httpClient;
  final Duration timeout;

  Uri _uri(String path) => Uri.parse('${baseUrlProvider()}/api/v1$path');

  Future<Map<String, dynamic>> _send(
    String method,
    String path, {
    String? token,
    Map<String, dynamic>? body,
  }) async {
    final headers = <String, String>{};
    if (token != null && token.isNotEmpty) {
      headers['Authorization'] = 'Bearer $token';
    }
    if (body != null) {
      headers['Content-Type'] = 'application/json';
    }

    http.Response response;
    try {
      final uri = _uri(path);
      if (method == 'POST') {
        response = await _httpClient
            .post(
              uri,
              headers: headers,
              body: body != null ? jsonEncode(body) : null,
            )
            .timeout(timeout);
      } else {
        response = await _httpClient
            .get(uri, headers: headers)
            .timeout(timeout);
      }
    } on TimeoutException {
      throw CmsApiException(
        statusCode: 0,
        code: 'request_timeout',
        message: 'Hết thời gian chờ máy chủ. Vui lòng giữ nguyên thao tác và thử lại.',
        isNetworkError: true,
      );
    } on SocketException catch (e) {
      throw CmsApiException(
        statusCode: 0,
        code: 'network_error',
        message: 'Không kết nối được tới máy chủ CMS (${e.message}).',
        isNetworkError: true,
      );
    } on http.ClientException catch (e) {
      throw CmsApiException(
        statusCode: 0,
        code: 'network_error',
        message: 'Lỗi kết nối mạng tới máy chủ CMS (${e.message}).',
        isNetworkError: true,
      );
    }

    final headerReqId = response.headers['x-request-id'];
    Map<String, dynamic>? parsed;
    if (response.bodyBytes.isNotEmpty) {
      try {
        final decoded = jsonDecode(
          utf8.decode(response.bodyBytes, allowMalformed: true),
        );
        if (decoded is Map<String, dynamic>) {
          parsed = decoded;
        }
      } catch (_) {
        parsed = null;
      }
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      final errObj = parsed?['error'] as Map<String, dynamic>?;
      final code = errObj?['code'] as String? ?? 'http_${response.statusCode}';
      final message = errObj?['message'] as String? ??
          (response.statusCode == 401
              ? 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.'
              : response.statusCode == 403
                  ? 'Thao tác bị từ chối (403).'
                  : 'Máy chủ trả về lỗi HTTP ${response.statusCode}.');
      throw CmsApiException(
        statusCode: response.statusCode,
        code: code,
        message: message,
        requestId: (parsed?['request_id'] as String?) ?? headerReqId,
      );
    }

    return parsed ?? <String, dynamic>{};
  }

  Future<SessionModel> login({
    required String username,
    required String password,
  }) async {
    final data = await _send(
      'POST',
      '/auth/login',
      body: {'username': username, 'password': password},
    );
    return SessionModel.fromJson(data, username);
  }

  Future<List<ShiftModel>> getTodayShifts(String token) async {
    final data = await _send('GET', '/shifts/today', token: token);
    final items = data['items'] as List<dynamic>? ?? const [];
    return items
        .map((e) => ShiftModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<AttendanceEventModel> punchAttendance({
    required String token,
    required String actionPath, // 'check-in' | 'check-out'
    required String requestId,
    required int shiftId,
    required String ssid,
    required String bssid,
  }) async {
    final data = await _send(
      'POST',
      '/attendance/$actionPath',
      token: token,
      body: {
        'request_id': requestId,
        'shift_id': shiftId,
        'ssid': ssid,
        'bssid': bssid,
      },
    );
    return AttendanceEventModel.fromJson(data);
  }
}
