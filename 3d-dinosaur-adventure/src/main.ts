import './style.css';
import { Game } from './game';

let current: Game | null = null;

/** Mounts the game into a container element. Returns a disposer. */
export function mountGame(container: HTMLElement): () => void {
  let cancelled = false;
  const game = new Game(container);
  current = game;
  game.init().catch((e) => console.error('Game failed to start', e));
  return () => { cancelled = true; if (current === game) current = null; void cancelled; game.dispose(); };
}
