export function Logo({
  size = 32,
  showWordmark = true,
  className = '',
}: {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}) {
  return (
    <div className={`inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="interactiveMarkGrad" x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--accent-green)" />
            <stop offset="100%" stopColor="var(--accent-blue)" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="32" height="32" rx="10" fill="url(#interactiveMarkGrad)" />
        <path
          d="M10.5 14.5C10.5 12.29 12.29 10.5 14.5 10.5H21.5C23.71 10.5 25.5 12.29 25.5 14.5V19.5C25.5 21.71 23.71 23.5 21.5 23.5H16.2L11.5 26.8V23.1C10.87 22.25 10.5 21.18 10.5 20V14.5Z"
          fill="white"
          fillOpacity="0.96"
        />
        <path
          d="M14.75 17C14.75 15.2 16.2 13.75 18 13.75C19.8 13.75 21.25 15.2 21.25 17"
          stroke="url(#interactiveMarkGrad)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="18" cy="18.25" r="1.65" fill="url(#interactiveMarkGrad)" />
      </svg>
      {showWordmark && (
        <span className="font-display text-[19px] font-bold tracking-[-0.03em] text-[var(--text-primary)] whitespace-nowrap shrink-0">
          interactive
        </span>
      )}
    </div>
  );
}
