<script lang="ts">
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";
  import type { TargetRect } from "./tour-target.svelte";

  let {
    rect,
    zIndex,
    opacity = 0.52,
    padding = 8,
    radius = 10
  }: {
    rect: TargetRect | null;
    zIndex: number;
    opacity?: number;
    padding?: number;
    radius?: number;
  } = $props();

  const id = $props.id();
  const maskId = `haone-tour-mask-${id}`;
  const cutout = $derived(
    rect && {
      x: rect.x - padding,
      y: rect.y - padding,
      width: rect.width + padding * 2,
      height: rect.height + padding * 2
    }
  );

  const hitClipPath = $derived.by(() => {
    if (!cutout) return undefined;
    const { x, y, width, height } = cutout;
    return `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x}px ${y}px, ${x}px ${y + height}px, ${x + width}px ${y + height}px, ${x + width}px ${y}px, ${x}px ${y}px)`;
  });
</script>

<svg
  class="pointer-events-none fixed inset-0"
  style:z-index={zIndex}
  width="100%"
  height="100%"
  aria-hidden="true"
  transition:fade|global={{ duration: prefersReducedMotion.current ? 0 : 180 }}
>
  <defs>
    <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
      <rect width="100%" height="100%" fill="white" />
      {#if cutout}
        <rect
          x={cutout.x}
          y={cutout.y}
          width={cutout.width}
          height={cutout.height}
          rx={radius}
          fill="black"
        />
      {/if}
    </mask>
  </defs>
  <rect width="100%" height="100%" fill="black" fill-opacity={opacity} mask="url(#{maskId})" />
</svg>
<div
  class="fixed inset-0"
  aria-hidden="true"
  style:z-index={zIndex}
  style:clip-path={hitClipPath}
></div>
