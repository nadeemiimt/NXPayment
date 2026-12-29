class InsightsSettings {
  const InsightsSettings({
    required this.enabled,
    required this.provider,
    required this.model,
    required this.keySet,
    required this.ready,
    this.keyLast4,
  });

  final bool enabled;
  final String provider;
  final String model;
  final bool keySet;
  final bool ready;
  final String? keyLast4;

  factory InsightsSettings.fromJson(Map<String, dynamic> json) => InsightsSettings(
        enabled: json['enabled'] as bool? ?? false,
        provider: json['provider'] as String? ?? 'openai',
        model: json['model'] as String? ?? '',
        keySet: json['keySet'] as bool? ?? false,
        ready: json['ready'] as bool? ?? false,
        keyLast4: json['keyLast4'] as String?,
      );
}

class LiveInsight {
  const LiveInsight({
    required this.id,
    required this.kind,
    required this.title,
    required this.detail,
  });

  final String id;
  final String kind;
  final String title;
  final String detail;

  factory LiveInsight.fromJson(Map<String, dynamic> json) => LiveInsight(
        id: json['id'] as String,
        kind: json['kind'] as String? ?? 'focus',
        title: json['title'] as String,
        detail: json['detail'] as String,
      );
}

class InsightPattern {
  const InsightPattern({required this.id, required this.title, required this.detail, this.metric});

  final String id;
  final String title;
  final String detail;
  final String? metric;

  factory InsightPattern.fromJson(Map<String, dynamic> json) => InsightPattern(
        id: json['id'] as String,
        title: json['title'] as String,
        detail: json['detail'] as String,
        metric: json['metric'] as String?,
      );
}

class ShopInsights {
  const ShopInsights({
    required this.patterns,
    required this.settings,
    required this.aiState,
    required this.aiMessage,
    required this.aiItems,
  });

  final List<InsightPattern> patterns;
  final InsightsSettings settings;
  final String aiState;
  final String aiMessage;
  final List<LiveInsight> aiItems;

  factory ShopInsights.fromJson(Map<String, dynamic> json) {
    final ai = json['ai'] as Map<String, dynamic>? ?? const {};
    return ShopInsights(
      patterns: (json['patterns'] as List<dynamic>? ?? [])
          .map((e) => InsightPattern.fromJson(e as Map<String, dynamic>))
          .toList(),
      settings: InsightsSettings.fromJson(json['settings'] as Map<String, dynamic>? ?? const {}),
      aiState: ai['state'] as String? ?? 'off',
      aiMessage: ai['message'] as String? ??
          'AI insights are off. Turn them on and add a provider and key to get live suggestions from this shop\'s sales and stock.',
      aiItems: (ai['items'] as List<dynamic>? ?? [])
          .map((e) => LiveInsight.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }
}
