import { useState } from 'react';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'sm' | 'md' | 'lg';
  blur?: boolean;
}

const SIZE_CLASSES = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-base',
};

export function Avatar({ src, name, size = 'md', blur = false }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  if (!src || failed) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} rounded-lg bg-slate-200 text-slate-700 font-semibold flex items-center justify-center shrink-0 select-none overflow-hidden`}
        aria-label={name}
      >
        <span className={blur ? 'blur-[4px]' : undefined}>{initials || 'CW'}</span>
      </div>
    );
  }

  if (blur) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} rounded-lg overflow-hidden bg-slate-100 shrink-0`}
      >
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover blur-[5px] scale-110 select-none"
        />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${SIZE_CLASSES[size]} rounded-lg object-cover bg-slate-100 shrink-0`}
    />
  );
}
