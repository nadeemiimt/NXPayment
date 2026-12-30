class ShopInfo {
  const ShopInfo({required this.id, required this.name, required this.businessType});

  final String id;
  final String name;
  final String businessType;

  bool get isPharmacy => businessType == 'pharmacy';

  factory ShopInfo.fromJson(Map<String, dynamic> json) => ShopInfo(
        id: json['id'] as String,
        name: json['name'] as String,
        businessType: json['businessType'] as String? ?? 'retail',
      );
}

class LocationInfo {
  const LocationInfo({required this.id, required this.name});

  final String id;
  final String name;

  factory LocationInfo.fromJson(Map<String, dynamic> json) => LocationInfo(
        id: json['id'] as String,
        name: json['name'] as String,
      );
}

class InventoryItem {
  const InventoryItem({
    required this.id,
    required this.shopId,
    required this.name,
    required this.qty,
    required this.saleMode,
    required this.hasItemImage,
    required this.hasBatchImage,
    required this.hasPurchaseBill,
    required this.updatedAt,
    this.sku,
    this.qtyDisplay,
    this.unitPricePaise,
    this.bulkQty,
    this.bulkCostPaise,
    this.locationId,
    this.locationName,
    this.packSize,
    this.batchNo,
    this.expiryDate,
    this.weightUnit,
    this.purchaseBillMime,
    this.purchaseBillAmountPaise,
    this.billCheck,
  });

  final String id;
  final String shopId;
  final String name;
  final String? sku;
  final num qty;
  final num? qtyDisplay;
  final int? unitPricePaise;
  final num? bulkQty;
  final int? bulkCostPaise;
  final String? locationId;
  final String? locationName;
  final String? packSize;
  final String? batchNo;
  final String? expiryDate;
  final String saleMode;
  final String? weightUnit;
  final bool hasItemImage;
  final bool hasBatchImage;
  final bool hasPurchaseBill;
  final String? purchaseBillMime;
  final int? purchaseBillAmountPaise;
  final String? billCheck;
  final String updatedAt;

  factory InventoryItem.fromJson(Map<String, dynamic> json) => InventoryItem(
        id: json['id'] as String,
        shopId: json['shopId'] as String,
        name: json['name'] as String,
        sku: json['sku'] as String?,
        qty: json['qty'] as num? ?? 0,
        qtyDisplay: json['qtyDisplay'] as num?,
        unitPricePaise: json['unitPricePaise'] as int?,
        bulkQty: json['bulkQty'] as num?,
        bulkCostPaise: json['bulkCostPaise'] as int?,
        locationId: json['locationId'] as String?,
        locationName: json['locationName'] as String?,
        packSize: json['packSize'] as String?,
        batchNo: json['batchNo'] as String?,
        expiryDate: json['expiryDate'] as String?,
        saleMode: json['saleMode'] as String? ?? 'unit',
        weightUnit: json['weightUnit'] as String?,
        hasItemImage: json['hasItemImage'] as bool? ?? false,
        hasBatchImage: json['hasBatchImage'] as bool? ?? false,
        hasPurchaseBill: json['hasPurchaseBill'] as bool? ?? false,
        purchaseBillMime: json['purchaseBillMime'] as String?,
        purchaseBillAmountPaise: json['purchaseBillAmountPaise'] as int?,
        billCheck: json['billCheck'] as String?,
        updatedAt: json['updatedAt'] as String? ?? '',
      );

  String get stockLabel {
    if (saleMode == 'weight') {
      return '${qtyDisplay ?? 0} ${weightUnit ?? ''}'.trim();
    }
    return '$qty';
  }
}

class PriceCompareSettings {
  const PriceCompareSettings({
    required this.enabled,
    required this.provider,
    required this.keySet,
    required this.ready,
    this.keyLast4,
  });

  final bool enabled;
  final String provider;
  final bool keySet;
  final bool ready;
  final String? keyLast4;

  factory PriceCompareSettings.fromJson(Map<String, dynamic> json) => PriceCompareSettings(
        enabled: json['enabled'] == true,
        provider: json['provider'] as String? ?? 'serpapi',
        keySet: json['keySet'] == true,
        ready: json['ready'] == true,
        keyLast4: json['keyLast4'] as String?,
      );
}

class PublicPrice {
  const PublicPrice({
    required this.source,
    required this.title,
    required this.pricePaise,
    this.url,
  });

  final String source;
  final String title;
  final int pricePaise;
  final String? url;

