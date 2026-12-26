interface BrandLogoProps {
  compact?: boolean;
}

export function BrandLogo({ compact = false }: BrandLogoProps) {
  return (
    <div className="flex items-center gap-2.5 shrink-0 select-none">
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="cmLogoGrad" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8B5CF6" />
            <stop offset="100%" stopColor="#3B82F6" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="8" fill="url(#cmLogoGrad)" />
        <path
          d="M11 9.5L22.5 16L11 22.5V9.5Z"
          fill="#FFFFFF"
          fillOpacity="0.96"
        />
        <rect x="7" y="12" width="2" height="8" rx="1" fill="#FFFFFF" fillOpacity="0.72" />
      </svg>
      {!compact && (
        <span className="font-display text-[15px] font-bold tracking-tight text-white whitespace-nowrap">
          ChangeMindset <span className="text-violet-400">AI</span>
        </span>
      )}
    </div>
  );
}
