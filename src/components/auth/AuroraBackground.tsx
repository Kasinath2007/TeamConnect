/**
 * Full-screen animated Aurora Borealis + snowy mountain backdrop for the Login page.
 * Pure CSS gradients + lightweight inline SVG mountains (no heavy video/image assets).
 * Respects prefers-reduced-motion via .aurora-* rules in index.css.
 */
export default function AuroraBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[linear-gradient(180deg,#030714_0%,#061029_42%,#091b3a_72%,#050b1d_100%)]"
    >
      {/* Subtle Arctic Starfield */}
      <div className="aurora-stars absolute inset-0 opacity-75" />

      {/* Atmospheric Horizon Glow */}
      <div
        className="absolute inset-x-0 bottom-[20%] h-[42vh] opacity-65"
        style={{
          background:
            'radial-gradient(ellipse 85% 60% at 50% 80%, rgba(34, 211, 238, 0.22) 0%, rgba(139, 92, 246, 0.16) 45%, transparent 78%)',
        }}
      />

      {/* Flowing Northern Lights Curtains */}
      <div className="aurora-stage absolute inset-x-[-15%] -top-[18%] h-[78vh] overflow-hidden">
        {/* Curtain 1: Cyan -> Teal -> Soft White */}
        <div
          className="aurora-curtain aurora-curtain-a absolute -top-[10%] left-[4%] h-[68vh] w-[72vw] rounded-full blur-[72px] mix-blend-screen"
          style={{
            background:
              'conic-gradient(from 195deg at 50% 60%, transparent 0deg, rgba(34, 211, 238, 0.48) 55deg, rgba(45, 212, 191, 0.56) 115deg, rgba(248, 250, 252, 0.32) 155deg, rgba(56, 189, 248, 0.34) 210deg, transparent 275deg)',
          }}
        />

        {/* Curtain 2: Violet -> Purple -> Pink */}
        <div
          className="aurora-curtain aurora-curtain-b absolute -top-[4%] right-[2%] h-[64vh] w-[68vw] rounded-full blur-[80px] mix-blend-screen"
          style={{
            background:
              'conic-gradient(from 140deg at 45% 55%, transparent 0deg, rgba(139, 92, 246, 0.48) 50deg, rgba(168, 85, 247, 0.52) 110deg, rgba(236, 72, 153, 0.42) 170deg, rgba(56, 189, 248, 0.25) 230deg, transparent 290deg)',
          }}
        />

        {/* Curtain 3: Vertical Ribbon Shimmer */}
        <div
          className="aurora-curtain aurora-curtain-c absolute top-[6%] left-[22%] h-[52vh] w-[58vw] rounded-full blur-[60px] mix-blend-screen"
          style={{
            background:
              'linear-gradient(115deg, transparent 8%, rgba(45, 212, 191, 0.38) 28%, rgba(248, 250, 252, 0.28) 46%, rgba(59, 130, 246, 0.42) 64%, rgba(236, 72, 153, 0.34) 82%, transparent 95%)',
          }}
        />
      </div>

      {/* Snowy Mountain Silhouette Across Lower-Middle Horizon */}
      <svg
        viewBox="0 0 1440 460"
        preserveAspectRatio="none"
        className="absolute inset-x-0 bottom-0 h-[36vh] sm:h-[42vh] lg:h-[46vh] w-full"
      >
        <defs>
          <linearGradient id="auroraMountainFar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1e3a5f" stopOpacity="0.58" />
            <stop offset="100%" stopColor="#071026" stopOpacity="0.92" />
          </linearGradient>
          <linearGradient id="auroraMountainMid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#132544" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#050b1c" stopOpacity="0.98" />
          </linearGradient>
          <linearGradient id="auroraMountainFront" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0c1733" />
            <stop offset="100%" stopColor="#030714" />
          </linearGradient>
          <linearGradient id="auroraSnowCap" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f8fafc" stopOpacity="0.72" />
            <stop offset="55%" stopColor="#bae6fd" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#ddd6fe" stopOpacity="0.16" />
          </linearGradient>
          <linearGradient id="auroraMist" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0" />
            <stop offset="55%" stopColor="#38bdf8" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#030714" stopOpacity="0.85" />
          </linearGradient>
        </defs>

        {/* Distant Misty Peaks */}
        <path
          d="M0,260 L110,175 L235,230 L390,130 L545,220 L700,145 L875,235 L1035,120 L1200,210 L1335,155 L1440,215 L1440,460 L0,460 Z"
          fill="url(#auroraMountainFar)"
        />

        {/* Mid Alpine Ridge */}
        <path
          d="M0,305 L165,200 L315,270 L485,170 L660,275 L825,175 L995,265 L1165,180 L1320,255 L1440,205 L1440,460 L0,460 Z"
          fill="url(#auroraMountainMid)"
        />

        {/* Snow-Capped Highlights on Mid Peaks */}
        <path
          d="M165,200 L210,224 L182,226 L160,218 L138,225 Z
             M485,170 L534,199 L504,198 L482,188 L452,202 Z
             M825,175 L874,204 L843,200 L822,191 L790,206 Z
             M1165,180 L1212,208 L1182,205 L1161,196 L1132,209 Z"
          fill="url(#auroraSnowCap)"
        />

        {/* Foreground Silhouette Ridge */}
        <path
          d="M0,340 L140,275 L290,335 L440,255 L615,345 L775,260 L955,340 L1120,255 L1295,335 L1440,275 L1440,460 L0,460 Z"
          fill="url(#auroraMountainFront)"
        />

        {/* Foreground Snow-Lit Edges */}
        <path
          d="M140,275 L182,295 L154,296 L122,290 Z
             M440,255 L488,280 L458,281 L420,274 Z
             M775,260 L824,284 L793,284 L755,278 Z
             M1120,255 L1169,280 L1138,281 L1100,274 Z"
          fill="url(#auroraSnowCap)"
          opacity="0.7"
        />

        {/* Lower Atmospheric Mist */}
        <rect x="0" y="250" width="1440" height="210" fill="url(#auroraMist)" />
      </svg>

      {/* Subtle Vignette for Form Readability */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, transparent 25%, rgba(3, 7, 20, 0.56) 100%)',
        }}
      />
    </div>
  )
}
