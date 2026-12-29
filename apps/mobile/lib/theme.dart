import 'package:flutter/material.dart';

const nxInk = Color(0xFF10211B);
const nxPaper = Color(0xFFF4F7F5);
const nxMuted = Color(0xFF5A6D63);
const nxLine = Color(0xFFD3DFD8);
const nxAccent = Color(0xFF0D7A56);
const nxDanger = Color(0xFF9B2C2C);
const nxCard = Color(0xFFFFFFFF);

ThemeData nxTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: nxAccent,
    brightness: Brightness.light,
    surface: nxPaper,
  );
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme.copyWith(primary: nxAccent, surface: nxPaper),
    scaffoldBackgroundColor: nxPaper,
    appBarTheme: const AppBarTheme(
      backgroundColor: nxPaper,
      foregroundColor: nxInk,
      elevation: 0,
      centerTitle: false,
      titleTextStyle: TextStyle(
        color: nxInk,
        fontSize: 20,
        fontWeight: FontWeight.w600,
      ),
    ),
    cardTheme: CardThemeData(
      color: nxCard,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: const BorderSide(color: nxLine),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: nxCard,
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: nxLine),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: nxLine),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: nxAccent, width: 1.4),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: nxAccent,
        foregroundColor: Colors.white,
        minimumSize: const Size.fromHeight(52),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: nxInk,
        minimumSize: const Size.fromHeight(52),
        side: const BorderSide(color: nxLine),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
    ),
  );
}
