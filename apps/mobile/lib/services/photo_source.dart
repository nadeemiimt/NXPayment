import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:image_picker/image_picker.dart';
import '../models/inventory.dart';

/// Camera and file pickers. Tests replace this with a fake.
abstract class PhotoSource {
  Future<PickedBytes?> takePhoto();
  Future<PickedBytes?> uploadPhoto();
  Future<PickedBytes?> uploadBill();
}

class DevicePhotoSource implements PhotoSource {
  DevicePhotoSource({ImagePicker? picker}) : _picker = picker ?? ImagePicker();

  final ImagePicker _picker;

  @override
  Future<PickedBytes?> takePhoto() async {
    try {
      final file = await _picker.pickImage(
        source: ImageSource.camera,
        maxWidth: 1600,
        imageQuality: 82,
      );
      return _fromXFile(file);
    } catch (_) {
      throw PhotoFailure(
        defaultTargetPlatform == TargetPlatform.linux ||
                defaultTargetPlatform == TargetPlatform.windows ||
                defaultTargetPlatform == TargetPlatform.macOS
            ? 'This computer could not open a camera. Upload a photo instead.'
            : 'The camera did not open. Allow camera access, or upload a photo.',
      );
    }
  }

  @override
  Future<PickedBytes?> uploadPhoto() async {
    final file = await _picker.pickImage(
      source: ImageSource.gallery,
      maxWidth: 1600,
      imageQuality: 82,
    );
    return _fromXFile(file);
  }

  @override
  Future<PickedBytes?> uploadBill() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: const ['jpg', 'jpeg', 'png', 'webp', 'gif', 'pdf'],
      withData: true,
    );
    final file = result?.files.single;
    if (file == null) return null;
    final bytes = file.bytes;
    if (bytes == null || bytes.isEmpty) {
      throw PhotoFailure('Could not read that file.');
    }
    if (bytes.length > 2 * 1024 * 1024) {
      throw PhotoFailure('That file is larger than 2 MB.');
    }
    return PickedBytes(
      bytes: bytes,
      mime: sniffMime(bytes, fallback: file.extension == 'pdf' ? 'application/pdf' : null),
      name: file.name,
    );
  }

  Future<PickedBytes?> _fromXFile(XFile? file) async {
    if (file == null) return null;
    final bytes = await file.readAsBytes();
    if (bytes.length > 2 * 1024 * 1024) {
      throw PhotoFailure('That photo is larger than 2 MB. Take it again, or upload a smaller file.');
    }
    return PickedBytes(bytes: bytes, mime: sniffMime(bytes, fallback: 'image/jpeg'), name: file.name);
  }
}

class PhotoFailure implements Exception {
  PhotoFailure(this.message);
  final String message;
  @override
  String toString() => message;
}
