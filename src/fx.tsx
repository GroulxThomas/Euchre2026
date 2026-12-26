import { useEffect, useRef } from 'react';

interface Particle {
  x: number; y: number; vx: number; vy: number; rot: number; vr: number;
  color: string; size: number; shape: 'rect' | 'circle' | 'suit'; suit: string; life: number;
}

const COLORS = ['#ffd54a', '#ff4d6d', '#4dd9ff', '#7cff6b', '#c77dff', '#ff9f1c', '#ffffff'];
const SUITS = ['♠', '♥', '♦', '♣'];
let particles: Particle[] = [];
let canvas: HTMLCanvasElement | null = null;
let frame = 0;

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function loop() {
  if (!canvas) { frame = 0; return; }
  const ctx = canvas.getContext('2d')!;
  const dpr = window.devicePixelRatio || 1;
  // Clear in raw pixels; clearing after the DPR transform misses part of the canvas when zoom is below 100%.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  particles = particles.filter(p => p.life > 0 && p.y < window.innerHeight + 40);
  for (const p of particles) {
    p.vy += 0.22; p.vx *= 0.99; p.vy *= 0.99;
    p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life -= 1;
    ctx.save();
    ctx.globalAlpha = Math.min(1, p.life / 40);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    if (p.shape === 'rect') ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    else if (p.shape === 'circle') { ctx.beginPath(); ctx.arc(0, 0, p.size / 3, 0, Math.PI * 2); ctx.fill(); }
    else { ctx.font = `bold ${p.size * 1.6}px serif`; ctx.fillStyle = p.suit === '♥' || p.suit === '♦' ? '#ff4d6d' : '#fff'; ctx.fillText(p.suit, -p.size / 2, p.size / 2); }
    ctx.restore();
  }
  frame = particles.length ? requestAnimationFrame(loop) : 0;
}

export function confetti({ x = 0.5, y = 0.5, count = 120, spread = Math.PI * 2, angle = -Math.PI / 2, power = 14 } = {}) {
  if (!canvas || reducedMotion()) return;
  for (let i = 0; i < count; i++) {
    const a = angle + (Math.random() - 0.5) * spread;
    const v = power * (0.4 + Math.random() * 0.8);
    const r = Math.random();
    particles.push({
      x: x * window.innerWidth, y: y * window.innerHeight,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      size: 8 + Math.random() * 8,
      shape: r < 0.5 ? 'rect' : r < 0.8 ? 'circle' : 'suit',
      suit: SUITS[Math.floor(Math.random() * 4)],
      life: 160 + Math.random() * 80,
    });
  }
  if (!frame) frame = requestAnimationFrame(loop);
}

export function cannons() {
  confetti({ x: 0, y: 1, angle: -Math.PI / 3, spread: 0.6, count: 120, power: 24 });
  confetti({ x: 1, y: 1, angle: (-2 * Math.PI) / 3, spread: 0.6, count: 120, power: 24 });
}

export function shake(intensity: 'small' | 'big' = 'small') {
  if (reducedMotion()) return;
  // Transforming an ancestor would re-anchor the fixed overlay to the page, so shake the overlay itself when present.
  const el = document.querySelector<HTMLElement>('.overlay') ?? document.getElementById('root');
  el?.animate(
    intensity === 'big'
      ? [{ transform: 'translate(0,0)' }, { transform: 'translate(-14px,8px)' }, { transform: 'translate(12px,-10px)' }, { transform: 'translate(-8px,-4px)' }, { transform: 'translate(6px,6px)' }, { transform: 'translate(0,0)' }]
      : [{ transform: 'translate(0,0)' }, { transform: 'translate(-5px,3px)' }, { transform: 'translate(4px,-3px)' }, { transform: 'translate(0,0)' }],
    { duration: intensity === 'big' ? 450 : 220, easing: 'ease-out' },
  );
}

export function ConfettiCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    canvas = ref.current;
    const resize = () => {
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
    };
    resize();
    window.addEventListener('resize', resize);
    return () => { window.removeEventListener('resize', resize); canvas = null; };
  }, []);
  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}

// Shared keyboard "advance" handler for the cinematic screens (Space / Enter / →).
export function useAdvanceKey(handler: () => void) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); latest.current(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
