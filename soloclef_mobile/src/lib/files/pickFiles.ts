// The system's pickers: Files (many at once; on iOS the multiple-file
// picker, on Android the documents UI), Photos (images and videos, many at
// once) and the camera. Each opens only once no sheet shows
// (sheets.whenClear: the one-modal rule, plan §3.6), and hands back
// PickedFiles with a copy in the app's cache, so an upload can read them
// later, after a restart too (lib/uploads/uploadQueue.ts).
//
// Cancelling gives an empty list, never an error.
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";

import { sheets } from "../../ui/sheets/sheetQueue";
import { makePicked, type PickedFile } from "./picked";

/** Runs `open` once no sheet is on screen, and hands its result back. */
function whenClear<T>(open: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    sheets.whenClear(() => {
      open().then(resolve, reject);
    });
  });
}

/** Files, from the Files app (iOS) or the documents UI (Android). `types`: MIME types to offer; any by default. */
export function pickDocuments(types: string[] = ["*/*"]): Promise<PickedFile[]> {
  return whenClear(async () => {
    const picked = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true, type: types });
    if (picked.canceled) return [];
    return picked.assets.map((asset) =>
      makePicked({ name: asset.name, size: asset.size, mimeType: asset.mimeType, uri: asset.file ? URL.createObjectURL(asset.file) : asset.uri, cached: !asset.file }),
    );
  });
}

/**
 * Whether Photos access is asked for before the picker opens. iPhone: yes,
 * as always. Android: no. There launchImageLibraryAsync opens the system
 * Photo Picker, which hands back only what the person chooses and needs no
 * permission, and the app does not hold the photo and video permissions
 * (READ_MEDIA_IMAGES, READ_MEDIA_VIDEO and the rest are in app.json's
 * android.blockedPermissions, as Google Play requires of apps the Photo
 * Picker serves). A request for a permission the app does not hold is
 * always refused, so asking would only keep the picker from opening.
 */
export function asksPhotosPermission(os: typeof Platform.OS = Platform.OS): boolean {
  return os !== "android";
}

/** Pictures and videos from Photos. Permission is asked by the picker itself. */
export function pickPhotos(): Promise<PickedFile[]> {
  return whenClear(async () => {
    if (asksPhotosPermission()) {
      const granted = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!granted.granted && !granted.canAskAgain) return [];
    }
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images", "videos"], allowsMultipleSelection: true, selectionLimit: 0, quality: 1 });
    if (picked.canceled) return [];
    return picked.assets.map((asset, i) => makePicked({ name: asset.fileName || `photo-${i + 1}.jpg`, size: asset.fileSize, mimeType: asset.mimeType, uri: asset.uri, cached: true }));
  });
}

/** One photo, taken now. */
export function takePhoto(): Promise<PickedFile[]> {
  return whenClear(async () => {
    const granted = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted.granted) return [];
    const picked = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.9 });
    if (picked.canceled) return [];
    return picked.assets.map((asset) => makePicked({ name: asset.fileName || `photo-${Date.now()}.jpg`, size: asset.fileSize, mimeType: asset.mimeType, uri: asset.uri, cached: true }));
  });
}
