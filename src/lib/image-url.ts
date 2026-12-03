const WIDTHS = [480, 960] as const;

/** Inserts sizing into a Cloudinary link. Other links come back unchanged. */
export function sizedImage(url: string, width: (typeof WIDTHS)[number]): string {
  if (!url.startsWith("https://res.cloudinary.com/")) return url;
  return url.replace("/image/upload/", `/image/upload/c_limit,w_${width},f_auto,q_auto/`);
}

export function imageSrcSet(url: string): string | undefined {
  if (!url.startsWith("https://res.cloudinary.com/")) return undefined;
  return WIDTHS.map((width) => `${sizedImage(url, width)} ${width}w`).join(", ");
}
