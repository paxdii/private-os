'use client';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { appToday } from '@/lib/date';
import { xpLabel } from '@/lib/xp';
import { loadXP, useXP, type XPEntry, type XPState } from '@/lib/xpClient';
import { IconClose } from './icons';

// Progress accent — sage, the one Tactile accent that means "forward".
const BRAND_GRADIENT = 'linear-gradient(90deg, #7ba888 0%, #9dc4a8 100%)';
const OPEN_EVENT = 'xp:open';

const number = new Intl.NumberFormat('de-AT');
const percent = (state: XPState) => Math.min(100, (state.progressXP / Math.max(1, state.neededXP)) * 100);

/** The dock in the corner of the desktop. It also owns the level sheet and the celebrations for every screen size. */
export function XPBar() {
  const state = useXP();
  const [levelUp, setLevelUp] = useState<number | null>(null);
  const [perfectDay, setPerfectDay] = useState(false);
  const [open, setOpen] = useState(false);
  const previousLevel = useRef<number | null>(null);
  const reduced = useReducedMotion();

  const level = state?.level;
  useEffect(() => {
    if (level == null) return;
    const before = previousLevel.current;
    previousLevel.current = level;
    if (before == null || level <= before) return;
    void triggerLevelUp(reduced);
    setLevelUp(level);
    const id = window.setTimeout(() => setLevelUp(null), 2600);
    return () => window.clearTimeout(id);
  }, [level, reduced]);

  useEffect(() => {
    let timer = 0;
    const onChanged = () => void loadXP();
    const onOpen = () => { setOpen(true); void loadXP(); };
    const onPerfectDay = () => {
      void triggerPerfectDay(reduced);
      setPerfectDay(true);
      timer = window.setTimeout(() => setPerfectDay(false), 2600);
    };
    window.addEventListener('xp:changed', onChanged);
    window.addEventListener(OPEN_EVENT, onOpen);
    window.addEventListener('perfectday:achieved', onPerfectDay);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('xp:changed', onChanged);
      window.removeEventListener(OPEN_EVENT, onOpen);
      window.removeEventListener('perfectday:achieved', onPerfectDay);
    };
  }, [reduced]);

  if (!state) return null;

  return (
    <>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-[12px] text-[11px] font-bold tabular-nums transition hover:scale-105"
          aria-label={`Level ${state.level}, Übersicht öffnen`}
          style={{ background: 'rgba(123,168,136,0.24)', boxShadow: 'var(--lip)', color: 'var(--sage-2)' }}
        >
          {state.level}
        </button>
        <div className="min-w-[112px] flex-1" aria-hidden>
          <div className="flex items-baseline justify-between gap-2 text-[11px] font-semibold">
            <span className="text-muted">Level</span>
            <span className="text-secondary tabular-nums">{number.format(state.progressXP)}/{number.format(state.neededXP)}</span>
          </div>
          <div className="track mt-1 !h-1.5"><i style={{ width: `${percent(state)}%` }} /></div>
        </div>
      </div>
      <LevelSheet state={state} open={open} onClose={() => setOpen(false)} />
      <Celebration show={levelUp != null} kicker="Neues Level" title={`Level ${levelUp ?? ''}`} />
      <Celebration show={perfectDay} kicker="Perfekter Tag" title="Alles geschafft" />
    </>
  );
}

/** Level button for the page header on phones, where the dock is hidden. */
export function LevelButton({ className = '' }: { className?: string }) {
  const state = useXP();
  if (!state) return null;
  return (
    <button
      type="button" onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      className={`btn-ghost flex shrink-0 items-center gap-2 text-sm tabular-nums ${className}`}
      aria-label={`Level ${state.level}, Übersicht öffnen`}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" className="-rotate-90" aria-hidden>
        <circle cx="12" cy="12" r="9" fill="none" stroke="var(--bg-2)" strokeWidth="4" />
        <circle cx="12" cy="12" r="9" fill="none" stroke="var(--sage)" strokeWidth="4" strokeLinecap="round" pathLength={100} strokeDasharray={`${percent(state)} 100`} />
      </svg>
      Level {state.level}
    </button>
  );
}

