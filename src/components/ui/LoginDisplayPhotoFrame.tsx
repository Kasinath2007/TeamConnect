interface LoginDisplayPhotoFrameProps {
  src: string
  alt: string
  compact?: boolean
}

/**
 * Displays the full login showcase image inside an exact 16:9 landscape frame
 * using `object-fit: contain` and `object-position: center`, filling any empty
 * space with a subtle blurred backdrop derived from the same image.
 */
export default function LoginDisplayPhotoFrame({
  src,
  alt,
  compact = false,
}: LoginDisplayPhotoFrameProps) {
  return (
    <div
      data-testid="login-display-photo-frame"
      className={`relative w-full aspect-video overflow-hidden border border-white/25 bg-slate-950/50 ${
        compact
          ? 'rounded-xl'
          : 'rounded-3xl shadow-[0_24px_52px_-16px_rgba(3,6,20,0.75)] backdrop-blur-xl'
      }`}
    >
      {/* Subtle blurred backdrop derived from the same image */}
      <img
        src={src}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center scale-110 blur-2xl opacity-50 saturate-125"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-slate-950/35"
      />

      {/* Full uncropped image preserving original aspect ratio */}
      <img
        src={src}
        alt={alt}
        className="relative z-10 block w-full h-full object-contain object-center"
      />
    </div>
  )
}
