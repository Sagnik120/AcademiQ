import { assetUrl } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Built-in avatars: abstract characters drawn from a few shapes, stored as "preset:<id>". */
export const AVATARS = [
  { id: "fern", bg: "#d2ecdf", skin: "#f3c9a5", hair: "#0c5a3f", shirt: "#1a8a61", style: "bob" },
  { id: "amber", bg: "#fdedc0", skin: "#e0a67c", hair: "#3b2a1a", shirt: "#eda91c", style: "short" },
  { id: "coral", bg: "#fbdcd9", skin: "#f6d3b8", hair: "#a82f29", shirt: "#d9463e", style: "bun" },
  { id: "sky", bg: "#d9e7fb", skin: "#c68b5e", hair: "#16233d", shirt: "#2f6fd0", style: "curly" },
  { id: "moss", bg: "#e0e7e2", skin: "#8d5a3b", hair: "#0e1f19", shirt: "#41534b", style: "short" },
  { id: "honey", bg: "#fff8e6", skin: "#f3c9a5", hair: "#a06a08", shirt: "#0c5a3f", style: "bob" },
  { id: "plum", bg: "#ece4f6", skin: "#e0a67c", hair: "#4a2c6b", shirt: "#7b4fb0", style: "bun" },
  { id: "slate", bg: "#dfe6ee", skin: "#f6d3b8", hair: "#2b3a4a", shirt: "#52708f", style: "curly" },
] as const;

export type AvatarPreset = (typeof AVATARS)[number];

export function AvatarGlyph({ preset, className }: { preset: AvatarPreset; className?: string }) {
  const { bg, skin, hair, shirt, style } = preset;
  return (
    <svg viewBox="0 0 80 80" className={className} aria-hidden>
      <rect width="80" height="80" fill={bg} />
      <path d="M12 80c1-17 13-25 28-25s27 8 28 25Z" fill={shirt} />
      <rect x="34" y="46" width="12" height="12" rx="5" fill={skin} />
      {style === "bob" && <path d="M19 40c-2-21 9-30 21-30s23 9 21 30c0 6-3 9-6 9H25c-3 0-6-3-6-9Z" fill={hair} />}
      {style === "bun" && <circle cx="40" cy="11" r="8" fill={hair} />}
      {style === "curly" && (
        <g fill={hair}>
          <circle cx="24" cy="26" r="9" /><circle cx="34" cy="17" r="10" /><circle cx="47" cy="17" r="10" /><circle cx="57" cy="26" r="9" />
        </g>
      )}
      <ellipse cx="40" cy="36" rx="15.5" ry="17" fill={skin} />
      {style !== "curly" && <path d="M24 33c0-12 7-18 16-18s16 6 16 18c-5-2-9-6-11-10-4 5-12 9-21 10Z" fill={hair} />}
      {style === "curly" && <path d="M25 30c2-8 8-12 15-12s13 4 15 12c-6 0-11-2-15-5-4 3-9 5-15 5Z" fill={hair} />}
      <circle cx="34" cy="38" r="1.9" fill="#0e1f19" />
      <circle cx="46" cy="38" r="1.9" fill="#0e1f19" />
      <path d="M35 45.5c3 2.6 7 2.6 10 0" fill="none" stroke="#0e1f19" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function presetOf(url: string | null | undefined) {
  if (!url?.startsWith("preset:")) return null;
  return AVATARS.find((a) => a.id === url.slice(7)) ?? null;
}

/** Deterministic fallback so everyone without a picture still gets a distinct avatar. */
function fallbackPreset(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATARS[h % AVATARS.length];
}

export function Avatar({
  url, name = "", size = 40, className, rounded = "rounded-full",
}: { url?: string | null; name?: string; size?: number; className?: string; rounded?: string }) {
  const preset = presetOf(url);
  const photo = !preset && url ? assetUrl(url) : null;
  return (
    <span
      className={cn("relative inline-block shrink-0 overflow-hidden bg-surface-3 ring-1 ring-ink/5", rounded, className)}
      style={{ width: size, height: size }}
      title={name || undefined}
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt={name ? `${name}'s photo` : ""} className="h-full w-full object-cover" />
      ) : (
        <AvatarGlyph preset={preset ?? fallbackPreset(name || "academiq")} className="h-full w-full" />
      )}
    </span>
  );
}
