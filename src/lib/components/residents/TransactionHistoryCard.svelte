<script lang="ts">
  import { renderSnippet, type ColumnDef } from "$ui/data-table/index.js";
  import { formatDate, formatCurrency, pluralize } from "$utils/formatters";
  import { translateTransactionType } from "$utils/translators";
  import { fundAccountsState } from "$state/fund-accounts.svelte";
  import { type JournalRecord } from "$lib/types";
  import { createRawSnippet } from "svelte";
  import * as Card from "$ui/card";
  import { Clock, RotateCcwClockIcon } from "@lucide/svelte";
  import DataTable from "$ui/data-table/data-table.svelte";
  import EmptyView from "$components/content/EmptyView.svelte";

  interface Props {
    history: JournalRecord[];
    onRowClick?: (row: JournalRecord) => void;
    class?: string;
  }

  let { history, onRowClick, class: className }: Props = $props();

  const columns: ColumnDef<JournalRecord>[] = [
    {
      accessorKey: "date",
      header: "Date",
      cell: ({ row }) => {
        const dateSnippet = createRawSnippet<[{ record: JournalRecord }]>((p) => {
          const r = p().record;
          return {
            render: () => `
              <div class="flex flex-col">
                <span class="text-sm font-medium text-foreground">
                  ${r.creatorName}
                </span>
                <span class="text-sm font-medium text-muted-foreground"
                  >${formatDate(r.date)}</span
                >
              </div>
            `
          };
        });
        return renderSnippet(dateSnippet, { record: row.original });
      }
    },
    {
      accessorKey: "type",
      header: "Type / Fund Account",
      cell: ({ row }) => {
        const typeSnippet = createRawSnippet<[{ record: JournalRecord }]>((p) => {
          const r = p().record;
          return {
            render: () => `
              <div class="flex flex-col">
                <span class="text-sm font-medium">${translateTransactionType(r.type)}</span>
                <span class="text-sm text-muted-foreground">${fundAccountsState.getLabel(r.fundAccountId)}</span>
              </div>
            `
          };
        });
        return renderSnippet(typeSnippet, { record: row.original });
      }
    },
    {
      accessorKey: "notes",
      header: "Notes",
      cell: ({ row }) => renderSnippet(notesCell, { notes: row.original.notes })
    },
    {
      accessorKey: "amount",
      header: () => {
        const headerSnippet = createRawSnippet(() => ({
          render: () => `<div class="text-right text-sm font-medium">Amount</div>`
        }));
        return renderSnippet(headerSnippet);
      },
      cell: ({ row }) => {
        const amountSnippet = createRawSnippet<[{ amount: number }]>((p) => ({
          render: () =>
            `<div class="text-right text-sm font-medium">${formatCurrency(p().amount || 0)}</div>`
        }));
        return renderSnippet(amountSnippet, { amount: row.original.amount });
      }
    }
  ];
</script>

{#snippet notesCell({ notes }: { notes: string })}
  <p class="max-w-75 truncate text-sm leading-tight text-muted-foreground" title={notes || ""}>
    {notes || "—"}
  </p>
{/snippet}

{#if history.length > 0}
  <Card.Root class="overflow-hidden {className}">
    <Card.Header class="flex flex-row items-center justify-between bg-muted/5">
      <Card.Title class="flex items-center gap-2 text-lg">
        <RotateCcwClockIcon class="h-5 w-5" />
        Transaction History
      </Card.Title>
    </Card.Header>
    <Card.Content>
      <DataTable data={history} {columns} {onRowClick} rowId="id" />
    </Card.Content>
  </Card.Root>
{:else}
  <EmptyView
    title="No transaction history found."
    description="Transactions for this term will appear here."
  >
    {#snippet icon()}
      <Clock class="h-8 w-8 text-muted-foreground" />
    {/snippet}
  </EmptyView>
{/if}
