import 'dart:typed_data';
import 'package:flutter/material.dart';
import '../models/inventory.dart';

class PhotoAttach extends StatelessWidget {
  const PhotoAttach({
    super.key,
    required this.label,
    required this.uploadLabel,
    required this.allowCamera,
    required this.onTakePhoto,
    required this.onUpload,
    this.bytes,
    this.existingBytes,
    this.isPdf = false,
    this.onRemove,
    this.error,
  });

  final String label;
  final String uploadLabel;
  final bool allowCamera;
  final VoidCallback onTakePhoto;
  final VoidCallback onUpload;
  final List<int>? bytes;
  final List<int>? existingBytes;
  final bool isPdf;
  final VoidCallback? onRemove;
  final String? error;

  @override
  Widget build(BuildContext context) {
    final preview = bytes ?? existingBytes;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            if (allowCamera)
              OutlinedButton.icon(
                onPressed: onTakePhoto,
                icon: const Icon(Icons.photo_camera_outlined),
                label: const Text('Take photo'),
              ),
            OutlinedButton.icon(
              onPressed: onUpload,
              icon: const Icon(Icons.upload_file_outlined),
              label: Text(uploadLabel),
            ),
          ],
        ),
        if (error != null) ...[
          const SizedBox(height: 8),
          Text(error!, style: const TextStyle(color: Color(0xFF9B2C2C))),
        ],
        if (preview != null) ...[
          const SizedBox(height: 8),
          if (isPdf)
            const Text('PDF bill attached')
          else
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: Image.memory(
                Uint8List.fromList(preview),
                height: 140,
                fit: BoxFit.contain,
                errorBuilder: (_, __, ___) => const Text('Could not show that photo.'),
              ),
            ),
          if (onRemove != null)
            TextButton(onPressed: onRemove, child: const Text('Remove')),
        ],
      ],
    );
  }
}

class BillCheckBanner extends StatelessWidget {
  const BillCheckBanner({super.key, required this.text, required this.mismatch});

  final String text;
  final bool mismatch;

  @override
  Widget build(BuildContext context) {
    return Text(
      text,
      key: const Key('bill-check'),
      style: TextStyle(color: mismatch ? const Color(0xFF9B2C2C) : const Color(0xFF0B6E4F)),
    );
  }
}

String? formBillCheck({
  required bool hasBill,
  required String billAmount,
  required String lotCost,
}) {
  if (!hasBill) return null;
  if (billAmount.trim().isEmpty || lotCost.trim().isEmpty) return 'need_amount';
  return paiseFromRupees(billAmount) == paiseFromRupees(lotCost) ? 'match' : 'mismatch';
}
