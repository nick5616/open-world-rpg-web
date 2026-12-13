// The faceted lodestone gem: the title screen's mark and the loading screen's centrepiece.

import { useId } from 'react';

export function LodestoneMark({ width = 74, className }: { width?: number; className?: string }) {
  // useId gives ":r0:"; colons are awkward inside url(#...), so keep only safe characters.
  const id = `lsg${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg className={className} width={width} height={(width * 86) / 74} viewBox="0 0 74 86" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e9f0ff" />
          <stop offset="0.45" stopColor="#8fb0ff" />
          <stop offset="1" stopColor="#5b3fc4" />
        </linearGradient>
      </defs>
      <polygon points="37,2 70,26 60,82 14,82 4,26" fill={`url(#${id})`} opacity="0.95" />
      <polygon points="37,2 70,26 37,38" fill="#ffffff" opacity="0.55" />
      <polygon points="37,2 4,26 37,38" fill="#bfd0ff" opacity="0.5" />
      <polygon points="37,38 70,26 60,82" fill="#2c3f9a" opacity="0.55" />
      <polygon points="37,38 4,26 14,82" fill="#7a63d6" opacity="0.45" />
      <polygon points="37,38 60,82 14,82" fill="#3b2a8f" opacity="0.4" />
    </svg>
  );
}
