<script lang="ts">
  import { formatAccounting } from "$utils/formatters";
  import { formatPaymentReferences } from "$utils/parsers";
  import { translateTransactionType } from "$utils/translators";
  import { getJournalActiveItems, type JournalRecord, type PaymentRequestRecord } from "$lib/types";
  import { feeCodesState } from "$state/fee-codes.svelte";
  import { fundAccountsState } from "$state/fund-accounts.svelte";

  let {
    record,
    variant
  }: {
    record: JournalRecord | PaymentRequestRecord;
    variant: "account" | "composition" | "fundAccount" | "total";
  } = $props();

  const activeItems = $derived(getJournalActiveItems(record, feeCodesState.list));
</script>

<div class="flex flex-col">
  {#if variant === "account"}
    <div class="flex flex-col">
      <span class="font-medium">{"residentName" in record ? record.residentName : ""}</span>
      <span class="text-muted-foreground">{translateTransactionType(record.type)}</span>
    </div>
  {:else if variant === "total"}
    <div class="text-right">
      <span class="">{formatAccounting("amount" in record ? record.amount : 0)}</span>
    </div>
  {:else if variant === "fundAccount"}
    <div class="flex flex-col">
      <span class="">
        {fundAccountsState.getLabel(record.fundAccountId)}
      </span>
      <span class="text-muted-foreground">
        {("paymentReferences" in record && formatPaymentReferences(record.paymentReferences)) ||
          "No Reference Code"}
      </span>
    </div>
  {:else}
    {#each activeItems as fee}
      <div class="flex items-center justify-between">
        <span class="">{fee.name}</span>
        <span class="text-right">{formatAccounting(fee.amount)}</span>
      </div>
    {/each}
  {/if}
</div>
