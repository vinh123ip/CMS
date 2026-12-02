/// Tiện ích chuyển đổi và định dạng giờ theo múi giờ cố định Asia/Ho_Chi_Minh (UTC+7).
/// Không phụ thuộc timezone hệ điều hành của thiết bị hay Android Emulator.
class VnTime {
  VnTime._();

  static const Duration vnOffset = Duration(hours: 7);

  static DateTime toShopTime(DateTime dt) => dt.toUtc().add(vnOffset);

  static DateTime nowInShop() => DateTime.now().toUtc().add(vnOffset);

  static String _two(int n) => n.toString().padLeft(2, '0');

  static String formatTime(String? iso) {
    if (iso == null || iso.isEmpty) return '—';
    final parsed = DateTime.tryParse(iso);
    if (parsed == null) return iso;
    final vn = toShopTime(parsed);
    return '${_two(vn.hour)}:${_two(vn.minute)}';
  }

  static String formatDate(String? iso) {
    if (iso == null || iso.isEmpty) return '—';
    final parsed = DateTime.tryParse(iso);
    if (parsed == null) return iso;
    final vn = toShopTime(parsed);
    return '${_two(vn.day)}/${_two(vn.month)}/${vn.year}';
  }

  static String formatDateTime(String? iso) {
    if (iso == null || iso.isEmpty) return '—';
    final parsed = DateTime.tryParse(iso);
    if (parsed == null) return iso;
    final vn = toShopTime(parsed);
    return '${_two(vn.hour)}:${_two(vn.minute)}:${_two(vn.second)} · ${_two(vn.day)}/${_two(vn.month)}/${vn.year}';
  }
}
