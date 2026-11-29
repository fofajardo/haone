<script lang="ts">
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import { fundAccountsState } from "$state/fund-accounts.svelte";
  import FundAccountForm from "../FundAccountForm.svelte";
  import LoadingView from "$components/content/LoadingView.svelte";
  import ErrorView from "$components/content/ErrorView.svelte";
  import { Button } from "$ui/button";

  const accountId = $derived(page.params.id ?? "");
  const account = $derived(fundAccountsState.byId[accountId] ?? null);

  let isLoading = $state(true);
  let errorMessage = $state("");

  onMount(async () => {
    try {
      await fundAccountsState.load(true);
      if (!fundAccountsState.byId[accountId]) {
        errorMessage = "Fund account not found.";
      }
    } catch (err: any) {
      errorMessage = err?.message || "Failed to load fund account.";
    } finally {
      isLoading = false;
    }
  });
</script>

{#if isLoading}
  <LoadingView />
{:else if errorMessage || !account}
  <ErrorView error={errorMessage || "Fund account not found."}>
    <Button variant="outline" size="sm" onclick={() => goto("/admin/fees/fund-accounts")}>
      Back to Fund Accounts
    </Button>
  </ErrorView>
{:else}
  <FundAccountForm mode="edit" initial={account} />
{/if}
