"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ImageOff } from "lucide-react";

export default function ImagePreview({ src, alt, className, eager = false, fallbackSrc, fallbackContent }: {
  src: string; alt: string; className: string; eager?: boolean; fallbackSrc?: string | null; fallbackContent?: ReactNode;
}) {
  const [fallbackFor, setFallbackFor] = useState<string | null>(null);
  const [loadState, setLoadState] = useState<{ src: string; state: "pending" | "loaded" | "failed" }>({ src, state: "pending" });
  const imageRef = useRef<HTMLImageElement>(null);
  const activeSrc = fallbackFor === src && fallbackSrc ? fallbackSrc : src;
  const state = loadState.src === activeSrc ? loadState.state : "pending";

  useEffect(() => {
    const image = imageRef.current;
    if (state !== "pending" || !image || !image.complete || image.naturalWidth === 0) return;
    setLoadState({ src: activeSrc, state: "loaded" });
  }, [activeSrc, state]);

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
      {state === "pending" && <span aria-hidden="true" className="absolute inset-0 bg-current opacity-10 animate-pulse" />}
      {state === "failed" ? (fallbackContent ?? <ImageOff size={16} aria-label="Image unavailable" />)
        : /* eslint-disable-next-line @next/next/no-img-element */
        <img key={activeSrc} src={activeSrc} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async"
          ref={imageRef}
          onLoad={() => setLoadState({ src: activeSrc, state: "loaded" })} onError={handleError}
          className={`size-full object-cover ${state === "loaded" ? "" : "opacity-0"}`} />}
    </span>
  );
}
