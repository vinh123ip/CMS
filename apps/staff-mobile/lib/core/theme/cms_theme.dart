import 'package:flutter/material.dart';

class CmsColors {
  CmsColors._();

  // Warm Cream & Ceramic surfaces (Starbucks-inspired + Vietnamese cafe)
  static const Color bgCanvas = Color(0xFFF5F1EA);
  static const Color bgCeramic = Color(0xFFEDE8DF);
  static const Color bgCard = Color(0xFFFFFFFF);
  static const Color bgSubtle = Color(0xFFFAF6EE);

  // Espresso Brown Ink
  static const Color inkPrimary = Color(0xFF2B1B12);
  static const Color inkSecondary = Color(0xFF5C4738);
  static const Color inkMuted = Color(0xFF7A6555);

  // Starbucks 4-tier Green & Gold
  static const Color houseGreen = Color(0xFF1E3932);
  static const Color brandGreen = Color(0xFF006241);
  static const Color ctaGreen = Color(0xFF00754A);
  static const Color greenLight = Color(0xFFD4E9E2);
  static const Color gold = Color(0xFFCBA258);

  // Borders
  static const Color border = Color(0xFFE2DAD0);
  static const Color borderStrong = Color(0xFFC9BEB0);

  // Semantic Status Colors (shared meaning with Web POS)
  static const Color successFg = Color(0xFF006241);
  static const Color successBg = Color(0xFFD4E9E2);
  static const Color successBorder = Color(0xFF00754A);

  static const Color warnFg = Color(0xFF92400E);
  static const Color warnBg = Color(0xFFFEF3C7);
  static const Color warnBorder = Color(0xFFF59E0B);

  static const Color errorFg = Color(0xFF991B1B);
  static const Color errorBg = Color(0xFFFEE2E2);
  static const Color errorBorder = Color(0xFFC82014);
}

class CmsTheme {
  CmsTheme._();

  static const List<FontFeature> tabularFigures = [
    FontFeature.tabularFigures(),
  ];

  static ThemeData light() {
    final baseScheme = ColorScheme.fromSeed(
      seedColor: CmsColors.brandGreen,
      brightness: Brightness.light,
      primary: CmsColors.ctaGreen,
      onPrimary: Colors.white,
      secondary: CmsColors.houseGreen,
      onSecondary: Colors.white,
      surface: CmsColors.bgCard,
      onSurface: CmsColors.inkPrimary,
      error: CmsColors.errorBorder,
      onError: Colors.white,
    );

    final baseTextTheme = ThemeData.light(useMaterial3: true).textTheme.apply(
      fontFamily: 'BeVietnamPro',
      bodyColor: CmsColors.inkPrimary,
      displayColor: CmsColors.inkPrimary,
    );

    return ThemeData(
      useMaterial3: true,
      fontFamily: 'BeVietnamPro',
      colorScheme: baseScheme,
      scaffoldBackgroundColor: CmsColors.bgCanvas,
      textTheme: baseTextTheme,
      appBarTheme: const AppBarTheme(
        backgroundColor: CmsColors.houseGreen,
        foregroundColor: Colors.white,
        elevation: 0,
        centerTitle: false,
      ),
      cardTheme: CardThemeData(
        color: CmsColors.bgCard,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: const BorderSide(color: CmsColors.border),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: CmsColors.ctaGreen,
          foregroundColor: Colors.white,
          minimumSize: const Size(double.infinity, 56),
          shape: const StadiumBorder(),
          textStyle: const TextStyle(
            fontFamily: 'BeVietnamPro',
            fontSize: 16,
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: CmsColors.brandGreen,
          side: const BorderSide(color: CmsColors.brandGreen),
          minimumSize: const Size(0, 48),
          shape: const StadiumBorder(),
          textStyle: const TextStyle(
            fontFamily: 'BeVietnamPro',
            fontSize: 14,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Colors.white,
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: CmsColors.borderStrong),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: CmsColors.borderStrong),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: CmsColors.brandGreen, width: 1.8),
        ),
      ),
    );
  }
}
