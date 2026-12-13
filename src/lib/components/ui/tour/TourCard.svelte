<script lang="ts">
  import { tick, untrack } from "svelte";
  import { cubicOut } from "svelte/easing";
  import { prefersReducedMotion, Tween } from "svelte/motion";
  import { fade } from "svelte/transition";
  import { X } from "@lucide/svelte";
  import { Button } from "$ui/button";
  import type { TourStep } from "./Tour.svelte";
  import type { TargetRect } from "./tour-target.svelte";

  let {
    step,
    rect,
    total,
    current,
    type = "default",
    zIndex,
    onprev,
    onnext,
    onfinish,
    onskip,
    onclose
  }: {
    step: TourStep;
    rect: TargetRect | null;
    total: number;
    current: number;
    active: boolean;
    type?: "default" | "primary";
    zIndex: number;
    onprev: () => void;
    onnext: () => void;
    onfinish: () => void;
    onskip: () => void;
    onclose: () => void;
  } = $props();

  const position = new Tween({ x: 0, y: 0 }, { easing: cubicOut });
  const indicators = $derived(Array.from({ length: total }, (_, index) => index));
  let card = $state<HTMLElement | null>(null);
  let viewportWidth = $state(1024);
  let viewportHeight = $state(768);
  let cardWidth = $state(0);
  let cardHeight = $state(0);
  let positioned = $state(false);
  let placedStep: TourStep | undefined;

  function placeCard(anchor: TargetRect | null) {
    const edge = 12;
    const gap = 16;
    const width = cardWidth || Math.min(352, viewportWidth - 2 * edge);
    const height = cardHeight || 216;
    const maxX = Math.max(edge, viewportWidth - width - edge);
    const maxY = Math.max(edge, viewportHeight - height - edge);

    if (!anchor) {
      return {
        x: Math.max(edge, (viewportWidth - width) / 2),
        y: Math.max(edge, (viewportHeight - height) / 2)
      };
    }

    const { x, y, width: anchorWidth, height: anchorHeight } = anchor;
    const right = x + anchorWidth;
    const bottom = y + anchorHeight;
    let left = x;
    let top: number;

    if (bottom + gap <= maxY) {
      top = bottom + gap;
    } else if (y - gap - height >= edge) {
      top = y - gap - height;
    } else if (right + gap <= maxX) {
      left = right + gap;
      top = y + (anchorHeight - height) / 2;
    } else if (x - gap - width >= edge) {
      left = x - gap - width;
      top = y + (anchorHeight - height) / 2;
    } else {
      top = y + anchorHeight / 2 < viewportHeight / 2 ? maxY : edge;
    }

    return {
      x: Math.min(maxX, Math.max(edge, left)),
      y: Math.min(maxY, Math.max(edge, top))
    };
  }

  $effect(() => {
    const next = placeCard(rect);
    const currentStep = step;
    const duration =
      prefersReducedMotion.current || !placedStep ? 0 : placedStep === currentStep ? 120 : 240;
    placedStep = currentStep;
    untrack(() => {
      void position.set(next, { duration });
    });
    positioned = true;
  });

  $effect(() => {
    const element = card;
    if (!active || !positioned || !element) return;
    void tick().then(() => {
      if (active && element.isConnected) element.focus({ preventScroll: true });
    });
  });
  let active = $state(false);
  function handleTab(event: KeyboardEvent) {
    if (!active || event.key !== "Tab" || !card) return;
    const buttons = [...card.querySelectorAll<HTMLButtonElement>("button:not([disabled])")];
    const first = buttons[0];
    const last = buttons.at(-1);
    if (!first || !last) return;

    const activeElement = document.activeElement;
    if (
      !card.contains(activeElement) ||
      activeElement === card ||
      activeElement === (event.shiftKey ? first : last)
    ) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }
</script>

<svelte:window
  bind:innerWidth={viewportWidth}
  bind:innerHeight={viewportHeight}
  onkeydown={handleTab}
/>

<div
  bind:this={card}
  bind:clientWidth={cardWidth}
  bind:clientHeight={cardHeight}
  role="dialog"
  aria-modal="true"
  aria-label="Guided tour"
  tabindex="-1"
  class={[
    "fixed top-0 left-0 max-h-[calc(100dvh-1.5rem)] w-[min(22rem,calc(100vw-1.5rem))] space-y-3 overflow-auto rounded-xl border p-4 shadow-lg outline-hidden",
    type === "primary"
      ? "border-primary bg-primary text-primary-foreground"
      : "bg-popover text-popover-foreground"
  ]}
  style:visibility={positioned ? undefined : "hidden"}
  style:transform={`translate3d(${position.current.x}px, ${position.current.y}px, 0)`}
  style:z-index={zIndex + 1}
  transition:fade|global={{ duration: prefersReducedMotion.current ? 0 : 170 }}
>
  <Button
    variant="ghost"
    size="icon-sm"
    class="absolute top-2 right-2 z-10"
    aria-label="Close tour"
    onclick={onclose}
  >
    <X aria-hidden="true" />
  </Button>

  <div class="sr-only" aria-live="polite" aria-atomic="true">
    Step {current + 1} of {total}. {step.title}. {step.description}
  </div>
  <div class="grid min-h-20" aria-hidden="true">
    {#key current}
      <div
        class="col-start-1 row-start-1 space-y-2 pr-7"
        in:fade={{ duration: prefersReducedMotion.current ? 0 : 160 }}
        out:fade={{ duration: prefersReducedMotion.current ? 0 : 110 }}
      >
        {#if step.cover}<img src={step.cover} alt="" class="w-full rounded-md" />{/if}
        <h2 class="font-semibold">{step.title}</h2>
        {#if step.description}
          <p class="text-sm opacity-80">{step.description}</p>
        {/if}
      </div>
    {/key}
  </div>

  <div class="flex items-center gap-2">
    <span class="text-xs tabular-nums opacity-75">{current + 1} / {total}</span>
    <div class="flex items-center" aria-hidden="true">
      {#each indicators as index (index)}
        <span class="grid w-3 place-items-center">
          <span
            class={[
              "h-1.5 rounded-full transition-[width,background-color,opacity] duration-200 motion-reduce:transition-none",
              index === current
                ? type === "primary"
                  ? "w-2.5 bg-primary-foreground"
                  : "w-2.5 bg-brand"
                : "w-1.5 bg-current opacity-25"
            ]}
          ></span>
        </span>
      {/each}
    </div>
  </div>

  <div class="flex flex-wrap items-center justify-between gap-2">
    <Button variant="ghost" size="sm" onclick={onskip}>Skip tour</Button>
    <div class="flex gap-2">
      <Button
        variant={type === "primary" ? "secondary" : "outline"}
        size="sm"
        disabled={current === 0}
        onclick={onprev}
      >
        {step.prevButtonText ?? "Back"}
      </Button>
      <Button
        variant={type === "primary" ? "secondary" : "default"}
        size="sm"
        onclick={current === total - 1 ? onfinish : onnext}
      >
        {current === total - 1
          ? (step.finishButtonText ?? "Finish")
          : (step.nextButtonText ?? "Next")}
      </Button>
    </div>
  </div>
</div>
