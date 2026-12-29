import 'package:flutter/material.dart';
import '../models/inventory.dart';
import '../services/api.dart';
import '../services/photo_source.dart';
import '../widgets/photo_attach.dart';

class InventoryFormScreen extends StatefulWidget {
  const InventoryFormScreen({
    super.key,
    required this.api,
    required this.shop,
    required this.locations,
    required this.onLoggedOut,
    this.item,
    this.photos,
  });

  final NxApi api;
  final ShopInfo shop;
  final List<LocationInfo> locations;
  final VoidCallback onLoggedOut;
  final InventoryItem? item;
  final PhotoSource? photos;

  @override
  State<InventoryFormScreen> createState() => _InventoryFormScreenState();
}

class _InventoryFormScreenState extends State<InventoryFormScreen> {
  late final PhotoSource _photos = widget.photos ?? DevicePhotoSource();
  late final _name = TextEditingController(text: widget.item?.name ?? '');
  late final _sku = TextEditingController(text: widget.item?.sku ?? '');
  late final _qty = TextEditingController(
    text: widget.item == null
        ? ''
        : widget.item!.saleMode == 'weight'
            ? '${widget.item!.qtyDisplay ?? 0}'
            : '${widget.item!.qty}',
  );
  late final _bulkQty = TextEditingController(text: widget.item?.bulkQty?.toString() ?? '');
  late final _bulkCost = TextEditingController(
    text: widget.item?.bulkCostPaise != null ? (widget.item!.bulkCostPaise! / 100).toString() : '',
  );
  late final _price = TextEditingController(
    text: widget.item?.unitPricePaise != null ? (widget.item!.unitPricePaise! / 100).toString() : '',
  );
  late final _batch = TextEditingController(text: widget.item?.batchNo ?? '');
  late final _pack = TextEditingController(text: widget.item?.packSize ?? '');
  late final _expiry = TextEditingController(text: widget.item?.expiryDate ?? '');
  late final _billAmount = TextEditingController(
    text: widget.item?.purchaseBillAmountPaise != null
        ? (widget.item!.purchaseBillAmountPaise! / 100).toString()
        : '',
  );

  late String _saleMode = widget.item?.saleMode ?? 'unit';
  late String _weightUnit = widget.item?.weightUnit ?? 'kg';
  late String? _locationId = widget.item?.locationId;
  PickedBytes? _itemImage;
  PickedBytes? _batchImage;
  PickedBytes? _purchaseBill;
  List<int>? _existingItem;
  List<int>? _existingBatch;
  List<int>? _existingBill;
  String? _error;
  String? _photoError;
  bool _busy = false;
  late bool _hasItem = widget.item?.hasItemImage ?? false;
  late bool _hasBatch = widget.item?.hasBatchImage ?? false;
  late bool _hasBill = widget.item?.hasPurchaseBill ?? false;

  @override
  void initState() {
    super.initState();
    _loadExisting();
  }

  @override
  void dispose() {
    _name.dispose();
    _sku.dispose();
    _qty.dispose();
    _bulkQty.dispose();
    _bulkCost.dispose();
    _price.dispose();
    _batch.dispose();
    _pack.dispose();
    _expiry.dispose();
    _billAmount.dispose();
    super.dispose();
  }

  Future<void> _loadExisting() async {
    final item = widget.item;
    if (item == null) return;
    try {
      final itemBytes = item.hasItemImage ? await widget.api.inventoryFileBytes(item.id, 'item-image') : null;
      final batchBytes = item.hasBatchImage ? await widget.api.inventoryFileBytes(item.id, 'batch-image') : null;
      final billBytes = item.hasPurchaseBill ? await widget.api.inventoryFileBytes(item.id, 'purchase-bill') : null;
      if (!mounted) return;
      setState(() {
        _existingItem = itemBytes;
        _existingBatch = batchBytes;
        _existingBill = billBytes;
      });
    } on LoggedOut {
      widget.onLoggedOut();
    } on Object {
      // The form still works without the saved previews.
    }
  }

  Future<void> _pick(String which, Future<PickedBytes?> Function() pick) async {
    setState(() => _photoError = null);
    try {
      final picked = await pick();
      if (picked == null || !mounted) return;
      setState(() {
        if (which == 'item') _itemImage = picked;
        if (which == 'batch') _batchImage = picked;
        if (which == 'bill') _purchaseBill = picked;
      });
    } on PhotoFailure catch (e) {
      if (mounted) setState(() => _photoError = e.message);
    } catch (e) {
      if (mounted) setState(() => _photoError = e.toString());
    }
  }

