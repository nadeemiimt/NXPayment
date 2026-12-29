import 'package:flutter/material.dart';
import '../services/api.dart';
import '../theme.dart';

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
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440),
            child: ListView(
              padding: const EdgeInsets.all(24),
              children: [
                const SizedBox(height: 24),
                Text(
                  'NXPayment',
                  style: text.displaySmall?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: nxInk,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  'On the shop computer, open Devices and turn on network access. Type the address it shows.',
                  style: text.bodyLarge?.copyWith(color: nxMuted),
                ),
                const SizedBox(height: 28),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        TextField(
                          controller: _address,
                          decoration: const InputDecoration(
                            labelText: 'Address',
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
                          ),
                          onSubmitted: (_) => _logIn(),
                        ),
                        if (_error != null) ...[
                          const SizedBox(height: 16),
                          Text(_error!, style: const TextStyle(color: nxDanger)),
                        ],
                        const SizedBox(height: 20),
                        FilledButton(
                          onPressed: _busy ? null : _logIn,
                          child: Text(_busy ? 'Checking…' : 'Log in'),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