function LevelSheet({ state, open, onClose }: { state: XPState; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const closeRef = useRef<HTMLButtonElement>(null);
  const recent = state.recent ?? [];
  const days = lastSevenDays().map((date) => ({
    date, net: recent.filter((entry) => entry.date === date).reduce((sum, entry) => sum + (entry.xpGained || 0), 0),
  }));
  const week = days.reduce((sum, day) => sum + day.net, 0);
  const top = Math.max(1, ...days.map((day) => Math.abs(day.net)));
  const missing = Math.max(0, state.neededXP - state.progressXP);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => { window.removeEventListener('keydown', onKeyDown); before?.focus?.(); };
  }, [open, onClose]);

  async function logout() {
    await fetch('/api/login', { method: 'DELETE' });
    router.replace('/login');
    router.refresh();
  }

  return (
    <OverlayPortal>
      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-[10001] bg-black/50"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onMouseDown={onClose}
          >
            <motion.div
              role="dialog" aria-modal="true" aria-label="Level und XP"
              className="absolute bottom-[calc(5rem+env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] max-h-[80dvh] w-[min(calc(100vw-32px),380px)] overflow-y-auto rounded-card bg-elevated shadow-sheet-lg p-5"
              initial={{ y: 16, scale: 0.96, opacity: 0 }}
              animate={{ y: 0, scale: 1, opacity: 1 }}
              exit={{ y: 10, scale: 0.98, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onMouseDown={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="h2 !text-[26px]">Level {state.level}</div>
                  <div className="mt-1 text-sm text-secondary tabular-nums">Noch {number.format(missing)} XP bis Level {state.level + 1}</div>
                </div>
                <button ref={closeRef} type="button" onClick={onClose} className="btn-ghost grid h-11 w-11 shrink-0 place-items-center rounded-full p-0" aria-label="Schließen">
                  <IconClose size={16} />
                </button>
              </div>
              <div className="track mt-4"><i style={{ width: `${percent(state)}%` }} /></div>
              <div className="mt-2 text-xs text-muted tabular-nums">{number.format(state.totalXP)} XP gesamt</div>

              <div className="mt-6 flex items-baseline justify-between">
                <span className="text-sm font-semibold">Letzte 7 Tage</span>
                <span className="text-sm font-semibold tabular-nums" style={{ color: week > 0 ? 'var(--sage-2)' : 'var(--fg-2)' }}>{signed(week)} XP</span>
              </div>
              <div className="mt-3 grid grid-cols-7 gap-2" role="img" aria-label={days.map((day) => `${shortDay(day.date)} ${signed(day.net)} XP`).join(', ')}>
                {days.map((day) => (
                  <div key={day.date} className="flex flex-col items-center gap-1.5 text-[11px] text-muted" title={`${shortDay(day.date)}: ${signed(day.net)} XP`}>
                    <div className="flex h-16 w-full items-end overflow-hidden rounded-[8px] bg-base shadow-well">
                      <div className="w-full rounded-[8px]" style={{ height: `${day.net ? Math.max(8, (Math.abs(day.net) / top) * 100) : 0}%`, background: day.net > 0 ? 'var(--sage)' : 'var(--fg-3)' }} />
                    </div>
                    {shortDay(day.date)}
                  </div>
                ))}
              </div>

              <div className="mt-6 text-sm font-semibold">Zuletzt</div>
              {recent.length ? (
                <ul className="mt-1">
                  {recent.slice(0, 8).map((entry, index) => (
                    <li key={`${entry.createdAt}-${entry.habit}-${index}`} className="flex items-center justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm">{xpLabel(entry.habit)}</div>
                        <div className="text-xs text-muted">{entryTime(entry)}</div>
                      </div>
                      <span className="shrink-0 text-sm font-semibold tabular-nums" style={{ color: entry.xpGained > 0 ? 'var(--sage-2)' : 'var(--fg-2)' }}>{signed(entry.xpGained)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-secondary">In den letzten sieben Tagen kamen keine Punkte dazu.</p>}

              {/* The desktop has its own button in the dock. */}
              <button type="button" onClick={logout} className="btn-ghost mt-4 w-full lg:hidden">Abmelden</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </OverlayPortal>
  );
}

function lastSevenDays() {
  const today = new Date(`${appToday()}T12:00:00Z`);
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(today);
    day.setUTCDate(day.getUTCDate() - (6 - i));
    return day.toISOString().slice(0, 10);
  });
}

function shortDay(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('de-AT', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
}

function signed(value: number) {
  return value > 0 ? `+${number.format(value)}` : number.format(value).replace('-', '−');
}

function entryTime(entry: XPEntry) {
  const date = entry.createdAt ? new Date(entry.createdAt) : new Date(`${entry.date}T12:00:00`);
  return `${date.toLocaleDateString('de-AT', { day: 'numeric', month: 'short' })}, ${date.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })}`;
}

function Celebration({ show, kicker, title }: { show: boolean; kicker: string; title: string }) {
  return (
    <OverlayPortal>
      <AnimatePresence>
        {show && (
          <motion.div
            role="status"
            className="pointer-events-none fixed inset-0 z-[10000] grid place-items-center bg-black/40 text-center"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            <motion.div
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: [0.5, 1.2, 1], opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ duration: 0.6, ease: [0.34, 1.56, 0.64, 1] }}
            >
              <div className="mb-2 text-sm text-secondary">{kicker}</div>
              <div className="text-6xl font-bold tabular-nums" style={{ background: BRAND_GRADIENT, WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text' }}>
                {title}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </OverlayPortal>
  );
}

function OverlayPortal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return createPortal(children, document.body);
}

async function triggerLevelUp(reduced: boolean | null) {
  if (reduced) return;
  const { tsParticles } = await import('@tsparticles/engine');
  const { loadConfettiPreset } = await import('@tsparticles/preset-confetti');
  await loadConfettiPreset(tsParticles);
  const id = `levelup-${Date.now()}`;
  await tsParticles.load({
    id,
    options: {
      preset: 'confetti',
      fullScreen: { enable: true, zIndex: 9999 },
      particles: {
        color: { value: ['#7ba888', '#9dc4a8', '#ffffff'] },
        number: { value: 0 },
      },
      emitters: [
        { position: { x: 15, y: 50 }, rate: { quantity: 60, delay: 0.1 }, life: { duration: 0.5, count: 1 } },
        { position: { x: 85, y: 50 }, rate: { quantity: 60, delay: 0.1 }, life: { duration: 0.5, count: 1 } },
      ],
    },
  });
  setTimeout(() => tsParticles.dom().find(c => String(c.id) === id)?.destroy(), 3000);
}

async function triggerPerfectDay(reduced: boolean | null) {
  if (reduced) return;
  const { tsParticles } = await import('@tsparticles/engine');
  const { loadConfettiPreset } = await import('@tsparticles/preset-confetti');
  await loadConfettiPreset(tsParticles);
  const id = `perfectday-${Date.now()}`;
  await tsParticles.load({
    id,
    options: {
      preset: 'confetti',
      fullScreen: { enable: true, zIndex: 9999 },
      particles: {
        color: { value: ['#7ba888', '#9dc4a8', '#ffffff'] },
        number: { value: 0 },
      },
      emitters: [
        { position: { x: 50, y: 50 }, rate: { quantity: 90, delay: 0.1 }, life: { duration: 0.6, count: 1 } },
        { position: { x: 15, y: 50 }, rate: { quantity: 60, delay: 0.1 }, life: { duration: 0.5, count: 1 } },
        { position: { x: 85, y: 50 }, rate: { quantity: 60, delay: 0.1 }, life: { duration: 0.5, count: 1 } },
      ],
    },
  });
  setTimeout(() => tsParticles.dom().find(c => String(c.id) === id)?.destroy(), 3000);
}

/** Helper: call XP API + emit refresh event. Use from any component after a habit/reflection action. */
