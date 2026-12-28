import 'package:flutter/material.dart';
import '../services/api.dart';

class SetupScreen extends StatefulWidget {
  const SetupScreen({
    super.key,
    required this.initialUrl,
    required this.onLoggedIn,
  });

  final String initialUrl;
  final ValueChanged<NxSession> onLoggedIn;

  @override
  State<SetupScreen> createState() => _SetupScreenState();
}

/// People type "192.168.1.20:4380"; the app needs a full address.
String normalizeAddress(String input) {
  final trimmed = input.trim().replaceAll(RegExp(r'/+$'), '');
  if (trimmed.isEmpty || trimmed.contains('://')) return trimmed;
  return 'http://$trimmed';
}

class _SetupScreenState extends State<SetupScreen> {
  late final _address = TextEditingController(text: widget.initialUrl);
  final _secret = TextEditingController();
  String? _error;
  bool _busy = false;

  @override
  void dispose() {
    _address.dispose();
    _secret.dispose();
    super.dispose();
  }

  Future<void> _logIn() async {
    final url = normalizeAddress(_address.text);
    if (url.isEmpty || _secret.text.isEmpty) {
      setState(() => _error = 'Fill in the address and your password or PIN.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final session = await NxApi.login(url, _secret.text);
      if (mounted) widget.onLoggedIn(session);
    } on Object catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            Text(
              'NXPayment',
              style: text.displaySmall?.copyWith(
                fontWeight: FontWeight.w700,
                color: const Color(0xFF14201B),
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'On the shop computer, open Devices and turn on network access. Type the address it shows.',
              style: text.bodyLarge?.copyWith(color: const Color(0xFF5C6B63)),
            ),
            const SizedBox(height: 32),
            TextField(
              controller: _address,
              decoration: const InputDecoration(
                labelText: 'Address',
                border: OutlineInputBorder(),
                hintText: '192.168.1.20:4380',
              ),
              keyboardType: TextInputType.url,
              autocorrect: false,
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _secret,
              obscureText: true,
              decoration: const InputDecoration(
                labelText: 'Owner password or cashier PIN',
                border: OutlineInputBorder(),
              ),
              onSubmitted: (_) => _logIn(),
            ),
            if (_error != null) ...[
              const SizedBox(height: 16),
              Text(_error!, style: const TextStyle(color: Color(0xFF9B2C2C))),
            ],
            const SizedBox(height: 24),
            FilledButton(
              onPressed: _busy ? null : _logIn,
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFF0B6E4F),
                minimumSize: const Size.fromHeight(52),
              ),
              child: Text(_busy ? 'Checking…' : 'Log in'),
            ),
          ],
        ),
      ),
    );
  }
}
