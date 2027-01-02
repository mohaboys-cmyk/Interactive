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
      <img
        src="/assets/aistudio/339374AF-CD69-4A85-9D22-A23F625A8F8E_86657989.jpeg"
        alt="interactive logo"
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-xl bg-white object-cover ring-1 ring-emerald-500/20 shadow-[0_3px_10px_-2px_rgba(5,150,105,0.28)]"
      />
      {showWordmark && (
        <span className="font-display text-[19px] font-bold tracking-[-0.03em] text-[var(--text-primary)] whitespace-nowrap shrink-0">
          interactive
        </span>
      )}
    </div>
  );
}
