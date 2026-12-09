import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

const MAX_PROFILE_IMAGE_BYTES = 5 * 1024 * 1024;

export function imageStorageConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME
      && process.env.CLOUDINARY_API_KEY
      && process.env.CLOUDINARY_API_SECRET,
  );
}

export function profilePictureStorageKey(userId: string) {
  const root = (process.env.CLOUDINARY_ROOT || "chatGPT").replace(/^\/+|\/+$/g, "");
  // Keep one deterministic private asset per user for provider-avatar fallback.
  return `${root}/pic/${userId}`;
}

export function signedProfilePictureUrl(publicId: string) {
  if (!imageStorageConfigured()) return null;
  return cloudinary.url(publicId, {
    resource_type: "image",
    type: "authenticated",
    secure: true,
    sign_url: true,
    format: "jpg",
  });
}

function assetFolderFor(publicId: string) {
  const separator = publicId.lastIndexOf("/");
  return separator > 0 ? publicId.slice(0, separator) : undefined;
}

/**
 * Copies the provider avatar into our private Cloudinary storage. This is
 * intentionally best-effort: a login must still succeed if the backup is
 * temporarily unavailable.
 */
export async function uploadProfilePicture(sourceUrl: string, userId: string) {
  if (!imageStorageConfigured()) return null;

  const response = await fetch(sourceUrl, {
    headers: { Accept: "image/*" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Profile image request failed (${response.status})`);
  const contentType = response.headers.get("content-type")?.split(";", 1)[0] ?? "";
  if (!contentType.startsWith("image/")) throw new Error("Profile image response is not an image");
  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_PROFILE_IMAGE_BYTES) {
    throw new Error("Profile image is larger than 5 MB");
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_PROFILE_IMAGE_BYTES) throw new Error("Profile image is larger than 5 MB");

  const publicId = profilePictureStorageKey(userId);
  return new Promise<string>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({
      public_id: publicId,
      // Keep the Media Library folder aligned with the public ID path on
      // Cloudinary environments using dynamic folders.
      asset_folder: assetFolderFor(publicId),
      resource_type: "image",
      type: "authenticated",
      overwrite: false,
      unique_filename: false,
      invalidate: true,
    }, (error, result) => {
      // A concurrent login may have created the same deterministic asset.
      // Treat that case as success so the database can still remember its key.
      if (error) {
        const message = typeof error === "object" && error && "message" in error
          ? String((error as { message?: unknown }).message)
          : "";
        if (/already exists/i.test(message)) {
          resolve(publicId);
          return;
        }
        reject(error);
        return;
      }
      resolve(result?.public_id ?? publicId);
    });
    stream.end(buffer);
  });
}

export default cloudinary;
