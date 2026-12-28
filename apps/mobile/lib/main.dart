import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'screens/home_screen.dart';
import 'screens/setup_screen.dart';
import 'services/api.dart';
import 'services/bank_alerts.dart';

const _ink = Color(0xFF14201B);
const _paper = Color(0xFFF3EFE6);
const _accent = Color(0xFF0B6E4F);

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const NxPaymentApp());
}

class NxPaymentApp extends StatelessWidget {
  const NxPaymentApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'NXPayment Merchant',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: _accent,
          brightness: Brightness.light,
          surface: _paper,
        ),
        scaffoldBackgroundColor: _paper,
        appBarTheme: const AppBarTheme(
          backgroundColor: _paper,
          foregroundColor: _ink,
          elevation: 0,
        ),
      ),
      home: const Bootstrap(),
    );
  }
}

class Bootstrap extends StatefulWidget {
  const Bootstrap({super.key});

  @override
  State<Bootstrap> createState() => _BootstrapState();
}

class _BootstrapState extends State<Bootstrap> {
  String? _apiUrl;
  NxSession? _session;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final prefs = await SharedPreferences.getInstance();
    final url = prefs.getString('apiUrl') ?? '';
    final token = prefs.getString('token');
    if (!mounted) return;
    setState(() {
      _apiUrl = url;
      if (token != null) {
        _session = NxSession(baseUrl: url, token: token, role: prefs.getString('role') ?? 'cashier');
      }
    });
  }

  Future<void> _onLoggedIn(NxSession session) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('apiUrl', session.baseUrl);
    await prefs.setString('token', session.token);
    await prefs.setString('role', session.role);
    if (!mounted) return;
    setState(() {
      _apiUrl = session.baseUrl;
      _session = session;
    });
  }

  Future<void> _onLoggedOut() async {
    if (BankAlerts.isSupported) {
      await BankAlerts.disable();
    }
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('token');
    await prefs.remove('role');
    if (!mounted) return;
    Navigator.of(context).popUntil((route) => route.isFirst);
    setState(() => _session = null);
  }

  @override
  Widget build(BuildContext context) {
    if (_apiUrl == null) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    final session = _session;
    if (session == null) {
      return SetupScreen(initialUrl: _apiUrl!, onLoggedIn: _onLoggedIn);
    }
    return HomeScreen(api: NxApi(session), onLoggedOut: _onLoggedOut);
  }
}
