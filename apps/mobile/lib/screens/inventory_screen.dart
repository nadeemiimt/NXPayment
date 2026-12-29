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
      if (!mounted) return;
      setState(() {
        _shop = shop;
        _items = page.items;
        _totalPages = page.totalPages;
        _total = page.total;
        _locations = locations;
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

  Future<void> _checkBill(InventoryItem item) async {
    setState(() {
      _checking = item;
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
          : wide && check != null
              ? Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(child: list),
                    const VerticalDivider(width: 1),
                    SizedBox(width: width >= 1200 ? 420 : 360, child: check),
                  ],
                )
              : Column(
                  children: [
                    if (check != null) check,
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
        trailing: _owner
            ? PopupMenuButton<String>(
                onSelected: (value) {
                  if (value == 'check') _checkBill(item);
                  if (value == 'edit') _openForm(item);
                },
                itemBuilder: (_) => [
                  if (item.hasPurchaseBill) const PopupMenuItem(value: 'check', child: Text('Check bill')),
                  const PopupMenuItem(value: 'edit', child: Text('Edit')),
                ],
              )
            : null,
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
