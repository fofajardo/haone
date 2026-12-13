<script lang="ts" module>
  import type { TourTarget } from "./tour-target.svelte";

  export interface TourStep {
    target?: TourTarget;
    title: string;
    description?: string;
    cover?: string;
    mask?: boolean;
    nextButtonText?: string;
    prevButtonText?: string;
    finishButtonText?: string;
  }

  export interface TourProps {
    open?: boolean;
    current?: number;
    steps: TourStep[];
    mask?: boolean;
    type?: "default" | "primary";
    zIndex?: number;
    restoreFocus?: () => HTMLElement | null;
    onchange?: (index: number) => void;
    onfinish?: () => void;
    onskip?: () => void;
    onclose?: () => void;
  }
</script>

<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import { cubicOut } from "svelte/easing";
  import { prefersReducedMotion, Tween } from "svelte/motion";
  import TourCard from "./TourCard.svelte";
  import TourMask from "./TourMask.svelte";
  import { createTourTarget, resolveTourTarget, type TargetRect } from "./tour-target.svelte";

  let {
    open = $bindable(false),
    current = $bindable(0),
    steps,
    mask = true,
    type = "default",
    zIndex = 1000,
    restoreFocus,
    onchange,
    onfinish,
    onskip,
    onclose
  }: TourProps = $props();

  let mounted = $state(false);
  let ready = $state(false);
  let activeSteps = $state.raw<TourStep[]>([]);
  const currentStep = $derived(activeSteps[current]);
  const tracker = createTourTarget();
  const spotlight = new Tween<TargetRect>(
    { x: 0, y: 0, width: 0, height: 0 },
    { easing: cubicOut }
  );
  const spotlightRect = $derived(tracker.measurement ? spotlight.current : null);
  let previousElement: HTMLElement | null = null;

  onMount(() => {
    mounted = true;
  });

  // Resolve visible steps once before rendering so unavailable targets never flash on screen.
  $effect(() => {
    if (!mounted || !open) {
      ready = false;
      return;
    }

    const available = steps.filter((step) => !step.target || resolveTourTarget(step.target));
    if (!available.length) {
      open = false;
      return;
    }
    const opener = document.activeElement;
    activeSteps = available;
    const index = untrack(() => current);
    if (!Number.isInteger(index) || index < 0 || index >= available.length) current = 0;
    ready = true;

    return () => {
      void tick().then(() => {
        if (open) return;
        const focusTarget =
          opener instanceof HTMLElement && opener !== document.body && opener.isConnected
            ? opener
            : restoreFocus?.();
        focusTarget?.focus({ preventScroll: true });
      });
    };
  });

  $effect(() => {
    if (!open || !ready || !currentStep) return;
    const element = resolveTourTarget(currentStep.target);
    tracker.attach(element);

    if (element) {
      const bounds = element.getBoundingClientRect();
      if (bounds.top < 16 || bounds.bottom > window.innerHeight - 16) {
        element.scrollIntoView({
          behavior: untrack(() => (prefersReducedMotion.current ? "instant" : "smooth")),
          block: bounds.height >= window.innerHeight ? "start" : "center",
          inline: "nearest"
        });
      }
    }
    return tracker.detach;
  });

  $effect(() => {
    const measurement = tracker.measurement;
    if (!open || !ready || !measurement) {
      previousElement = null;
      return;
    }

    const duration =
      prefersReducedMotion.current || !previousElement
        ? 0
        : previousElement === measurement.element
          ? 90
          : 260;
    previousElement = measurement.element;
    untrack(() => {
      void spotlight.set(measurement.rect, { duration });
    });
  });

  function move(direction: -1 | 1) {
    const step = currentStep;
    if (!step) return;
    const available = activeSteps.filter(
      (candidate) => candidate === step || !candidate.target || resolveTourTarget(candidate.target)
    );
    const index = available.indexOf(step);
    const next = index + direction;
    if (available.length !== activeSteps.length) activeSteps = available;
    current = next < 0 || next >= available.length ? index : next;
    if (current !== index) onchange?.(current);
  }

  function close() {
    open = false;
    onclose?.();
  }

  function skip() {
    open = false;
    (onskip ?? onclose)?.();
  }

  function finish() {
    open = false;
    onfinish?.();
  }

  function handleKeydown(event: KeyboardEvent) {
    if (
      !open ||
      !ready ||
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      move(event.key === "ArrowLeft" ? -1 : 1);
    }
  }

  function portal(node: HTMLElement) {
    document.body.appendChild(node);
    return { destroy: () => node.remove() };
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if mounted && open && ready && currentStep}
  <div use:portal class="contents">
    {#if currentStep.mask ?? mask}
      <TourMask rect={spotlightRect} {zIndex} />
    {/if}
    <TourCard
      step={currentStep}
      rect={tracker.measurement?.rect ?? null}
      {current}
      total={activeSteps.length}
      active={open}
      {type}
      {zIndex}
      onprev={() => move(-1)}
      onnext={() => move(1)}
      onfinish={finish}
      onskip={skip}
      onclose={close}
    />
  </div>
{/if}
