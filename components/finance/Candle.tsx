'use client';
// One candlestick for recharts' Bar: the bar spans low to high, and the body
// between open and close is placed inside it.
export type CandlePoint = { value: number; open?: number; high?: number; low?: number };
export type CandleProps = { x: number; y: number; width: number; height: number; payload: CandlePoint };

export const CANDLE_UP = '#5fbf86';
export const CANDLE_DOWN = '#e5604f';

export function Candle({ x, y, width, height, payload }: CandleProps) {
  const { open, high, low, value } = payload;
  if (open == null || high == null || low == null) return null;
  const color = value >= open ? CANDLE_UP : CANDLE_DOWN;
  const center = x + width / 2;
  const at = (price: number) => high > low ? y + (high - price) / (high - low) * height : y;
  const top = at(Math.max(open, value));
  const body = Math.max(1, at(Math.min(open, value)) - top);
  const bodyWidth = Math.max(1, Math.min(width, 14));
  return <g>
    <line x1={center} x2={center} y1={y} y2={y + height} stroke={color} strokeWidth={1} />
    <rect x={center - bodyWidth / 2} y={top} width={bodyWidth} height={body} rx={bodyWidth > 4 ? 1 : 0} fill={color} />
  </g>;
}
