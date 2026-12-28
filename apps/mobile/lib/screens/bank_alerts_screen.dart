import 'package:flutter/material.dart';
import '../services/bank_alerts.dart';

class BankAlertsScreen extends StatefulWidget {
  const BankAlertsScreen({super.key, required this.apiUrl});

  final String apiUrl;

  @override
  State<BankAlertsScreen> createState() => _BankAlertsScreenState();
}

class _BankAlertsScreenState extends State<BankAlertsScreen> with WidgetsBindingObserver {
  final _key = TextEditingController();
  bool _paired = false;
  bool _hasAccess = false;
  bool _busy = false;
  String? _message;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _refresh();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _key.dispose();
    super.dispose();
  }

  /// The user may have just changed the permission in Android settings.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _refresh();
  }

  Future<void> _refresh() async {
    final status = await BankAlerts.status();
    if (!mounted) return;
    setState(() {
      _paired = status.paired;
      _hasAccess = status.hasAccess;
    });
  }

  Future<void> _pair() async {
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      final name = await BankAlerts.pair(widget.apiUrl, _key.text.trim());
      _key.clear();
      _message = 'Connected as "$name".';
      _failed = false;
    } on FormatException catch (e) {
      _message = e.message;
      _failed = true;
    } catch (_) {
      _message = 'Could not reach the shop at ${widget.apiUrl}.';
      _failed = true;
    }
    await _refresh();
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _stop() async {
    await BankAlerts.unpair();
    _message = 'Stopped. You can also remove this phone in Setup.';
    _failed = false;
    await _refresh();
  }

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context)
        .textTheme
        .bodyMedium
        ?.copyWith(color: const Color(0xFF5C6B63));
    return Scaffold(
      appBar: AppBar(title: const Text('Bank SMS auto-confirm')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(
            'This phone can send "money received" messages from your bank to the shop, so '
            'payments are confirmed for you. Other messages stay on this phone.',
            style: muted,
          ),
          const SizedBox(height: 24),
          if (!_paired) ...[
            Text(
              'On the website, open Setup, then Auto-confirm, then Add phone. Copy the key and '
              'paste it here.',
              style: muted,
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _key,
              autocorrect: false,
              enableSuggestions: false,
              decoration: const InputDecoration(
                labelText: 'Phone key',
                hintText: 'nxp_phone_…',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _busy ? null : _pair,
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFF0B6E4F),
                minimumSize: const Size.fromHeight(52),
              ),
              child: Text(_busy ? 'Checking…' : 'Connect this phone'),
            ),
          ] else ...[
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: Icon(
                _hasAccess ? Icons.check_circle : Icons.error_outline,
                color: _hasAccess ? const Color(0xFF0B6E4F) : const Color(0xFF9B2C2C),
              ),
              title: Text(_hasAccess ? 'Working' : 'One step left'),
              subtitle: Text(
                _hasAccess
                    ? 'Bank messages are sent to the shop.'
                    : 'Let NXPayment read notifications, so it can see bank messages.',
              ),
            ),
            if (!_hasAccess)
              FilledButton(
                onPressed: BankAlerts.openAccessSettings,
                style: FilledButton.styleFrom(
                  backgroundColor: const Color(0xFF0B6E4F),
                  minimumSize: const Size.fromHeight(52),
                ),
                child: const Text('Open Android settings'),
              ),
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: _stop,
              style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
              child: const Text('Stop on this phone'),
            ),
          ],
          if (_message != null) ...[
            const SizedBox(height: 16),
            Text(
              _message!,
              style: TextStyle(
                color: _failed ? const Color(0xFF9B2C2C) : const Color(0xFF0B6E4F),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
