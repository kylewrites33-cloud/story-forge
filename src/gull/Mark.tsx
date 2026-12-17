// Gull's bird: a white gull gliding on a sea-blue square, the same drawing as its home-screen icon
// (public/gull/icons, made by scripts/make-gull-icons.mjs from scripts/gull-icon.svg).
export const GULL_SEA = '#2b6f8c';
export const GULL_WINGS = 'M60 262 C128 178 214 166 256 252 C298 166 384 178 452 262 C392 226 318 226 268 300 L256 318 L244 300 C194 226 120 226 60 262 Z';
export const GULL_BEAK = 'M248 304 L264 304 L256 334 Z';

export function GullMark({ size = 32 }: { size?: number }) {
  return (
    <svg class="gull-mark" width={size} height={size} viewBox="0 0 512 512" aria-hidden="true">
      <rect width="512" height="512" rx="112" fill={GULL_SEA} />
      <path d={GULL_WINGS} fill="#ffffff" />
      <path d={GULL_BEAK} fill="#f2b632" />
    </svg>
  );
}
