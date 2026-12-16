import { onDestroy } from "svelte";

export type TourTarget = string | (() => HTMLElement | null) | HTMLElement | null;

export interface TargetRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function resolveTourTarget(target: TourTarget | undefined): HTMLElement | null {
  if (!target || typeof document === "undefined") return null;

  let element: Element | null;
  try {
    element =
      typeof target === "string"
        ? document.querySelector(target)
        : typeof target === "function"
          ? target()
          : target;
  } catch {
    return null;
  }

  if (!(element instanceof HTMLElement) || !element.isConnected) return null;
  if (!element.getClientRects().length || getComputedStyle(element).visibility !== "visible") {
    return null;
  }
  return element;
}

export function createTourTarget() {
  let measurement = $state.raw<{ element: HTMLElement; rect: TargetRect } | null>(null);
  let element: HTMLElement | null = null;
  let observer: ResizeObserver | null = null;
  let frame = 0;

  function measure() {
    if (!element) {
      measurement = null;
      return;
    }
    const { left: x, top: y, width, height } = element.getBoundingClientRect();
    const previous = measurement?.rect;
    if (
      measurement?.element === element &&
      previous &&
      previous.x === x &&
      previous.y === y &&
      previous.width === width &&
      previous.height === height
    ) {
      return;
    }
    measurement = { element, rect: { x, y, width, height } };
  }

  function scheduleMeasure() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      measure();
    });
  }

  function detach() {
    observer?.disconnect();
    observer = null;
    element = null;
    if (typeof window === "undefined") return;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    window.removeEventListener("scroll", scheduleMeasure, true);
    window.removeEventListener("resize", scheduleMeasure);
    window.visualViewport?.removeEventListener("resize", scheduleMeasure);
    window.visualViewport?.removeEventListener("scroll", scheduleMeasure);
  }

  function attach(target: HTMLElement | null) {
    detach();
    element = target;
    measure();
    if (!element) return;

    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(scheduleMeasure);
      observer.observe(element);
      observer.observe(document.documentElement);
    }
    window.addEventListener("scroll", scheduleMeasure, { passive: true, capture: true });
    window.addEventListener("resize", scheduleMeasure, { passive: true });
    window.visualViewport?.addEventListener("resize", scheduleMeasure, { passive: true });
    window.visualViewport?.addEventListener("scroll", scheduleMeasure, { passive: true });
  }

  onDestroy(detach);

  return {
    get measurement() {
      return measurement;
    },
    attach,
    detach
  };
}
