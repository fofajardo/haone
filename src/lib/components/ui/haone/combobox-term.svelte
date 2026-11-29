<script lang="ts">
  import { onMount } from "svelte";
  import { termService, type TermRecord } from "$api/services/term-service";
  import { formatTermLabel } from "$utils/formatters";
  import { Combobox } from "$ui/combobox";
  import { Label } from "$ui/label";
  import { Input } from "$ui/input";
  import Skeleton from "../skeleton/skeleton.svelte";

  let {
    value = $bindable(),
    onSelect
  }: {
    value: string;
    onSelect?: () => void;
  } = $props();

  let terms = $state<TermRecord[]>([]);

  const termOptions = $derived(
    terms.map((t) => ({
      value: String(t.termId),
      label: formatTermLabel(t)
    }))
  );
  let isLoading = $state(false);

  async function loadTerms() {
    isLoading = true;
    try {
      terms = await termService.getTerms();
    } catch (e) {
      console.error("Failed to load terms:", e);
    } finally {
      isLoading = false;
    }
  }

  onMount(loadTerms);

  function handleChange(val: string | undefined) {
    if (val) {
      value = val;
      onSelect?.();
    }
  }
</script>

<div class="mb-0 min-w-0 space-y-1">
  <Label>Academic Term</Label>
  {#if terms.length > 0}
    <Combobox
      {value}
      options={termOptions}
      class="h-9 w-full"
      onSelect={(val) => handleChange(val)}
    />
  {:else if isLoading}
    <Skeleton class="h-9 w-full" />
  {:else}
    <Input
      {value}
      placeholder="Term code…"
      class="h-9 w-full text-xs"
      onchange={(e) => handleChange(e.currentTarget.value)}
      onblur={() => onSelect?.()}
    />
  {/if}
</div>
