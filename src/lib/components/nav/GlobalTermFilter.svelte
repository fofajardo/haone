<script lang="ts">
  import { onMount } from "svelte";
  import { settings } from "$state/settings.svelte";
  import { termService, type TermRecord } from "$api/services/term-service";
  import { formatTermLabel } from "$utils/formatters";
  import { Combobox } from "$ui/combobox";
  import Skeleton from "../ui/skeleton/skeleton.svelte";

  let activeTerm = $derived(settings.currentTerm);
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
      const allTerms = await termService.getTerms();
      terms = allTerms;

      const activeRecord = allTerms.find((t) => t.isActive);
      const activeId = activeRecord ? String(activeRecord.termId) : "";

      if (!settings.activeTerm && activeId) {
        settings.activeTerm = activeId;
      }

      if (!activeTerm && allTerms.length > 0) {
        settings.currentTerm = activeId || String(allTerms[0].termId);
      }
    } catch (e) {
      console.error("Failed to load terms:", e);
    } finally {
      isLoading = false;
    }
  }

  onMount(loadTerms);

  function handleChange(val: string | undefined) {
    if (val) {
      settings.currentTerm = val;
    }
  }
</script>

<div class="mb-0 min-w-0 space-y-1">
  {#if terms.length > 0}
    <Combobox
      value={activeTerm}
      options={termOptions}
      class="h-9 w-full border-0 bg-transparent font-medium shadow-none md:text-lg dark:bg-transparent"
      onSelect={(val) => handleChange(val)}
    />
  {:else if isLoading}
    <Skeleton class="h-9 w-full" />
  {/if}
</div>
