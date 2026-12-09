import { v2 as cloudinary } from "cloudinary";

type ImageGenerationResult = {
  buffer: Buffer;
  mimeType: string;
};

type GeneratedImageOptions = {
  prompt: string;
  userId: string;
  chatId: string;
  requestId: string;
  signal?: AbortSignal;
};

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

function imageError(code: string, message: string, status?: number, cause?: unknown) {
  const error = new Error(message);
  Object.assign(error, { code, ...(status ? { status } : {}), ...(cause ? { cause } : {}) });
  return error;
}

function configuredForGeneration() {
  return Boolean(process.env.GOOGLE_API_KEY);
}

function configuredForStorage() {
  return Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
}

function imageFormat(mimeType: string) {
  if (mimeType === "image/jpeg") return "jpg";
  if (mimeType === "image/webp") return "webp";
  return "png";
}

function assetFolderFor(publicId: string) {
  const separator = publicId.lastIndexOf("/");
  return separator > 0 ? publicId.slice(0, separator) : undefined;
}

async function generateImage(prompt: string, signal?: AbortSignal): Promise<ImageGenerationResult> {
  if (!configuredForGeneration()) {
    throw imageError("image_generation_configuration", "Image generation is not configured. Add GOOGLE_API_KEY to the agent service.", 503);
  }

  const model = process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
  let response: Response;
  try {
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GOOGLE_API_KEY!,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
      }),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw imageError("image_generation_unavailable", "The image generation service could not be reached. Please try again shortly.", 503, error);
  }

  const payload = await response.json().catch(() => null) as Record<string, any> | null;
  if (!response.ok) {
    const providerError = payload?.error;
    const providerCode = typeof providerError?.status === "string" ? providerError.status : undefined;
    const message = typeof providerError?.message === "string" ? providerError.message : "Google image generation failed.";
    if (response.status === 401 || response.status === 403 || response.status === 404) {
      throw imageError("image_generation_configuration", "Google image generation is not available for this API key or model.", response.status, providerError);
    }
    if (response.status === 402 || response.status === 429 || providerCode === "RESOURCE_EXHAUSTED") {
      throw imageError("image_generation_quota", "Image generation credits or quota have been exhausted. Try again later or contact the app administrator.", response.status, providerError);
    }
    throw imageError("image_generation_unavailable", message, response.status, providerError);
  }

  return extractGeneratedImage(payload);
}

function uploadImage(buffer: Buffer, mimeType: string, publicId: string) {
  return new Promise<{ publicId: string }>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({
      public_id: publicId,
      asset_folder: assetFolderFor(publicId),
      resource_type: "image",
      type: "authenticated",
      format: imageFormat(mimeType),
      overwrite: false,
      unique_filename: false,
      invalidate: true,
    }, (error, result) => {
      if (error || !result) {
        reject(error ?? new Error("Image storage upload failed"));
        return;
      }
      resolve({ publicId: result.public_id });
    });
    stream.end(buffer);
  });
}

export function extractGeneratedImage(payload: unknown): ImageGenerationResult {
  const body = payload && typeof payload === "object" ? payload as Record<string, any> : {};
  const parts = Array.isArray(body.candidates)
    ? body.candidates.flatMap((candidate: any) => candidate?.content?.parts ?? [])
    : [];
  const imagePart = parts.find((part: any) => typeof part?.inlineData?.data === "string");
  if (!imagePart?.inlineData?.data) {
    throw imageError("image_generation_empty", "Google returned no image for this prompt. Try describing the scene in more detail.", 502);
  }
  const mimeType = typeof imagePart.inlineData.mimeType === "string" && imagePart.inlineData.mimeType.startsWith("image/")
    ? imagePart.inlineData.mimeType
    : "image/png";
  return { buffer: Buffer.from(imagePart.inlineData.data, "base64"), mimeType };
}

function signedImageUrl(publicId: string, mimeType: string) {
  return cloudinary.url(publicId, {
    resource_type: "image",
    type: "authenticated",
    secure: true,
    sign_url: true,
    format: imageFormat(mimeType),
  });
}

export async function generateAndStoreImage(options: GeneratedImageOptions) {
  if (!configuredForStorage()) {
    throw imageError("image_storage_configuration", "Image storage is not configured. Add Cloudinary settings to the agent service.", 503);
  }
  const generated = await generateImage(options.prompt, options.signal);
  const publicId = `chatGPT/generated/${options.userId}/${options.chatId}/${options.requestId}`;
  try {
    const uploaded = await uploadImage(generated.buffer, generated.mimeType, publicId);
    return signedImageUrl(uploaded.publicId, generated.mimeType);
  } catch (error) {
    throw imageError("image_storage_unavailable", "The image was generated but could not be saved. Please try again.", 503, error);
  }
}
