<script lang="ts">
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { auth } from "$state/auth.svelte";
  import { brandingState } from "$state/branding.svelte";
  import { fundAccountsState } from "$state/fund-accounts.svelte";
  import { fetchUsers } from "$api/controllers/resident-controller";
  import type { FundAccountRecord, FundAccountStatus, UserRecord } from "$lib/types";
  import ContentHeader from "$components/content/ContentHeader.svelte";
  import * as Card from "$ui/card";
  import { Input } from "$ui/input";
  import { Label } from "$ui/label";
  import { Textarea } from "$ui/textarea";
  import * as Select from "$ui/select";
  import { Combobox } from "$ui/combobox";
  import { globalDialog } from "$state/dialog.svelte";
  import { Save, Trash2 } from "@lucide/svelte";
  import { toast } from "svelte-sonner";

  let {
    mode = "new",
    initial = null
  }: {
    mode?: "new" | "edit";
    initial?: FundAccountRecord | null;
  } = $props();

  let code = $state("");
  let label = $state("");
  let shortLabel = $state("");
  let status = $state<FundAccountStatus>("ACTIVE");
  let handlerId = $state("");
  let accountNumber = $state("");
  let notes = $state("");
  let qrContents = $state("");
  let sortOrder = $state(0);

  let users = $state<UserRecord[]>([]);
  let isSaving = $state(false);
  let isDeleting = $state(false);

  const statusOptions: { value: FundAccountStatus; label: string }[] = [
    { value: "ACTIVE", label: "Active" },
    { value: "INACTIVE", label: "Inactive" },
    { value: "RETIRED", label: "Retired" }
  ];

  const handlerOptions = $derived([
    {
      value: "",
      label: brandingState.profile.issuerName || "N/A"
    },
    ...users.map((u) => ({
      value: u.id,
      label: u.displayName || u.email
    }))
  ]);

  $effect(() => {
    if (initial) {
      code = initial.code;
      label = initial.label;
      shortLabel = initial.shortLabel;
      status = initial.status;
      handlerId = initial.handlerId || "";
      accountNumber = initial.accountNumber || "";
      notes = initial.notes || "";
      qrContents = initial.qrContents || "";
      sortOrder = initial.sortOrder;
    }
  });

  onMount(async () => {
    try {
      users = await fetchUsers();
    } catch (e) {
      console.error("Failed to load users for handler selection:", e);
    }
  });

  async function handleSave() {
    if (!code.trim() || !label.trim()) {
      toast.error("Code and label are required.");
      return;
    }

    isSaving = true;
    try {
      await fundAccountsState.upsert(
        {
          id: initial?.id,
          code: code.trim().toUpperCase(),
          label: label.trim(),
          shortLabel: shortLabel.trim() || label.trim(),
          status,
          handlerId: handlerId || null,
          accountNumber: accountNumber.trim() || null,
          notes: notes.trim() || null,
          qrContents: qrContents.trim() || null,
          sortOrder: Number(sortOrder) || 0
        },
        auth.userId || null
      );
      toast.success(mode === "edit" ? "Fund account updated." : "Fund account added.");
      goto("/admin/fees/fund-accounts");
    } catch (err: any) {
      toast.error(err?.message || "Failed to save fund account.");
    } finally {
      isSaving = false;
    }
  }

  function handleDelete() {
    if (!initial?.id) {
      return;
    }
    const targetId = initial.id;
    globalDialog.confirm(
      "Delete fund account?",
      `Delete "${initial.label}"? Accounts linked to transactions or payment requests cannot be deleted. Set status to Retired instead.`,
      undefined,
      async () => {
        isDeleting = true;
        try {
          await fundAccountsState.remove(targetId);
          toast.success("Fund account deleted.");
          goto("/admin/fees/fund-accounts");
        } catch (err: any) {
          toast.error(
            err?.message || "Cannot delete fund account (it may be linked to existing records)."
          );
        } finally {
          isDeleting = false;
        }
      },
      undefined,
      {
        accept: "Delete",
        cancel: "Cancel"
      }
    );
  }
</script>

<div class="mx-auto max-w-7xl space-y-3">
  <ContentHeader
    title={mode === "edit" ? "Edit Fund Account" : "Add Fund Account"}
    onBack={() => goto("/admin/fees/fund-accounts")}
    actions={[
      ...(mode === "edit"
        ? [
            {
              label: isDeleting ? "Deleting…" : "Delete",
              icon: Trash2,
              variant: "destructive" as const,
              disabled: isSaving || isDeleting,
              onclick: handleDelete
            }
          ]
        : []),
      {
        label: isSaving ? "Saving…" : "Save",
        icon: Save,
        disabled: isSaving || isDeleting,
        onclick: handleSave
      }
    ]}
  />

  <Card.Root>
    <Card.Content class="space-y-4">
      <div class="grid gap-4 sm:grid-cols-3">
        <div class="space-y-2">
          <Label for="fa-code">Code</Label>
          <Input
            id="fa-code"
            placeholder="e.g., GCASH"
            bind:value={code}
            disabled={isSaving}
            class="font-mono uppercase"
          />
        </div>
        <div class="space-y-2">
          <Label for="fa-label">Label</Label>
          <Input
            id="fa-label"
            placeholder="e.g., G-Xchange / GCash"
            bind:value={label}
            disabled={isSaving}
          />
        </div>
        <div class="space-y-2">
          <Label for="fa-short-label">Short Label</Label>
          <Input
            id="fa-short-label"
            placeholder="e.g., GCash"
            bind:value={shortLabel}
            disabled={isSaving}
          />
        </div>
      </div>

      <div class="grid gap-4 sm:grid-cols-3">
        <div class="space-y-2">
          <Label for="fa-status">Status</Label>
          <Select.Root type="single" bind:value={status} disabled={isSaving}>
            <Select.Trigger id="fa-status" class="w-full">
              {statusOptions.find((s) => s.value === status)?.label || status}
            </Select.Trigger>
            <Select.Content>
              {#each statusOptions as opt}
                <Select.Item value={opt.value}>{opt.label}</Select.Item>
              {/each}
            </Select.Content>
          </Select.Root>
        </div>
        <div class="space-y-2">
          <Label for="fa-acct-num">Account Number</Label>
          <Input
            id="fa-acct-num"
            placeholder="Optional account or mobile number…"
            bind:value={accountNumber}
            disabled={isSaving}
          />
        </div>
        <div class="space-y-2">
          <Label for="fa-sort">Sort Order</Label>
          <Input id="fa-sort" type="number" bind:value={sortOrder} disabled={isSaving} />
        </div>
      </div>

      <div class="space-y-2">
        <Label>Handler</Label>
        <Combobox
          bind:value={handlerId}
          options={handlerOptions}
          disabled={isSaving}
          class="w-full"
        />
      </div>

      <div class="space-y-2">
        <Label for="fa-notes">Notes</Label>
        <Textarea
          id="fa-notes"
          placeholder="e.g., For water fee payments of Unit X only…"
          bind:value={notes}
          disabled={isSaving}
          rows={2}
        />
      </div>

      <div class="space-y-2">
        <Label for="fa-qr">QR Code Contents (Optional)</Label>
        <Textarea
          id="fa-qr"
          placeholder="Raw QR payload string (for future QR generation)…"
          bind:value={qrContents}
          disabled={isSaving}
          rows={2}
          class="font-mono text-xs"
        />
      </div>
    </Card.Content>
  </Card.Root>
</div>
