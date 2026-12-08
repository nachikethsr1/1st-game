import { useEffect, useRef } from "react";
import { mountGame } from "./main";

/** Thin React shell: mounts the Three.js game into a full-screen container. */
export default function App() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    return mountGame(ref.current);
  }, []);
  return <div id="game-root" ref={ref} />;
}
