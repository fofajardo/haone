import type { FundAccountRecord } from "$lib/types";
import {
  DataTableColumnHeader,
  renderComponent,
  renderSnippet,
  type ColumnDef
} from "$ui/data-table/index.js";
import { createRawSnippet } from "svelte";
import FundAccountStatusCell from "./FundAccountStatusCell.svelte";

export function createColumns(): ColumnDef<FundAccountRecord>[] {
  return [
    {
      accessorKey: "label",
      header: ({ column }) => renderComponent(DataTableColumnHeader, { column, title: "Label" }),
      cell: ({ row }) => {
        const snippet = createRawSnippet<[{ label: string }]>((p) => ({
          render: () => `<span class="font-medium">${p().label}</span>`
        }));
        return renderSnippet(snippet, { label: row.original.label });
      }
    },
    {
      accessorKey: "code",
      header: ({ column }) => renderComponent(DataTableColumnHeader, { column, title: "Code" }),
      cell: ({ row }) => {
        const snippet = createRawSnippet<[{ code: string }]>((p) => ({
          render: () => `<span class="uppercase">${p().code}</span>`
        }));
        return renderSnippet(snippet, { code: row.original.code });
      }
    },
    {
      accessorKey: "accountNumber",
      header: ({ column }) =>
        renderComponent(DataTableColumnHeader, { column, title: "Account Number" }),
      cell: ({ row }) => {
        const snippet = createRawSnippet<[{ val: string }]>((p) => ({
          render: () => `<span>${p().val}</span>`
        }));
        return renderSnippet(snippet, { val: row.original.accountNumber || "—" });
      }
    },
    {
      accessorKey: "status",
      header: ({ column }) => renderComponent(DataTableColumnHeader, { column, title: "Status" }),
      cell: ({ row }) => renderComponent(FundAccountStatusCell, { status: row.original.status })
    },
    {
      accessorKey: "sortOrder",
      header: ({ column }) =>
        renderComponent(DataTableColumnHeader, { column, title: "Order", class: "ml-auto" }),
      cell: ({ row }) => {
        const snippet = createRawSnippet<[{ order: number }]>((p) => ({
          render: () => `<div class="text-right text-muted-foreground">${p().order}</div>`
        }));
        return renderSnippet(snippet, { order: row.original.sortOrder });
      }
    }
  ];
}
