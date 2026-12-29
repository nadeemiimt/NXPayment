import 'package:flutter/material.dart';
import '../models/insights.dart';
import '../services/api.dart';
import '../theme.dart';

class InsightsScreen extends StatefulWidget {
  const InsightsScreen({super.key, required this.api, required this.onLoggedOut});

  final NxApi api;
  final VoidCallback onLoggedOut;

  @override
  State<InsightsScreen> createState() => _InsightsScreenState();
}

class _InsightsScreenState extends State<InsightsScreen> {
  ShopInsights? _insights;
  String? _error;
  bool _busy = false;
  bool _enabled = false;
  String _provider = 'openai';
  final _key = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _key.dispose();
    super.dispose();
  }

  Future<void> _load({bool refresh = false}) async {
    try {
      final insights = await widget.api.insights(refresh: refresh);
      if (!mounted) return;
      setState(() {
        _insights = insights;
        _enabled = insights.settings.enabled;
        _provider = insights.settings.provider;
        _error = null;
      });
    } on LoggedOut {
      widget.onLoggedOut();
    } on Object catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  Future<void> _save() async {
    setState(() => _busy = true);
    try {
      await widget.api.updateInsightsSettings({
        'enabled': _enabled,
        'provider': _provider,
        if (_key.text.trim().isNotEmpty) 'apiKey': _key.text.trim(),
      });
      _key.clear();
      await _load(refresh: true);
    } on LoggedOut {
      widget.onLoggedOut();
    } on Object catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final insights = _insights;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Insights'),
        actions: [
          IconButton(onPressed: () => _load(refresh: true), icon: const Icon(Icons.refresh)),
        ],
      ),
      body: insights == null && _error == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(20),
              children: [
                Text(
                  'Sales and stock from this shop. Live AI stays off until you turn it on and save a key.',
                  style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: nxMuted),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 12),
                  Text(_error!, style: const TextStyle(color: nxDanger)),
                ],
                const SizedBox(height: 20),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text('Live AI insights', style: Theme.of(context).textTheme.titleMedium),
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: const Text('Use live AI insights'),
                          value: _enabled,
                          onChanged: (on) => setState(() => _enabled = on),
                        ),
                        DropdownButtonFormField<String>(
                          key: ValueKey('provider-$_provider'),
                          initialValue: _provider,
                          decoration: const InputDecoration(labelText: 'Provider'),
                          items: const [
                            DropdownMenuItem(value: 'openai', child: Text('OpenAI')),
                            DropdownMenuItem(value: 'gemini', child: Text('Gemini')),
                            DropdownMenuItem(value: 'groq', child: Text('Groq')),
                          ],
                          onChanged: (v) => setState(() => _provider = v ?? 'openai'),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _key,
                          obscureText: true,
                          decoration: InputDecoration(
                            labelText: 'Provider key',
                            hintText: insights?.settings.keySet == true
                                ? 'Saved · ends ${insights!.settings.keyLast4 ?? ''}'
                                : 'Paste the key',
                          ),
                        ),
                        const SizedBox(height: 16),
                        FilledButton(
                          onPressed: _busy ? null : _save,
                          child: Text(_busy ? 'Saving…' : 'Save'),
                        ),
                      ],
                    ),
                  ),
                ),
                if (insights != null) ...[
                  const SizedBox(height: 20),
                  if (insights.aiState == 'off')
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Text(insights.aiMessage, key: const Key('ai-insights-off')),
                      ),
                    ),
                  if (insights.aiState == 'error')
                    Text(insights.aiMessage, style: const TextStyle(color: nxDanger)),
                  if (insights.aiState == 'live') ...[
                    Text('Live suggestions', style: Theme.of(context).textTheme.titleMedium),
                    const SizedBox(height: 8),
                    ...insights.aiItems.map(
                      (item) => Card(
                        margin: const EdgeInsets.only(bottom: 10),
                        child: ListTile(
                          title: Text(item.title),
                          subtitle: Text(item.detail),
                        ),
                      ),
                    ),
                  ],
                  const SizedBox(height: 20),
                  Text('Patterns', style: Theme.of(context).textTheme.titleMedium),
                  const SizedBox(height: 8),
                  ...insights.patterns.map(
                    (p) => Card(
                      margin: const EdgeInsets.only(bottom: 10),
                      child: ListTile(
                        title: Text(p.title),
                        subtitle: Text(p.detail),
                        trailing: p.metric == null ? null : Text(p.metric!),
                      ),
                    ),
                  ),
                ],
              ],
            ),
    );
  }
}
