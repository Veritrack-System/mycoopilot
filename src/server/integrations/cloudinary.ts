import { v2 as cloudinary } from "cloudinary";

import { cloudinaryConfigured, getServerEnv } from "../env";
import { AppError } from "../lib/errors";

export const IMAGE_FORMATS = ["jpg", "jpeg", "png", "webp", "avif"] as const;

function setup() {
  const env = getServerEnv();
  if (!cloudinaryConfigured(env)) {
    throw new AppError("integration_unavailable", "Image storage isn't set up.");
  }
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME!,
    api_key: env.CLOUDINARY_API_KEY!,
    api_secret: env.CLOUDINARY_API_SECRET!,
    secure: true,
  });
  return env;
}

export function orgFolder(orgId: string): string {
  return `${setup().CLOUDINARY_FOLDER!}/${orgId}/`;
}

/** Everything the browser needs for one upload. The secret never leaves the server. */
export function signUpload(
  publicId: string,
  options?: { transformation?: string },
) {
  const env = setup();
  const params = {
    allowed_formats: IMAGE_FORMATS.join(","),
    overwrite: "false",
    public_id: publicId,
    timestamp: String(Math.round(Date.now() / 1000)),
    transformation: options?.transformation ?? "a_exif/c_limit,w_2400,h_2400",
  };
  const signature = cloudinary.utils.api_sign_request(params, env.CLOUDINARY_API_SECRET!);
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME!}/image/upload`,
    fields: { ...params, api_key: env.CLOUDINARY_API_KEY!, signature },
  };
}

export type StoredImage = {
  publicId: string;
  url: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
};

export async function getStoredImage(publicId: string): Promise<StoredImage | null> {
  setup();
  try {
    const found = await cloudinary.api.resource(publicId, { resource_type: "image", type: "upload" });
    return {
      publicId: found.public_id,
      url: found.secure_url,
      format: found.format,
      bytes: found.bytes,
      width: found.width,
      height: found.height,
    };
  } catch (error) {
    if (isNotFound(error)) return null;
    console.error("Cloudinary lookup failed");
    throw new AppError("integration_unavailable", "Image storage isn't responding. Try again.");
  }
}

export async function deleteStoredImage(publicId: string): Promise<void> {
  setup();
  const result = await cloudinary.uploader.destroy(publicId, { resource_type: "image", invalidate: true });
  if (result.result !== "ok" && result.result !== "not found") {
    throw new AppError("integration_unavailable", "The image couldn't be deleted. Try again.");
  }
}

function isNotFound(error: unknown): boolean {
  const e = error as { http_code?: number; error?: { http_code?: number } };
  return (e?.http_code ?? e?.error?.http_code) === 404;
}
