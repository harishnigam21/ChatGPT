"use client";

import { useState } from "react";
import { ImageOff } from "lucide-react";

export default function ImagePreview({ src, alt, className, eager = false }: {
  src: string; alt: string; className: string; eager?: boolean;
}) {
  const [state, setState] = useState<"pending" | "loaded" | "failed">("pending");
  return (
    <span className={`relative grid place-items-center overflow-hidden bg-bgsec ${className}`}>
      {state === "pending" && <span aria-hidden="true" className="absolute inset-0 bg-white/10 motion-safe:animate-pulse" />}
      {state === "failed" ? <ImageOff size={16} aria-label="Image unavailable" />
        : /* eslint-disable-next-line @next/next/no-img-element */
        <img ref={(image) => {
          if (image?.complete && image.currentSrc) setState(image.naturalWidth ? "loaded" : "failed");
        }} src={src} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async"
          onLoad={() => setState("loaded")} onError={() => setState("failed")}
          className={`size-full object-cover ${state === "loaded" ? "" : "opacity-0"}`} />}
    </span>
  );
}
