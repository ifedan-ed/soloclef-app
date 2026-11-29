// Pictures attached to a question (plan §2.3 "+ menu"): from Photos or the
// camera, made smaller on the phone first (longest side IMAGE_LONGEST_SIDE
// px, JPEG at IMAGE_JPEG_QUALITY), kept as base64 and sent as `user_images`
// (NewChatUserImagePart: raw base64, no data: prefix), up to the backend's
// MAX_IMAGES a question. Carried from PedsHub Tools' lib/attachments.ts.
// The picker opens only once no sheet shows (the caller's job: ui/sheets).
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";

/** At most this many pictures with one question: 4 (the backend's MAX_NEW_CHAT_IMAGES, the web's MAX_IMAGES). docs/limits.md, "Uploads and images". */
export const MAX_IMAGES = 4;

/** A picture is made at most this wide or tall before it is sent: 1600 px. docs/limits.md, "Uploads and images". */
export const IMAGE_LONGEST_SIDE = 1600;

/** And saved as JPEG at this quality: 0.8 (80%). docs/limits.md, "Uploads and images". */
export const IMAGE_JPEG_QUALITY = 0.8;

/** The backend refuses a picture over this many bytes: 8 MiB (MAX_NEW_CHAT_IMAGE_BYTES). docs/limits.md, "Uploads and images". */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export type UserImage = { media_type: "image/png" | "image/jpeg" | "image/webp"; data: string };

/** A picture ready to send, and shown in the box meanwhile. */
export type Attachment = UserImage & { name: string };

export function bytesOf(a: Pick<UserImage, "data">): number {
  const pad = a.data.endsWith("==") ? 2 : a.data.endsWith("=") ? 1 : 0;
  return (a.data.length * 3) / 4 - pad;
}

export function imageUri(a: UserImage): string {
  return `data:${a.media_type};base64,${a.data}`;
}

/** A data: URL (a saved question's image part) as the payload the server takes; null for anything else. */
export function imageFromDataUrl(dataUrl: string): UserImage | null {
  const m = /^data:(image\/(?:png|jpeg|webp|jpg));base64,([\s\S]+)$/i.exec(dataUrl.trim());
  if (!m) return null;
  let media = m[1].toLowerCase();
  if (media === "image/jpg") media = "image/jpeg";
  if (media !== "image/png" && media !== "image/jpeg" && media !== "image/webp") return null;
  const data = m[2].replace(/\s/g, "");
  return data ? { media_type: media, data } : null;
}

/** The pictures a question sends, each once, at most MAX_IMAGES (the web's extractUserTurnForNewChatApi). */
export function userImagePayloads(images: readonly UserImage[]): UserImage[] {
  const out: UserImage[] = [];
  const seen = new Set<string>();
  for (const img of images) {
    if (seen.has(img.data)) continue;
    seen.add(img.data);
    out.push({ media_type: img.media_type, data: img.data });
    if (out.length >= MAX_IMAGES) break;
  }
  return out;
}

async function shrink(asset: ImagePicker.ImagePickerAsset, n: number): Promise<Attachment> {
  // The size is read from the decoded picture (turned upright already), not from the picker.
  let image = await ImageManipulator.manipulate(asset.uri).renderAsync();
  const longest = Math.max(image.width, image.height);
  if (longest > IMAGE_LONGEST_SIDE) {
    const scale = IMAGE_LONGEST_SIDE / longest;
    image = await ImageManipulator.manipulate(image).resize({ width: Math.round(image.width * scale), height: Math.round(image.height * scale) }).renderAsync();
  }
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: IMAGE_JPEG_QUALITY, base64: true });
  if (!saved.base64) throw new Error("The photo couldn't be read");
  const base = (asset.fileName || "").replace(/\.[a-z0-9]+$/i, "");
  return { data: saved.base64.replace(/^data:[^,]*,/, ""), media_type: "image/jpeg", name: `${base || `photo-${n}`}.jpg` };
}

/** Pictures from Photos or the camera, made ready to send; [] when the person cancels. Throws with a sentence when access is off. */
export async function pickImages(from: "library" | "camera", room: number): Promise<Attachment[]> {
  if (room <= 0) return [];
  let result: ImagePicker.ImagePickerResult;
  if (from === "camera") {
    const allowed = await ImagePicker.requestCameraPermissionsAsync();
    if (!allowed.granted) throw new Error("Camera access is off. Allow it in Settings.");
    result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1 });
  } else {
    result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: room > 1, selectionLimit: room, quality: 1, orderedSelection: true });
  }
  if (result.canceled || !result.assets?.length) return [];
  const out: Attachment[] = [];
  for (const [i, asset] of result.assets.slice(0, room).entries()) out.push(await shrink(asset, i + 1));
  return out;
}

/** Why these can't all go with one question, or null when they can. */
export function overLimit(list: readonly UserImage[]): string | null {
  if (list.length > MAX_IMAGES) return `Up to ${MAX_IMAGES} pictures with one question.`;
  if (list.some((a) => bytesOf(a) > MAX_IMAGE_BYTES)) return "A picture is too large (8 MB each).";
  return null;
}

export const canUseCamera = Platform.OS !== "web";
