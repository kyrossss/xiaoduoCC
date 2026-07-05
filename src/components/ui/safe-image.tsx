import { useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallback?: ReactNode;
}

export function SafeImage({ src, alt, className, fallback }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return fallback ?? null;
  }

  return (
    <img
      src={src}
      alt={alt}
      className={cn("block select-none object-cover", className)}
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}

