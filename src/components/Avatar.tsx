import { useState } from 'react';

const GRADIENTS = [
  'from-emerald-600 to-sky-600',
  'from-teal-600 to-blue-600',
  'from-green-700 to-cyan-600',
  'from-sky-600 to-emerald-600',
  'from-cyan-700 to-emerald-700',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase() || 'IN';
}

function pickGradient(seed: string): string {
  let sum = 0;
  for (let i = 0; i < seed.length; i++) sum += seed.charCodeAt(i);
  return GRADIENTS[sum % GRADIENTS.length];
}

export function Avatar({
  name,
  src,
  size = 40,
  online,
  className = '',
}: {
  name: string;
  src?: string;
  size?: number;
  online?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src) && !failed;
  const gradient = pickGradient(name || 'interactive');
  const dotSize = size >= 44 ? 12 : 10;

  return (
    <div
      className={`relative shrink-0 rounded-full select-none ${className}`}
      style={{ width: size, height: size }}
    >
      {showImage ? (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover rounded-full border border-[var(--border-hairline)]"
        />
      ) : (
        <div
          className={`w-full h-full rounded-full bg-gradient-to-br ${gradient} text-white font-display font-semibold flex items-center justify-center`}
          style={{ fontSize: Math.max(11, Math.round(size * 0.36)) }}
          aria-label={name}
        >
          {getInitials(name)}
        </div>
      )}
      {online && (
        <span
          aria-label="Online"
          className="absolute bottom-0 right-0 rounded-full bg-emerald-500 border-2 border-[var(--bg-surface)]"
          style={{ width: dotSize, height: dotSize }}
        />
      )}
    </div>
  );
}