  factory PublicPrice.fromJson(Map<String, dynamic> json) => PublicPrice(
        source: json['source'] as String? ?? 'Web',
        title: json['title'] as String? ?? '',
        pricePaise: json['pricePaise'] as int? ?? 0,
        url: json['url'] as String?,
      );
}

class PriceCompare {
  const PriceCompare({
    required this.state,
    required this.message,
    required this.itemId,
    required this.itemName,
    required this.unitLabel,
    required this.prices,
    required this.settings,
    this.shopPricePaise,
    this.typicalPaise,
    this.verdict,
  });

  final String state;
  final String message;
  final String itemId;
  final String itemName;
  final String unitLabel;
  final int? shopPricePaise;
  final List<PublicPrice> prices;
  final int? typicalPaise;
  final String? verdict;
  final PriceCompareSettings settings;

  factory PriceCompare.fromJson(Map<String, dynamic> json) => PriceCompare(
        state: json['state'] as String? ?? 'off',
        message: json['message'] as String? ?? '',
        itemId: json['itemId'] as String? ?? '',
        itemName: json['itemName'] as String? ?? '',
        unitLabel: json['unitLabel'] as String? ?? 'piece',
        shopPricePaise: json['shopPricePaise'] as int?,
        prices: (json['prices'] as List<dynamic>? ?? [])
            .map((e) => PublicPrice.fromJson(e as Map<String, dynamic>))
            .toList(),
        typicalPaise: json['typicalPaise'] as int?,
        verdict: json['verdict'] as String?,
        settings: PriceCompareSettings.fromJson(json['settings'] as Map<String, dynamic>? ?? {}),
      );
}

class InventoryPage {
  const InventoryPage({
    required this.items,
    required this.shopId,
    required this.page,
    required this.totalPages,
    required this.total,
  });

  final List<InventoryItem> items;
  final String shopId;
  final int page;
  final int totalPages;
  final int total;

  factory InventoryPage.fromJson(Map<String, dynamic> json) => InventoryPage(
        items: (json['items'] as List<dynamic>)
            .map((e) => InventoryItem.fromJson(e as Map<String, dynamic>))
            .toList(),
        shopId: json['shopId'] as String,
        page: json['page'] as int? ?? 1,
        totalPages: json['totalPages'] as int? ?? 1,
        total: json['total'] as int? ?? 0,
      );
}

class PickedBytes {
  const PickedBytes({required this.bytes, required this.mime, required this.name});

  final List<int> bytes;
  final String mime;
  final String name;

  bool get isPdf => mime == 'application/pdf';
}

int paiseFromRupees(String raw) {
  final n = double.tryParse(raw.trim());
  if (n == null || n < 0) return 0;
  return (n * 100).round();
}

String rupeesLabel(int? paise) {
  if (paise == null) return '—';
  return '₹${(paise / 100).toStringAsFixed(2)}';
}

String? billCheckText(String? check, int? billPaise, int? lotPaise) {
  if (check == 'match' && lotPaise != null) {
    return 'The bill amount matches the initial purchase of ${rupeesLabel(lotPaise)}.';
  }
  if (check == 'mismatch' && billPaise != null && lotPaise != null) {
    return 'The bill amount ${rupeesLabel(billPaise)} does not match the initial purchase of ${rupeesLabel(lotPaise)}.';
  }
  if (check == 'need_amount') {
    return 'Enter the amount on the bill to cross-check the initial purchase.';
  }
  return null;
}

String sniffMime(List<int> bytes, {String? fallback}) {
  if (bytes.length >= 3 && bytes[0] == 0xff && bytes[1] == 0xd8 && bytes[2] == 0xff) {
    return 'image/jpeg';
  }
  if (bytes.length >= 8 &&
      bytes[0] == 0x89 &&
      bytes[1] == 0x50 &&
      bytes[2] == 0x4e &&
      bytes[3] == 0x47) {
    return 'image/png';
  }
  if (bytes.length >= 6) {
    final head = String.fromCharCodes(bytes.take(6));
    if (head == 'GIF87a' || head == 'GIF89a') return 'image/gif';
  }
  if (bytes.length >= 12 &&
      String.fromCharCodes(bytes.take(4)) == 'RIFF' &&
      String.fromCharCodes(bytes.skip(8).take(4)) == 'WEBP') {
    return 'image/webp';
  }
  if (bytes.length >= 4 && String.fromCharCodes(bytes.take(4)) == '%PDF') {
    return 'application/pdf';
  }
  return fallback ?? 'application/octet-stream';
}
