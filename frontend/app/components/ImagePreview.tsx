"use client";

import { useState } from "react";
import { ImageOff } from "lucide-react";

export default function ImagePreview({ src, alt, className, eager = false, fallbackSrc }: {
  src: string; alt: string; className: string; eager?: boolean; fallbackSrc?: string | null;
}) {
  const [fallbackFor, setFallbackFor] = useState<string | null>(null);
  const [loadState, setLoadState] = useState<{ src: string; state: "pending" | "loaded" | "failed" }>({ src, state: "pending" });
  const activeSrc = fallbackFor === src && fallbackSrc ? fallbackSrc : src;
  const state = loadState.src === activeSrc ? loadState.state : "pending";

  function handleError() {
    if (fallbackSrc && activeSrc === src) {
      setFallbackFor(src);
      setLoadState({ src: fallbackSrc, state: "pending" });
      return;
    }
    setLoadState({ src: activeSrc, state: "failed" });
  }

  return (
    <span className={`relative grid place-items-center overflow-hidden bg-bgsec ${className}`}>
      {state === "pending" && <span aria-hidden="true" className="absolute inset-0 bg-white/10 motion-safe:animate-pulse" />}
      {state === "failed" ? <ImageOff size={16} aria-label="Image unavailable" />
        : /* eslint-disable-next-line @next/next/no-img-element */
        <img key={activeSrc} src={activeSrc} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async"
          onLoad={() => setLoadState({ src: activeSrc, state: "loaded" })} onError={handleError}
          className={`size-full object-cover ${state === "loaded" ? "" : "opacity-0"}`} />}
    </span>
  );
}
