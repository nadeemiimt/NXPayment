import 'package:flutter/material.dart';
import '../models/payment.dart';
import '../services/api.dart';
import '../services/bank_alerts.dart';
import '../theme.dart';
import 'insights_screen.dart';
import 'inventory_screen.dart';
import 'pending_screen.dart';
import 'tally_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({
    super.key,
    required this.api,
    required this.onLoggedOut,
  });

  final NxApi api;
  final VoidCallback onLoggedOut;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _pending = 0;
  Tally? _tally;
  String? _error;
  bool _readSms = false;

  @override
  void initState() {
    super.initState();
    _refresh();
    if (BankAlerts.isSupported) {
      BankAlerts.status().then((s) {
        if (mounted) setState(() => _readSms = s.paired);
      }).catchError((_) {});
    }
  }

  Future<void> _refresh() async {
    try {
      final pending = await widget.api.pending();
      final tally = widget.api.session.isOwner ? await widget.api.tally() : null;
      if (!mounted) return;
      setState(() {
        _pending = pending.length;
        _tally = tally;
        _error = null;
      });
    } on LoggedOut {
      widget.onLoggedOut();
    } on Object catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  Future<void> _logOut() async {
    try {
      await widget.api.logout();
    } on Object {
      // Offline: forget the login on this phone anyway.
    }
    widget.onLoggedOut();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('NXPayment'),
        actions: [
          IconButton(onPressed: _refresh, icon: const Icon(Icons.refresh)),
          IconButton(onPressed: _logOut, tooltip: 'Log out', icon: const Icon(Icons.logout)),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _refresh,
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Pending confirms', style: Theme.of(context).textTheme.titleMedium),
                    const SizedBox(height: 8),
                    Text(
                      '$_pending',
                      style: Theme.of(context).textTheme.displayMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                            color: nxAccent,
                          ),
                    ),
                    if (_tally != null) ...[
                      const SizedBox(height: 16),
                      Text(
                        'Paid ${_tally!.successCount} · Rejected ${_tally!.failedCount} · '
                        'Sales ₹${(_tally!.totalSalesPaise / 100).toStringAsFixed(2)}',
                        style: const TextStyle(color: nxMuted),
                      ),
                    ],
                  ],
                ),
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 16),
              Text(_error!, style: const TextStyle(color: nxDanger)),
            ],
            const SizedBox(height: 20),
            FilledButton(
              onPressed: () async {
                await Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => PendingScreen(api: widget.api, onLoggedOut: widget.onLoggedOut),
                  ),
                );
                _refresh();
              },
              child: const Text('Review pending'),
            ),
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: () {
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => InventoryScreen(api: widget.api, onLoggedOut: widget.onLoggedOut),
                  ),
                );
              },
              child: const Text('Inventory'),
            ),
            if (widget.api.session.isOwner) ...[
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: () {
                  Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => TallyScreen(api: widget.api, onLoggedOut: widget.onLoggedOut)),
                  );
                },
                child: const Text('Open tally'),
              ),
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: () {
                  Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => InsightsScreen(api: widget.api, onLoggedOut: widget.onLoggedOut)),
                  );
                },
                child: const Text('Insights'),
              ),
            ],
            if (BankAlerts.isSupported) ...[
              const SizedBox(height: 12),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Read bank SMS on this phone'),
                subtitle: const Text('Uses this login. No second key.'),
                value: _readSms,
                onChanged: (on) async {
                  try {
                    if (on) {
                      await BankAlerts.enable(widget.api.session.baseUrl, widget.api.session.token);
                      if (!mounted) return;
                      final access = (await BankAlerts.status()).hasAccess;
                      if (!access) await BankAlerts.openAccessSettings();
                    } else {
                      await BankAlerts.disable();
                    }
                    if (mounted) setState(() => _readSms = on);
                  } catch (e) {
                    if (mounted) setState(() => _error = '$e');
                  }
                },
              ),
            ],
          ],
        ),
      ),
    );
  }
}
