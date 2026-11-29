<script lang="ts">
  import { goto } from "$app/navigation";
  import { onMount } from "svelte";
  import { settings } from "$state/settings.svelte";
  import { termService, type TermRecord } from "$api/services/term-service";
  import { formatTermLabel } from "$utils/formatters";
  import { Button } from "$ui/button";
  import { Plus, GraduationCap, Coins, CircleCheck } from "@lucide/svelte";
  import ContentHeader from "$components/content/ContentHeader.svelte";
  import AdminFeesTabs from "$components/tabs/AdminFeesTabs.svelte";
  import { Badge } from "$ui/badge";
  import LoadingView from "$components/content/LoadingView.svelte";
  import ErrorView from "$components/content/ErrorView.svelte";
  import EmptyView from "$components/content/EmptyView.svelte";
  import { globalDialog } from "$state/dialog.svelte";
  import { toast } from "svelte-sonner";

  let terms = $state<TermRecord[]>([]);
  let isLoading = $state(true);
  let isSaving = $state(false);
  let errorMessage = $state("");

  async function loadTerms() {
    isLoading = true;
    errorMessage = "";
    try {
      terms = await termService.getTerms();
    } catch (e) {
      console.error("Load failed", e);
      errorMessage = "Failed to load academic terms.";
    } finally {
      isLoading = false;
    }
  }

  onMount(() => loadTerms());

  async function setActive(term: TermRecord) {
    isSaving = true;
    try {
      await termService.setActiveTerm(term.termId);
      const id = String(term.termId);
      settings.currentTerm = id;
      settings.currentTermRecord = term;
      settings.activeTerm = id;
      settings.activeTermRecord = term;
      await loadTerms();
    } finally {
      isSaving = false;
    }
  }

  function handleSetActive(term: TermRecord) {
    globalDialog.confirm(
      "Change active term?",
      `This sets ${formatTermLabel(term)} as the primary academic term, updating balance calculations and default filters.`,
      undefined,
      async () => {
        try {
          await setActive(term);
          toast.success("Active term updated.");
        } catch (e: any) {
          toast.error(e.message);
        }
      },
      undefined,
      {
        accept: "Change term",
        cancel: "Cancel"
      }
    );
  }
</script>

<div class="mx-auto max-w-7xl space-y-3">
  <ContentHeader
    title="Fees"
    isTopLevel={true}
    onRefresh={() => loadTerms()}
    isRefreshing={isLoading}
    actions={[{ label: "Add", onclick: () => goto("/admin/fees/terms/new"), icon: Plus }]}
  >
    {#snippet tabs()}
      <AdminFeesTabs active="terms" />
    {/snippet}
  </ContentHeader>

  <div class="space-y-4">
    {#if isLoading}
      <LoadingView />
    {:else if errorMessage && terms.length === 0}
      <ErrorView error={errorMessage} />
    {:else if terms.length === 0}
      <EmptyView title="No terms defined." description="Add an academic term to get started.">
        {#snippet icon()}
          <GraduationCap class="h-8 w-8 text-muted-foreground" />
        {/snippet}
      </EmptyView>
    {:else}
      <div class="space-y-3">
        {#each terms as term (term.termId)}
          <div
            class="group flex items-center gap-3 rounded-xl border bg-card p-3 transition-all hover:bg-muted/50"
          >
            <div class="rounded-lg bg-brand/10 p-2 text-brand">
              <GraduationCap class="h-5 w-5" />
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-3">
                <p class="text-base font-bold text-foreground">
                  {formatTermLabel(term)}
                </p>
                {#if term.isActive}
                  <Badge
                    variant="outline"
                    class="gap-1 border-emerald-500/20 bg-emerald-500/10 text-xs font-bold text-emerald-600 uppercase"
                  >
                    <CircleCheck class="h-3 w-3" />
                    Active
                  </Badge>
                {/if}
              </div>
              <p class="text-sm">
                {#if term.termType}{term.termType}{/if}
              </p>
            </div>

            <div class="flex items-center gap-1">
              {#if !term.isActive}
                <Button
                  variant="ghost"
                  size="sm"
                  class="h-8 gap-2 text-xs font-bold tracking-wider uppercase"
                  onclick={() => handleSetActive(term)}
                  disabled={isSaving}
                >
                  Set Active
                </Button>
              {/if}
              <Button
                variant="ghost"
                size="icon"
                class="h-8 w-8 rounded-lg"
                onclick={() => goto(`/admin/fees/terms/${term.termId}`)}
                title="Edit Fees"
                icon={Coins}
              />
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </div>
</div>
