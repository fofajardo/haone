<script lang="ts">
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { fundAccountsState } from "$state/fund-accounts.svelte";
  import ContentHeader from "$components/content/ContentHeader.svelte";
  import AdminFeesTabs from "$components/tabs/AdminFeesTabs.svelte";
  import LoadingView from "$components/content/LoadingView.svelte";
  import ErrorView from "$components/content/ErrorView.svelte";
  import EmptyView from "$components/content/EmptyView.svelte";
  import { Button } from "$ui/button";
  import DataTable from "$ui/data-table/data-table.svelte";
  import { Plus, Landmark } from "@lucide/svelte";
  import { createColumns } from "./columns";

  const columns = createColumns();

  let isLoading = $state(true);
  let errorMessage = $state("");

  async function loadFundAccounts(force = false) {
    isLoading = true;
    errorMessage = "";
    try {
      await fundAccountsState.load(force);
    } catch (err: any) {
      errorMessage = err?.message || "Failed to load fund accounts.";
    } finally {
      isLoading = false;
    }
  }

  onMount(() => loadFundAccounts(true));
</script>

<div class="mx-auto max-w-7xl space-y-3">
  <ContentHeader
    title="Fees"
    isTopLevel={true}
    onRefresh={() => loadFundAccounts(true)}
    isRefreshing={isLoading}
    actions={[
      {
        label: "Add",
        icon: Plus,
        onclick: () => goto("/admin/fees/fund-accounts/new")
      }
    ]}
  >
    {#snippet tabs()}
      <AdminFeesTabs active="fund-accounts" />
    {/snippet}
  </ContentHeader>

  {#if isLoading && fundAccountsState.list.length === 0}
    <LoadingView />
  {:else if errorMessage}
    <ErrorView error={errorMessage}>
      <Button variant="outline" size="sm" onclick={() => loadFundAccounts(true)}>Retry</Button>
    </ErrorView>
  {:else if fundAccountsState.list.length === 0}
    <EmptyView
      title="No fund accounts configured"
      description="Add your first fund account to track where payments are received."
    >
      {#snippet icon()}
        <Landmark class="size-8 text-muted-foreground/50" />
      {/snippet}
    </EmptyView>
  {:else}
    <DataTable
      {columns}
      data={fundAccountsState.list}
      rowId="id"
      onRowClick={(account) => goto(`/admin/fees/fund-accounts/${account.id}`)}
      sorting={[{ id: "sortOrder", desc: false }]}
    />
  {/if}
</div>
