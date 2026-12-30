import 'package:geolocator/geolocator.dart';

class DeviceFix {
  const DeviceFix({required this.latitude, required this.longitude});

  final double latitude;
  final double longitude;
}

/// Device location for a nearby price check. Tests replace this with a fake.
abstract class LocationSource {
  Future<DeviceFix?> current();
}

class DeviceLocationSource implements LocationSource {
  @override
  Future<DeviceFix?> current() async {
    try {
      final enabled = await Geolocator.isLocationServiceEnabled();
      if (!enabled) return null;
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) {
        return null;
      }
      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.low,
          timeLimit: Duration(seconds: 8),
        ),
      );
      return DeviceFix(latitude: position.latitude, longitude: position.longitude);
    } catch (_) {
      return null;
    }
  }
}