  Future<void> _remove(String kind) async {
    final item = widget.item;
    if (item == null) return;
    try {
      await widget.api.deleteInventoryFile(item.id, kind);
      if (!mounted) return;
      setState(() {
        if (kind == 'item-image') {
          _hasItem = false;
          _existingItem = null;
          _itemImage = null;
        }
        if (kind == 'batch-image') {
          _hasBatch = false;
          _existingBatch = null;
          _batchImage = null;
        }
        if (kind == 'purchase-bill') {
          _hasBill = false;
          _existingBill = null;
          _purchaseBill = null;
        }
      });
    } on LoggedOut {
      widget.onLoggedOut();
    } on Object catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  Future<void> _save() async {
    if (_name.text.trim().isEmpty) {
      setState(() => _error = 'Enter the item name.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final body = <String, dynamic>{
      'shopId': widget.shop.id,
      'name': _name.text.trim(),
      'sku': _sku.text.trim().isEmpty ? null : _sku.text.trim(),
      'saleMode': _saleMode,
      'weightUnit': _saleMode == 'weight' ? _weightUnit : null,
      'bulkQty': double.tryParse(_bulkQty.text) ?? 0,
      'bulkCostPaise': paiseFromRupees(_bulkCost.text),
      'unitPricePaise': paiseFromRupees(_price.text),
      'locationId': _locationId,
      'packSize': _pack.text.trim().isEmpty ? null : _pack.text.trim(),
      'batchNo': _batch.text.trim().isEmpty ? null : _batch.text.trim(),
      'expiryDate': _expiry.text.trim().isEmpty ? null : _expiry.text.trim(),
      'purchaseBillAmountPaise': _billAmount.text.trim().isEmpty ? null : paiseFromRupees(_billAmount.text),
    };
    if (_saleMode == 'weight') {
      body['qtyDisplay'] = double.tryParse(_qty.text) ?? 0;
    } else {
      body['qty'] = int.tryParse(_qty.text) ?? 0;
    }
    try {
      final saved = widget.item == null
          ? await widget.api.createInventory(body)
          : await widget.api.updateInventory(widget.item!.id, body);
      if (_itemImage != null) {
        await widget.api.putInventoryFile(saved.id, 'item-image', _itemImage!.bytes, _itemImage!.mime);
      }
      if (_batchImage != null) {
        await widget.api.putInventoryFile(saved.id, 'batch-image', _batchImage!.bytes, _batchImage!.mime);
      }
      if (_purchaseBill != null) {
        await widget.api.putInventoryFile(saved.id, 'purchase-bill', _purchaseBill!.bytes, _purchaseBill!.mime);
      }
      if (!mounted) return;
      Navigator.of(context).pop(true);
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
    final wide = MediaQuery.sizeOf(context).width >= 800;
    final unit = _saleMode == 'weight' ? _weightUnit : 'piece';
    final check = formBillCheck(
      hasBill: _purchaseBill != null || _hasBill,
      billAmount: _billAmount.text,
      lotCost: _bulkCost.text,
    );
    final checkText = billCheckText(
      check,
      _billAmount.text.trim().isEmpty ? null : paiseFromRupees(_billAmount.text),
      _bulkCost.text.trim().isEmpty ? null : paiseFromRupees(_bulkCost.text),
    );

    final fields = <Widget>[
      TextField(
        controller: _name,
        decoration: const InputDecoration(labelText: 'Item name', border: OutlineInputBorder()),
      ),
      DropdownButtonFormField<String>(
        key: ValueKey('sale-$_saleMode'),
        initialValue: _saleMode,
        isExpanded: true,
        decoration: const InputDecoration(labelText: 'Sold by', border: OutlineInputBorder()),
        items: const [
          DropdownMenuItem(value: 'unit', child: Text('Piece')),
          DropdownMenuItem(value: 'weight', child: Text('Weight or volume (loose)')),
        ],
        onChanged: (v) => setState(() => _saleMode = v ?? 'unit'),
      ),
      if (_saleMode == 'weight')
        DropdownButtonFormField<String>(
          key: ValueKey('weight-$_weightUnit'),
          initialValue: _weightUnit,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Measured in', border: OutlineInputBorder()),
          items: const [
            DropdownMenuItem(value: 'kg', child: Text('kg')),
            DropdownMenuItem(value: 'g', child: Text('g')),
            DropdownMenuItem(value: 'L', child: Text('L')),
            DropdownMenuItem(value: 'ml', child: Text('ml')),
          ],
          onChanged: (v) => setState(() => _weightUnit = v ?? 'kg'),
        )
      else
        TextField(
          controller: _sku,
          decoration: const InputDecoration(labelText: 'SKU (optional)', border: OutlineInputBorder()),
        ),
      TextField(
        controller: _price,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        decoration: InputDecoration(labelText: 'Selling price (₹ per $unit)', border: const OutlineInputBorder()),
      ),
      TextField(
        controller: _qty,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        decoration: InputDecoration(
          labelText: 'In stock now (${_saleMode == 'weight' ? _weightUnit : 'pieces'})',
          border: const OutlineInputBorder(),
        ),
      ),
      TextField(
        controller: _bulkQty,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        decoration: InputDecoration(
          labelText: 'Bought in a lot of (${_saleMode == 'weight' ? _weightUnit : 'pieces'})',
          border: const OutlineInputBorder(),
        ),
      ),
      TextField(
        controller: _bulkCost,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        decoration: const InputDecoration(labelText: 'Paid for that lot (₹)', border: OutlineInputBorder()),
        onChanged: (_) => setState(() {}),
      ),
      if (widget.locations.isNotEmpty)
        DropdownButtonFormField<String?>(
          key: ValueKey('loc-$_locationId'),
          initialValue: _locationId,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Location', border: OutlineInputBorder()),
          items: [
            const DropdownMenuItem(value: null, child: Text('No location')),
            ...widget.locations.map((l) => DropdownMenuItem(value: l.id, child: Text(l.name))),
          ],
          onChanged: (v) => setState(() => _locationId = v),
        ),
      TextField(
        controller: _batch,
        decoration: const InputDecoration(labelText: 'Batch no. (optional)', border: OutlineInputBorder()),
      ),
      if (widget.shop.isPharmacy) ...[
        TextField(
          controller: _pack,
          decoration: const InputDecoration(labelText: 'Pack size', border: OutlineInputBorder()),
        ),
        TextField(
          controller: _expiry,
          decoration: const InputDecoration(labelText: 'Expiry date', border: OutlineInputBorder(), hintText: 'YYYY-MM-DD'),
        ),
      ],
      if (_photoError != null) Text(_photoError!, style: const TextStyle(color: Color(0xFF9B2C2C))),
      PhotoAttach(
        label: 'Item image',
        uploadLabel: 'Upload photo',
        allowCamera: true,
        bytes: _itemImage?.bytes,
        existingBytes: _existingItem,
        onTakePhoto: () => _pick('item', _photos.takePhoto),
        onUpload: () => _pick('item', _photos.uploadPhoto),
        onRemove: _hasItem ? () => _remove('item-image') : null,
      ),
      PhotoAttach(
        label: 'Batch image for reference',
        uploadLabel: 'Upload photo',
        allowCamera: true,
        bytes: _batchImage?.bytes,
        existingBytes: _existingBatch,
        onTakePhoto: () => _pick('batch', _photos.takePhoto),
        onUpload: () => _pick('batch', _photos.uploadPhoto),
        onRemove: _hasBatch ? () => _remove('batch-image') : null,
      ),
      PhotoAttach(
        label: 'Original purchase bill',
        uploadLabel: 'Upload bill',
        allowCamera: true,
        bytes: _purchaseBill?.bytes,
        existingBytes: _existingBill,
        isPdf: _purchaseBill?.isPdf ?? widget.item?.purchaseBillMime == 'application/pdf',
        onTakePhoto: () => _pick('bill', _photos.takePhoto),
        onUpload: () => _pick('bill', _photos.uploadBill),
        onRemove: _hasBill ? () => _remove('purchase-bill') : null,
      ),
      const Text('A PDF of the bill can be uploaded. A paper bill can be photographed.'),
      TextField(
        controller: _billAmount,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        decoration: const InputDecoration(labelText: 'Amount on the bill (₹)', border: OutlineInputBorder()),
        onChanged: (_) => setState(() {}),
      ),
      if (checkText != null) BillCheckBanner(text: checkText, mismatch: check == 'mismatch'),
      if (_error != null) Text(_error!, style: const TextStyle(color: Color(0xFF9B2C2C))),
      FilledButton(
        onPressed: _busy ? null : _save,
        style: FilledButton.styleFrom(
          backgroundColor: const Color(0xFF0B6E4F),
          minimumSize: const Size.fromHeight(52),
        ),
        child: Text(_busy ? 'Saving…' : (widget.item == null ? 'Save item' : 'Save changes')),
      ),
    ];

    return Scaffold(
      appBar: AppBar(title: Text(widget.item == null ? 'New item' : 'Edit ${widget.item!.name}')),
      body: Align(
        alignment: Alignment.topCenter,
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: wide ? 880 : 560),
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (var i = 0; i < fields.length; i++) ...[
                  if (i > 0) const SizedBox(height: 14),
                  fields[i],
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
