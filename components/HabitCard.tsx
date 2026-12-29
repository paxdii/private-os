'use client';
import { useReducedMotion } from 'motion/react';
import { useRef } from 'react';
import type { HabitDef } from '@/lib/habits';
import { HabitIcon } from './HabitIcon';
import { IconCheck, IconFlame, IconMinus, IconPlus } from './icons';

type Props = {
  habit: HabitDef;
  done: boolean;
  count?: number;
  streak?: number;
  onToggle?: () => void;
  onIncrement?: (delta: number) => void;
  /** Habit is paused for this month — inert, and worth no XP either way. */
  paused?: boolean;
};

/** One habit as a pressable row. A checkbox habit is one big button, a counter has minus and plus. */
export function HabitCard({ habit, done, count = 0, streak = 0, onToggle, onIncrement, paused }: Props) {
  const isCounter = habit.notionType === 'counter';
  const reached = !paused && (isCounter ? count >= habit.target : done);
  const lit = !paused && (isCounter ? count > 0 : done);
  const disc = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();

  async function toggle() {
    onToggle?.();
    if (done || reduced || !disc.current) return;
    const rect = disc.current.getBoundingClientRect();
    const { default: confetti } = await import('canvas-confetti');
    void confetti({
      particleCount: 12, spread: 30, startVelocity: 22, gravity: 1.2, ticks: 80, scalar: 0.7,
      origin: { x: (rect.left + rect.width / 2) / window.innerWidth, y: (rect.top + rect.height / 2) / window.innerHeight },
      colors: [habit.color, '#f5f2f0'],
      disableForReducedMotion: true,
    });
  }

  const body = (
    <>
      <span
        className="grid h-11 w-11 shrink-0 place-items-center rounded-well"
        // The icon well is the only place a habit's category colour shows.
        style={{ background: lit ? habit.bg : 'var(--bg-2)', boxShadow: 'var(--well)', transition: 'background 300ms var(--ease)' }}
        aria-hidden
      >
        <HabitIcon iconKey={habit.iconKey} size={20} color={lit ? habit.color : 'var(--fg-3)'} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="tile__name block truncate">{habit.label}</span>
        <span className="tile__sub block truncate">
          {paused ? 'Diesen Monat pausiert' : isCounter ? `${count} von ${habit.target} diese Woche` : habit.description}
        </span>
      </span>
      {!paused && streak > 1 && (
        // Muted until today is ticked: the run is still alive, nothing is lost yet.
        <span className="flex shrink-0 items-center gap-1 text-[13px] font-semibold tabular-nums" style={{ color: done ? 'var(--sage-2)' : 'var(--fg-3)' }} title={`${streak} Tage in Folge`}>
          <IconFlame size={14} />{streak}<span className="sr-only"> Tage in Folge</span>
        </span>
      )}
    </>
  );

  if (isCounter) {
    return (
      <div className={`tile ${reached ? 'is-on' : ''}`} style={paused ? { opacity: 0.55 } : undefined}>
        {body}
        {!paused && (
          <span className="flex shrink-0 items-center gap-1">
            <StepButton label={`${habit.label}: einmal weniger`} onClick={() => onIncrement?.(-1)} disabled={count === 0}><IconMinus size={16} /></StepButton>
            <StepButton label={`${habit.label}: einmal mehr`} onClick={() => onIncrement?.(1)}><IconPlus size={16} /></StepButton>
          </span>
        )}
      </div>
    );
  }

  return (
    <button type="button" className={`tile ${reached ? 'is-on' : ''}`} onClick={toggle} disabled={paused} aria-pressed={done} style={paused ? { opacity: 0.55 } : undefined}>
      {body}
      {!paused && <span ref={disc} className={`disc ${done ? 'is-on' : ''}`} aria-hidden>{done && <IconCheck size={16} strokeWidth={3} className="check-pop" />}</span>}
    </button>
  );
}

function StepButton({ children, onClick, disabled, label }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; label: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label}
      className="grid h-11 w-11 place-items-center rounded-full text-secondary transition active:scale-95 disabled:opacity-30"
      style={{ background: 'var(--bg-2)', boxShadow: 'var(--well)' }}
    >{children}</button>
  );
}
