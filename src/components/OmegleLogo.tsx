export function OmegleLogo({ className = '' }: { className?: string }) {
  return (
    <div className={`inline-flex items-center gap-2 select-none ${className}`}>
      {/* Iconic Omega blue bubble icon */}
      <svg
        viewBox="0 0 36 36"
        className="h-8 w-8 shrink-0 drop-shadow-sm"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="ogBlueBubble" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#3FA7F3" />
            <stop offset="100%" stopColor="#1A6CB6" />
          </linearGradient>
          <linearGradient id="ogBubbleShine" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* Soft bubble body */}
        <path
          d="M18 2C8.6 2 2 8.4 2 17.5c0 5.4 2.6 9.8 6.8 12.3-.3 2.1-.9 3.5-1.7 4.2 2.7 0 5.8-1.5 7.6-3.1 1.1.2 2.2.3 3.3.3 9.4 0 16-6.4 16-15.5S27.4 2 18 2z"
          fill="url(#ogBlueBubble)"
        />
        {/* Subtle shine curve */}
        <ellipse cx="18" cy="10" rx="10" ry="5" fill="url(#ogBubbleShine)" />
        {/* White Omega character Ω */}
        <text
          x="18"
          y="23"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="18"
          fontWeight="bold"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          Ω
        </text>
      </svg>

      {/* Classic orange lowercase omegle wordmark */}
      <span
        className="font-extrabold tracking-tight text-[#FF7700]"
        style={{
          fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
          fontSize: '28px',
          letterSpacing: '-0.5px',
          lineHeight: '1',
          textShadow: '0 1px 0 rgba(0,0,0,0.04)',
        }}
      >
        omegle
      </span>
    </div>
  );
}
