import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

export function imageStorageConfigured() {
  return Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
}

function assetFolderFor(publicId: string) {
  const separator = publicId.lastIndexOf("/");
  return separator > 0 ? publicId.slice(0, separator) : undefined;
}

export function uploadPrivateImage(buffer: Buffer, publicId: string) {
  return new Promise<{ publicId: string; width?: number; height?: number }>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({
      public_id: publicId,
      // Cloudinary dynamic-folder accounts do not use public_id path segments
      // as Media Library folders unless asset_folder is supplied explicitly.
      asset_folder: assetFolderFor(publicId),
      resource_type: "image",
      type: "authenticated",
      overwrite: false,
      unique_filename: false,
      invalidate: true,
    }, (error, result) => {
      if (error || !result) {
        reject(error ?? new Error("Image storage upload failed"));
        return;
      }
      resolve({ publicId: result.public_id, width: result.width, height: result.height });
    });
    stream.end(buffer);
  });
}

export async function destroyPrivateImage(publicId: string) {
  if (!imageStorageConfigured()) return;
  await cloudinary.uploader.destroy(publicId, { resource_type: "image", type: "authenticated", invalidate: true });
}

export function signedImageUrl(publicId: string, mimeType: string) {
  const format = mimeType === "image/jpeg" ? "jpg" : mimeType.split("/")[1] || "png";
  return cloudinary.url(publicId, {
    resource_type: "image",
    type: "authenticated",
    secure: true,
    sign_url: true,
    format,
  });
}
