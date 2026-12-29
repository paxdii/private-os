'use client';

/** A value as an arc. The number stands there from the first frame: counting up
 *  from zero would show a wrong figure exactly when someone takes a quick look. */
export function Ring({ value, size = 120, stroke = 10, color = '#7ba888', trackColor = '#2a272b', label, sublabel }: {
  value: number; // 0..1
  size?: number;
  stroke?: number;
  color?: string;
  trackColor?: string;
  label: string;
  sublabel?: string;
}) {
  const v = Math.max(0, Math.min(1, value || 0));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const circle = { cx: size / 2, cy: size / 2, r, fill: 'none', strokeWidth: stroke };
  return (
    <div className="ring-gauge relative w-full min-w-0" style={{ maxWidth: size, aspectRatio: '1' }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90" aria-hidden>
        <circle {...circle} stroke={trackColor} />
        {v > 0 && (
          <circle
            {...circle} stroke={color} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)}
            className="transition-[stroke-dashoffset] duration-500 motion-reduce:transition-none"
          />
        )}
      </svg>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="ring-gauge__value num font-semibold leading-none">{label}</div>
          {sublabel && <div className="ring-gauge__label mt-1 text-[11px] text-secondary">{sublabel}</div>}
        </div>
      </div>
    </div>
  );
}
