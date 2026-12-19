import type { NotificationKind } from '@/types';

let context: AudioContext | null = null;

/**
 * AudioContext del navegador: se crea perezoso y se reanuda en el primer
 * gesto del usuario (los navegadores bloquean el sonido antes de interactuar).
 */
function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;

  const Ctor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;

  if (!context) {
    context = new Ctor();
    const unlock = () => void context?.resume();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
  }
  if (context.state === 'suspended') void context.resume();
  return context;
}

/** Notas del aviso: pedido nuevo sube, pedido listo baja. */
const MELODY: Record<NotificationKind, number[]> = {
  order_created: [659.25, 987.77],
  order_ready: [987.77, 659.25],
};

/**
 * Chime corto de dos notas generado con Web Audio (sin archivo de audio):
 * no ocupa nada en `public/` y se dispara en cada aviso si no está silenciado.
 */
export function playNotificationSound(kind: NotificationKind): void {
  const audio = getContext();
  if (!audio || audio.state !== 'running') return;

  const start = audio.currentTime;
  MELODY[kind].forEach((frequency, index) => {
    const noteStart = start + index * 0.14;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();

    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, noteStart);
    gain.gain.exponentialRampToValueAtTime(0.18, noteStart + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.28);

    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(noteStart);
    oscillator.stop(noteStart + 0.3);
  });
}
