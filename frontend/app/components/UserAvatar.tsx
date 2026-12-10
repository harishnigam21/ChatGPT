"use client";

import ImagePreview from "./ImagePreview";
import type { User } from "../redux/slices/User";

const avatarColors = [
  "#2563eb", "#7c3aed", "#c026d3", "#db2777", "#e11d48",
  "#ea580c", "#ca8a04", "#16a34a", "#0d9488", "#0891b2",
];

function avatarColor(user: User) {
  const seed = `${user._id}:${user.firstName}:${user.lastName ?? ""}`;
  let hash = 0;
  for (const character of seed) hash = (hash * 31 + character.charCodeAt(0)) | 0;
  return avatarColors[Math.abs(hash) % avatarColors.length];
}

function avatarInitial(user: User) {
  return (user.firstName?.trim()?.[0] ?? user.lastName?.trim()?.[0] ?? "?").toUpperCase();
}

export default function UserAvatar({ user, className = "size-6", eager = false }: {
  user: User;
  className?: string;
  eager?: boolean;
}) {
  const initial = avatarInitial(user);
  const backgroundColor = avatarColor(user);
  const fallback = (
    <span aria-hidden="true" className="grid size-full place-items-center rounded-full text-[0.7em] font-semibold text-white" style={{ backgroundColor }}>
      {initial}
    </span>
  );
  const image = user.pic || user.picFallback;

  if (!image) return <span aria-hidden="true" className={`grid place-items-center overflow-hidden rounded-full font-semibold text-white ${className}`} style={{ backgroundColor }}>{initial}</span>;

  return <ImagePreview src={image} fallbackSrc={user.pic ? user.picFallback : undefined} fallbackContent={fallback} alt="" eager={eager} className={`${className} rounded-full`} />;
}
