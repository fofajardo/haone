<script lang="ts">
  import { pageState } from "$state/page-info.svelte";
  import { onMount } from "svelte";
  import { brandingState } from "$state/branding.svelte";
  import { settings } from "$state/settings.svelte";
  import { auth } from "$state/auth.svelte";
  import { AccountCombobox } from "$components/ui/haone";
  import ContentHeader from "$components/content/ContentHeader.svelte";
  import LoadingView from "$components/content/LoadingView.svelte";
  import ErrorView from "$components/content/ErrorView.svelte";
  import { Button } from "$ui/button";
  import { Input } from "$ui/input";
  import { Label } from "$ui/label";
  import { HandCoins, RefreshCcw } from "@lucide/svelte";
  import { formatTermLabel } from "$utils/formatters";
  import { pluralize } from "$utils/formatters";
  import { getJournalDateRange } from "$utils/parsers";
  import {
    exportFinancialReportPDF,
    fetchFinancialReportData
  } from "$reports/financial-report-pdf";
  import { type JournalRecord, type ResidentRecord } from "$lib/types";

  let isLoading = $state(true);
  let isProcessing = $state(false);
  let error = $state<string | null>(null);
  let allJournal = $state<JournalRecord[]>([]);
  let allAccounts = $state<ResidentRecord[]>([]);
  let journal = $derived(
    allJournal.filter((j) => {
      return j.termId === settings.currentTermId && j.type !== "EOS";
    })
  );
  let accounts = $derived(
    allAccounts.filter((r) => {
      return r.termId === settings.currentTermId;
    })
  );
  let allAccountsForAutocomplete = $state<ResidentRecord[]>([]);
  let availableFundAccounts = $state<{ value: string; label: string }[]>([]);

  // Form State
  let issuedBy = $state(auth.displayNameLastFirst || "");
  let issuedByEmail = $state(auth.user?.email || "");
  let assessedBy = $state("");
  let assessedByEmail = $state("");
  let certifiedBy = $state("");
  let certifiedByEmail = $state("");
  let periodStart = $state("");
  let periodEnd = $state("");

  // Auto-Period based on filtered journal
  $effect(() => {
    if (journal.length > 0) {
      const range = getJournalDateRange(journal);
      if (range.start && range.end) {
        periodStart = range.start;
        periodEnd = range.end;
      }
    }
  });

  async function loadData(bypassCache = false) {
    isLoading = true;
    error = null;

    try {
      const data = await fetchFinancialReportData(bypassCache, settings.currentTermId);
      allJournal = data.allJournal;
      allAccounts = data.allAccounts;
      allAccountsForAutocomplete = data.allAccounts;
      availableFundAccounts = data.availableFundAccounts;

      // Auto-Period
      const range = getJournalDateRange(journal);
      if (range.start && range.end) {
        periodStart = range.start;
        periodEnd = range.end;
      }
    } catch (e: any) {
      error = e.message;
    } finally {
      isLoading = false;
    }
  }

  onMount(() => {
    pageState.title = "Export Financial Report";
  });

  $effect(() => {
    settings.currentTermId;
    loadData();
  });

  async function handleGenerate() {
    isProcessing = true;
    try {
      const pStart = new Date(periodStart).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric"
      });
      const pEnd = new Date(periodEnd).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric"
      });

      await exportFinancialReportPDF({
        journal,
        accounts,
        semester: settings.currentTermRecord
          ? formatTermLabel(settings.currentTermRecord)
          : String(settings.currentTermId ?? ""),
        brandingKey: brandingState.selectedKey,
        issuedBy: issuedBy ? `${issuedBy} <${issuedByEmail}>` : "—",
        assessedBy: assessedBy ? `${assessedBy} <${assessedByEmail}>` : "—",
        certifiedBy: certifiedBy ? `${certifiedBy} <${certifiedByEmail}>` : "—",
        periodCovered: `${pStart} – ${pEnd}`,
        availableFundAccounts
      });
    } catch (e: any) {
      alert("Failed to generate report: " + e.message);
    } finally {
      isProcessing = false;
    }
  }
</script>

<div class="space-y-3 pb-20">
  <ContentHeader
    title="Export Financial Report"
    onRefresh={() => loadData(true)}
    isRefreshing={isLoading}
  />

  {#if isLoading}
    <LoadingView />
  {:else if error}
    <ErrorView {error}>
      <Button
        variant="outline"
        size="sm"
        class="mt-2"
        onclick={() => {
          return loadData();
        }}
        {isLoading}
        icon={RefreshCcw}
      >
        Try Again
      </Button>
    </ErrorView>
  {:else}
    <div class="mx-auto max-w-2xl space-y-8 {isProcessing ? 'pointer-events-none opacity-50' : ''}">
      <section class="space-y-4">
        <Label class="text-xs font-bold tracking-widest text-muted-foreground uppercase">
          1. Scope
        </Label>
        <div class="grid gap-6 rounded-2xl border bg-card p-6">
          <div class="space-y-4">
            <div class="space-y-2">
              <Label>Academic Term</Label>
              <Input
                value={settings.currentTermRecord
                  ? formatTermLabel(settings.currentTermRecord)
                  : settings.currentTermId}
                readonly
              />
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              <div class="space-y-2">
                <Label>Period Start</Label>
                <Input type="date" bind:value={periodStart} />
              </div>
              <div class="space-y-2">
                <Label>Period End</Label>
                <Input type="date" bind:value={periodEnd} />
              </div>
            </div>
          </div>
          <div class="rounded-xl bg-muted/30 p-4 text-xs">
            Found <span class="font-bold text-foreground">
              {pluralize(journal.length, "transaction", "transactions")}
            </span>
            and
            <span class="font-bold text-foreground">
              {pluralize(accounts.length, "resident record", "resident records")}
            </span>.
          </div>
        </div>
      </section>

      <section class="space-y-4">
        <Label class="text-xs font-bold tracking-widest text-muted-foreground uppercase">
          2. Signatories
        </Label>
        <div class="grid gap-6 rounded-2xl border bg-card p-6">
          <!-- Issued By -->
          <div class="space-y-3">
            <AccountCombobox
              label="Issued By"
              accounts={allAccountsForAutocomplete}
              bind:value={issuedBy}
              filter={(a) => {
                return a.termId === settings.currentTermId;
              }}
              onSelect={(a) => {
                issuedBy = a.name;
                issuedByEmail = a.email;
              }}
            />
          </div>

          <!-- Assessed By -->
          <div class="space-y-3">
            <AccountCombobox
              label="Assessed By"
              accounts={allAccountsForAutocomplete}
              bind:value={assessedBy}
              filter={(a) => {
                return a.termId === settings.currentTermId;
              }}
              onSelect={(a) => {
                assessedBy = a.name;
                assessedByEmail = a.email;
              }}
            />
          </div>

          <!-- Certified By -->
          <div class="space-y-3">
            <AccountCombobox
              label="Certified By"
              accounts={allAccountsForAutocomplete}
              bind:value={certifiedBy}
              filter={(a) => {
                return a.termId === settings.currentTermId;
              }}
              onSelect={(a) => {
                certifiedBy = a.name;
                certifiedByEmail = a.email;
              }}
            />
          </div>
        </div>
      </section>

      <Button
        size="lg"
        class="w-full gap-3 font-bold"
        onclick={handleGenerate}
        isLoading={isProcessing}
        disabled={journal.length === 0}
        icon={HandCoins}
      >
        Generate PDF
      </Button>
    </div>
  {/if}
</div>
