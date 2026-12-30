import 'dart:typed_data';
import 'package:flutter/material.dart';
import '../models/inventory.dart';
import '../services/api.dart';
import '../services/photo_source.dart';
import 'inventory_form_screen.dart';

class InventoryScreen extends StatefulWidget {
  const InventoryScreen({
    super.key,
    required this.api,
    required this.onLoggedOut,
    this.photos,
  });

  final NxApi api;
  final VoidCallback onLoggedOut;
  final PhotoSource? photos;

  @override
  State<InventoryScreen> createState() => _InventoryScreenState();
}

class _InventoryScreenState extends State<InventoryScreen> {
  ShopInfo? _shop;
  List<LocationInfo> _locations = [];
  List<InventoryItem> _items = [];
  InventoryItem? _checking;
  InventoryItem? _comparing;
  PriceCompare? _compare;
  PriceCompareSettings? _priceSettings;
  bool _compareLoading = false;
  bool _priceEnabled = false;
  String _priceProvider = 'serpapi';
  final _priceKey = TextEditingController();
  List<int>? _billBytes;
  List<int>? _batchBytes;
  String? _error;
  String _search = '';
  int _page = 1;
  int _totalPages = 1;
  int _total = 0;
  bool _loading = true;

  bool get _owner => widget.api.session.isOwner;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _priceKey.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final shops = await widget.api.shops();
      final shop = shops.shops.cast<ShopInfo?>().firstWhere(
            (s) => s!.id == shops.activeShopId,
            orElse: () => shops.shops.isEmpty ? null : shops.shops.first,
          );
      if (shop == null) {
        if (mounted) {
          setState(() {
            _loading = false;
            _error = 'No shop is set up yet.';
          });
        }
        return;
      }
      final page = await widget.api.inventory(shopId: shop.id, page: _page, q: _search);
      final locations = _owner ? await widget.api.locations(shop.id) : <LocationInfo>[];
      final priceSettings = await widget.api.priceCompareSettings();
      if (!mounted) return;
      setState(() {
        _shop = shop;
        _items = page.items;
        _totalPages = page.totalPages;
        _total = page.total;
        _locations = locations;
        _priceSettings = priceSettings;
        _priceEnabled = priceSettings.enabled;
        _priceProvider = priceSettings.provider;
        _error = null;
        _loading = false;
        if (_checking != null) {
          _checking = page.items.cast<InventoryItem?>().firstWhere(
                (i) => i!.id == _checking!.id,
                orElse: () => _checking,
              );
        }
      });
    } on LoggedOut {
      widget.onLoggedOut();
    } on Object catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString();
          _loading = false;
        });
      }
    }
  }

  Future<void> _openForm([InventoryItem? item]) async {
    final shop = _shop;
    if (shop == null) return;
    final saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => InventoryFormScreen(
          api: widget.api,
          shop: shop,
          locations: _locations,
          item: item,
          photos: widget.photos,
          onLoggedOut: widget.onLoggedOut,
        ),
      ),
    );
    if (saved == true) await _load();
  }

  Future<void> _openCompare(InventoryItem item) async {
    setState(() {
      _comparing = item;
      _checking = null;
      _compare = null;
      _compareLoading = true;
    });
    try {
      final compare = await widget.api.compareItemPrice(item.id);
      if (!mounted) return;
      setState(() {
        _compare = compare;
        _compareLoading = false;
      });
    } on LoggedOut {
      widget.onLoggedOut();
    } on Object catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString();
          _compareLoading = false;
        });
      }
    }
  }

  Future<void> _savePriceSettings() async {
    try {
      final saved = await widget.api.updatePriceCompareSettings({
        'enabled': _priceEnabled,
        'provider': _priceProvider,
        if (_priceKey.text.trim().isNotEmpty) 'apiKey': _priceKey.text.trim(),
      });
      _priceKey.clear();
      if (!mounted) return;
      setState(() {
        _priceSettings = saved;
        _priceEnabled = saved.enabled;
        _priceProvider = saved.provider;
      });
    } on LoggedOut {
      widget.onLoggedOut();
    } on Object catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  Future<void> _checkBill(InventoryItem item) async {
    setState(() {
      _checking = item;
      _comparing = null;
      _compare = null;
      _billBytes = null;
      _batchBytes = null;
    });
    try {
      final bill = item.hasPurchaseBill ? await widget.api.inventoryFileBytes(item.id, 'purchase-bill') : null;
      final batch = item.hasBatchImage ? await widget.api.inventoryFileBytes(item.id, 'batch-image') : null;
      if (!mounted) return;
      setState(() {
        _billBytes = bill;
        _batchBytes = batch;
      });
    } on LoggedOut {
      widget.onLoggedOut();
    } on Object catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    final wide = width >= 900;
    final list = _listPane();
    final check = _checking == null ? null : _checkPane(_checking!);
    final compare = _comparing == null ? null : _comparePane(_comparing!);
    final side = compare ?? check;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Inventory'),
        actions: [
          IconButton(onPressed: _load, icon: const Icon(Icons.refresh)),
        ],
      ),
      floatingActionButton: _owner
          ? FloatingActionButton.extended(
              onPressed: () => _openForm(),
              backgroundColor: const Color(0xFF0B6E4F),
              foregroundColor: Colors.white,
              icon: const Icon(Icons.add),
              label: const Text('Add item'),
            )
          : null,
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : wide && side != null
              ? Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(child: list),
                    const VerticalDivider(width: 1),
                    SizedBox(width: width >= 1200 ? 420 : 360, child: side),
                  ],
                )
              : Column(
                  children: [
                    if (side != null) side,
                    Expanded(child: list),
                  ],
                ),
    );
  }

  Widget _listPane() {
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
        children: [
          TextField(
            decoration: const InputDecoration(
              labelText: 'Search name / SKU',
              border: OutlineInputBorder(),
              prefixIcon: Icon(Icons.search),
            ),
            onSubmitted: (value) {
              _search = value;
              _page = 1;
              _load();
            },
          ),
          const SizedBox(height: 8),
          Text('$_total items · page $_page/$_totalPages'),
          const SizedBox(height: 12),
          _priceSetup(),
          if (_error != null) ...[
            const SizedBox(height: 8),
            Text(_error!, style: const TextStyle(color: Color(0xFF9B2C2C))),
          ],
          if (_items.isEmpty && _error == null)
            Padding(
              padding: const EdgeInsets.only(top: 24),
              child: Text(_search.isEmpty ? 'No items yet for this shop.' : 'No item matches your search.'),
            ),
          ..._items.map(_itemTile),
          if (_totalPages > 1)
            Row(
              children: [
                TextButton(
                  onPressed: _page <= 1
                      ? null
                      : () {
                          _page -= 1;
                          _load();
                        },
                  child: const Text('Prev'),
                ),
                TextButton(
                  onPressed: _page >= _totalPages
                      ? null
                      : () {
                          _page += 1;
                          _load();
                        },
                  child: const Text('Next'),
                ),
              ],
            ),
        ],
      ),
    );
  }

  Widget _itemTile(InventoryItem item) {
    return Card(
      margin: const EdgeInsets.only(top: 10),
      child: ListTile(
        leading: item.hasItemImage
            ? _Thumb(api: widget.api, itemId: item.id, stamp: item.updatedAt)
            : const CircleAvatar(child: Icon(Icons.inventory_2_outlined)),
        title: Text(item.name),
        subtitle: Text(
          [
            item.stockLabel,
            if (item.unitPricePaise != null) rupeesLabel(item.unitPricePaise),
            if (item.batchNo != null) 'batch ${item.batchNo}',
            if (_owner && item.billCheck == 'match') 'Bill matches the initial purchase',
            if (_owner && item.billCheck == 'mismatch') 'Bill does not match the initial purchase',
          ].join(' · '),
        ),
        isThreeLine: _owner && item.billCheck != null,
        trailing: PopupMenuButton<String>(
                onSelected: (value) {
                  if (value == 'compare') _openCompare(item);
                  if (value == 'check') _checkBill(item);
                  if (value == 'edit') _openForm(item);
                },
                itemBuilder: (_) => [
                  const PopupMenuItem(value: 'compare', child: Text('Compare')),
                  if (_owner && item.hasPurchaseBill) const PopupMenuItem(value: 'check', child: Text('Check bill')),
                  if (_owner) const PopupMenuItem(value: 'edit', child: Text('Edit')),
                ],
              ),
      ),
    );
  }

  Widget _priceSetup() {
    final settings = _priceSettings;
    if (!_owner) {
      if (settings?.ready == true) return const SizedBox.shrink();
      return const Text(
        'Web price check is off. The owner turns it on and saves a search provider and key.',
        key: Key('price-compare-off'),
      );
    }
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Web price check', style: TextStyle(fontWeight: FontWeight.w600)),
            const SizedBox(height: 4),
            const Text('Off until this shop turns it on and saves a search provider key.'),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Compare selling prices with the public web'),
              value: _priceEnabled,
              onChanged: (value) => setState(() => _priceEnabled = value),
            ),
            InputDecorator(
              decoration: const InputDecoration(labelText: 'Search provider', border: OutlineInputBorder()),
              child: DropdownButtonHideUnderline(
                child: DropdownButton<String>(
                  isExpanded: true,
                  value: _priceProvider,
                  items: const [
                    DropdownMenuItem(value: 'serpapi', child: Text('SerpAPI')),
                    DropdownMenuItem(value: 'serper', child: Text('Serper')),
                    DropdownMenuItem(value: 'brave', child: Text('Brave')),
                  ],
                  onChanged: (value) {
                    if (value != null) setState(() => _priceProvider = value);
                  },
                ),
              ),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _priceKey,
              obscureText: true,
              decoration: InputDecoration(
                labelText: 'Provider key',
                hintText: settings?.keySet == true ? 'Saved · ends ${settings?.keyLast4 ?? ''}' : 'Paste the key',
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 8),
            FilledButton(onPressed: _savePriceSettings, child: const Text('Save')),
          ],
        ),
      ),
    );
  }

  Widget _comparePane(InventoryItem item) {
    final compare = _compare;
    return Material(
      color: Theme.of(context).scaffoldBackgroundColor,
      child: ListView(
        padding: const EdgeInsets.all(16),
        shrinkWrap: true,
        children: [
          Text('Web prices for ${item.name}', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          Text(
            'Your selling price ${rupeesLabel(compare?.shopPricePaise ?? item.unitPricePaise)} per ${compare?.unitLabel ?? (item.saleMode == 'weight' ? item.weightUnit ?? 'unit' : 'piece')}.',
          ),
          if (_compareLoading) const Padding(padding: EdgeInsets.only(top: 12), child: Text('Looking up public prices…')),
          if (compare != null) ...[
            const SizedBox(height: 8),
            Text(
              compare.message,
              key: Key(compare.state == 'off' ? 'price-compare-off' : 'price-compare-verdict'),
            ),
            ...compare.prices.map(
              (price) => ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(price.source),
                subtitle: Text(price.title),
                trailing: Text(rupeesLabel(price.pricePaise)),
              ),
            ),
          ],
          TextButton(
            onPressed: () => setState(() {
              _comparing = null;
              _compare = null;
            }),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  Widget _checkPane(InventoryItem item) {
    final text = billCheckText(item.billCheck, item.purchaseBillAmountPaise, item.bulkCostPaise);
    return Material(
      color: Theme.of(context).scaffoldBackgroundColor,
      child: ListView(
        padding: const EdgeInsets.all(16),
        shrinkWrap: true,
        children: [
          Text('Check purchase bill for ${item.name}', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          Text('Initial purchase ${rupeesLabel(item.bulkCostPaise)}.'),
          if (item.purchaseBillAmountPaise != null)
            Text('Amount on the bill ${rupeesLabel(item.purchaseBillAmountPaise)}.'),
          if (text != null) ...[
            const SizedBox(height: 8),
            Text(
              text,
              key: const Key('saved-bill-check'),
              style: TextStyle(
                color: item.billCheck == 'mismatch' ? const Color(0xFF9B2C2C) : const Color(0xFF0B6E4F),
              ),
            ),
          ],
          if (_billBytes != null) ...[
            const SizedBox(height: 12),
            if (item.purchaseBillMime == 'application/pdf')
              const Text('PDF purchase bill saved with this item.')
            else
              Image.memory(Uint8List.fromList(_billBytes!), height: 180, fit: BoxFit.contain),
          ],
          if (_batchBytes != null) ...[
            const SizedBox(height: 12),
            const Text('Batch image'),
            Image.memory(Uint8List.fromList(_batchBytes!), height: 140, fit: BoxFit.contain),
          ],
          TextButton(onPressed: () => setState(() => _checking = null), child: const Text('Close')),
        ],
      ),
    );
  }
}

class _Thumb extends StatefulWidget {
  const _Thumb({required this.api, required this.itemId, required this.stamp});

  final NxApi api;
  final String itemId;
  final String stamp;

  @override
  State<_Thumb> createState() => _ThumbState();
}

class _ThumbState extends State<_Thumb> {
  List<int>? _bytes;

  @override
  void initState() {
    super.initState();
    widget.api.inventoryFileBytes(widget.itemId, 'item-image').then((bytes) {
      if (mounted) setState(() => _bytes = bytes);
    }).catchError((_) {});
  }

  @override
  Widget build(BuildContext context) {
    if (_bytes == null) return const CircleAvatar(child: Icon(Icons.image_outlined));
    return ClipRRect(
      borderRadius: BorderRadius.circular(8),
      child: Image.memory(Uint8List.fromList(_bytes!), width: 48, height: 48, fit: BoxFit.cover),
    );
  }
}
