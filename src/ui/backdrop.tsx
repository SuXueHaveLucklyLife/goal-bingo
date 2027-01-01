import { useEffect, useRef } from 'preact/hooks';
import { startBackdrop } from './liquid';

/** 整個畫面的液體背景。畫不出來時，會看到後面的漸層光暈。 */
export function Backdrop() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => startBackdrop(canvas.current!), []);
  return <div class="backdrop" aria-hidden="true"><canvas ref={canvas} /></div>;
}
