<script lang="ts">
  import { onMount } from "svelte";
  import { settings } from "$state/settings.svelte";
  import { termService, type TermRecord } from "$api/services/term-service";
  import { formatTermLabel } from "$utils/formatters";
  import { Combobox } from "$ui/combobox";
  import Skeleton from "../ui/skeleton/skeleton.svelte";

  let activeTerm = $derived(settings.currentTermId);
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

      const activeRecord = allTerms.find((t) => t.isActive) ?? null;

      if (activeRecord) {
        settings.activeTermRecord = activeRecord;
        if (settings.activeTermId == null) {
          settings.activeTermId = activeRecord.termId;
        }
      }

      if (activeTerm == null && allTerms.length > 0) {
        const chosen = activeRecord ?? allTerms[0];
        settings.currentTermId = chosen.termId;
        settings.currentTermRecord = chosen;
      } else if (activeTerm != null) {
        settings.currentTermRecord = allTerms.find((t) => t.termId === activeTerm) ?? null;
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
      const num = Number(val);
      settings.currentTermId = num;
      settings.currentTermRecord = terms.find((t) => t.termId === num) ?? null;
    }
  }
</script>

<div class="mb-0 min-w-0 space-y-1">
  {#if terms.length > 0}
    <Combobox
      value={activeTerm != null ? String(activeTerm) : ""}
      options={termOptions}
      class="h-9 w-full border-0 bg-transparent font-medium shadow-none md:text-lg dark:bg-transparent"
      onSelect={(val) => handleChange(val)}
    />
  {:else if isLoading}
    <Skeleton class="h-9 w-full" />
  {/if}
</div>
