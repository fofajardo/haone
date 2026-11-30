<script lang="ts">
  import * as Card from "$ui/card";
  import { Label } from "$ui/label";
  import { formatCurrency, formatAmount } from "$utils/formatters";
  import { CreditCard, Wallet } from "@lucide/svelte";
  import { feeCodesState } from "$state/fee-codes.svelte";
  import type { ResidentRecord } from "$lib/types";

  interface Props {
    account: ResidentRecord;
    class?: string;
    hideCard?: boolean;
    actions?: import("svelte").Snippet;
  }

  let { account, class: className, hideCard = false, actions }: Props = $props();

  const mandatoryFees = $derived(feeCodesState.list.filter((c) => c.isMandatory));
</script>

{#snippet financialContent()}
  <div class="space-y-6">
    {#each mandatoryFees as cfg (cfg.id)}
      {@const fb = account.feeBalances?.[cfg.id]}
      <div class="space-y-3">
        <div class="pb-1">
          <Label
            class="flex items-center gap-1.5 text-xs font-bold tracking-widest text-muted-foreground uppercase"
          >
            <span
              class="inline-block h-2.5 w-2.5 rounded-full"
              style="background-color: {cfg.color};"
            ></span>
            {cfg.label}
          </Label>
        </div>
        <div
          class="grid grid-cols-4 gap-2 text-center text-xs font-bold text-muted-foreground uppercase"
        >
          <div class="flex flex-col gap-0.5">
            <span>Base</span>
            <span class="text-foreground">{formatAmount(fb?.base ?? 0)}</span>
          </div>
          <div class="flex flex-col gap-0.5">
            <span>Paid</span>
            <span class="text-foreground">{formatAmount(fb?.paid ?? 0)}</span>
          </div>
          <div class="flex flex-col gap-0.5">
            <span>Waived</span>
            <span class="text-foreground">{formatAmount(fb?.waived ?? 0)}</span>
          </div>
          <div class="flex flex-col gap-0.5">
            <span>Balance</span>
            <span class="text-foreground {(fb?.balance ?? 0) < 0 ? 'text-primary' : ''}">
              {formatAmount(fb?.balance ?? 0)}
            </span>
          </div>
        </div>
      </div>
    {/each}

    <div class="flex flex-col gap-1 pt-2">
      <Label
        class="flex items-center gap-1.5 text-xs font-bold tracking-widest text-muted-foreground uppercase"
      >
        <Wallet class="h-3 w-3" /> Total Amount Due
      </Label>
      <div class="text-left">
        <p
          class="text-xl font-bold tabular-nums {account.bal < 0
            ? 'text-primary'
            : 'text-foreground'}"
        >
          {formatCurrency(account.bal)}
        </p>
      </div>
    </div>
  </div>
{/snippet}

{#if hideCard}
  <div class={className}>
    {@render financialContent()}
  </div>
{:else}
  <Card.Root class="flex h-full flex-col {className}">
    <Card.Header>
      <Card.Title class="flex items-center gap-2 text-lg">
        <CreditCard class="h-5 w-5" />
        Financial Standing
      </Card.Title>
    </Card.Header>
    <Card.Content class="flex-1">
      {@render financialContent()}
    </Card.Content>
    {#if actions}
      <Card.Footer>
        {@render actions()}
      </Card.Footer>
    {/if}
  </Card.Root>
{/if}
