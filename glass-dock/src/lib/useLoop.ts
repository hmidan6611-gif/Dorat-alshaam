import { useEffect, type RefObject } from "react";
import { createRender } from "./render";
import { fontsIn } from "./fonts";
import { DURATION, STILL_AT } from "./timeline";

declare global {
  interface Window {
    /** Sets the stage to any moment t (seconds, 0 … 10). Set once the fonts are in. */
    __render?: (t: number) => void;
    /** The loop's length in seconds (10). Set with __render. */
    __LOOP?: number;
    /** Resolves once the fonts are in and __render is set */
    __ready?: Promise<void>;
  }
}

const W = 1080,
  H = 1350;

/** Scales the stage to fit the window (contain) about its top-left corner, and centres it */
function fitStage(el: HTMLElement) {
  const s = Math.min(innerWidth / W, innerHeight / H);
  el.style.transform = "translate(" + (innerWidth - W * s) / 2 + "px," + (innerHeight - H * s) / 2 + "px) scale(" + s + ")";
}

/**
 * Fits the 1080 × 1350 stage to the window, centred. Once the fonts are in it sets window.__render, draws t = 0
 * and plays the 10 s loop. With reduced motion it shows one still; with `?rec` it stays on t = 0 and
 * window.__render(t) draws frames by hand.
 */
export function useLoop(stage: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const rec = new URLSearchParams(location.search).has("rec");
    let raf = 0;
    let cancelled = false;

    const fit = () => fitStage(el);
    addEventListener("resize", fit);
    fit();

    window.__ready = fontsIn().then(() => {
      if (cancelled) return;
      const render = createRender(el);
      window.__render = render;
      window.__LOOP = DURATION;
      render(0);
      if (rec) return;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
        render(STILL_AT);
        return;
      }
      const s0 = performance.now();
      const loop = () => {
        render((performance.now() - s0) / 1000);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      removeEventListener("resize", fit);
    };
  }, [stage]);
}
