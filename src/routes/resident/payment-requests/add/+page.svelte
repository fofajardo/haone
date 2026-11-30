<script lang="ts">
  import { pageState } from "$state/page-info.svelte";
  import { feeCodesState } from "$state/fee-codes.svelte";
  import { onMount } from "svelte";
  import { addPaymentRequest } from "$api/controllers/payment-request-controller";
  import { fetchResidentStatus } from "$api/controllers/resident-controller";
  import { fetchServer } from "$utils/api-client";
  import { formatCurrency, formatAccounting } from "$utils/formatters";
  import {
    TransactionType,
    type FeeCode,
    type PaymentRequestItemRecord,
    type ResidentRecord
  } from "$lib/types";
  import { Button } from "$ui/button";
  import { Input } from "$ui/input";
  import { Label } from "$ui/label";
  import * as Card from "$ui/card";
  import { Combobox } from "$ui/combobox";
  import {
    Calendar,
    Wallet,
    Link,
    ArrowLeftToLine,
    TriangleAlert,
    HandCoins
  } from "@lucide/svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import * as Tooltip from "$ui/tooltip";
  import { Badge } from "$ui/badge";
  import ContentHeader from "$components/content/ContentHeader.svelte";
  import LoadingView from "$components/content/LoadingView.svelte";
  import ErrorView from "$components/content/ErrorView.svelte";
  import { ImageUpload } from "$components/ui/haone";

  let isLoading = $state(true);
  let isSubmitting = $state(false);
  let error = $state<string | null>(null);
  let resident = $state<ResidentRecord | null>(null);
  let fundAccountOptions = $state<{ value: string; label: string }[]>([]);
  let pendingFile = $state<File | Blob | null>(null);
  let previewUrl = $state<string | null>(null);

  let formData = $state({
    date: new Date().toISOString().split("T")[0],
    fees: {} as Record<FeeCode, string>,
    fundAccountId: "GCASH",
    proofLink: "",
    notes: ""
  });

  const totalAmount = $derived(
    feeCodesState.list.reduce(
      (sum, cfg) => sum + (parseFloat(formData.fees[cfg.id] || "0") || 0),
      0
    )
  );

  function getFeeLimit(code: FeeCode): number {
    return resident?.feeBalances?.[code]?.balance ?? 0;
  }

  function getRemainingBalance(code: FeeCode): number {
    if (!resident) {
      return 0;
    }
    return getFeeLimit(code) - (Number(formData.fees[code]) || 0);
  }

  async function loadData() {
    isLoading = true;
    error = null;
    try {
      const [statusData] = await Promise.all([fetchResidentStatus(), feeCodesState.load()]);
      resident = statusData.account;
      fundAccountOptions = statusData.fundAccountOptions;
      if (
        fundAccountOptions.length > 0 &&
        !fundAccountOptions.some((m) => m.value === formData.fundAccountId)
      ) {
        formData.fundAccountId = fundAccountOptions[0].value;
      }
      formData.fees = Object.fromEntries(feeCodesState.list.map((cfg) => [cfg.id, "0"]));
      if (!resident) {
        return;
      }
    } catch (e: any) {
      error = e.message || "Failed to load account data";
    } finally {
      isLoading = false;
    }
  }

  onMount(() => {
    pageState.title = "Add Payment Request";
    loadData();
  });

  async function handleSubmit() {
    if (!resident) {
      return;
    }

    const items: PaymentRequestItemRecord[] = feeCodesState.list
      .map((cfg) => ({
        feeCode: cfg.id,
        value: parseFloat(formData.fees[cfg.id] || "0") || 0
      }))
      .filter((item) => item.value !== 0);

    if (items.length === 0) {
      toast.error("Please enter at least one fee amount");
      return;
    }

    if (!formData.proofLink.trim()) {
      toast.error("Proof of payment is required");
      return;
    }

    try {
      if (formData.proofLink !== "PENDING_UPLOAD") {
        new URL(formData.proofLink);
      }
    } catch (e) {
      toast.error("Invalid proof of payment. Please provide a valid URL.");
      return;
    }

    const hasNonMandatory = items.some((item) => !feeCodesState.byCode[item.feeCode]?.isMandatory);

    isSubmitting = true;
    try {
      let finalProofLink = formData.proofLink;

      if (pendingFile) {
        const formDataUpload = new FormData();
        formDataUpload.append("file", pendingFile, "payment_proof.jpg");
        const data = await fetchServer("/api/upload?type=payments", {
          method: "POST",
          body: formDataUpload
        });
        finalProofLink = data.url;
      }

      await addPaymentRequest({
        id: crypto.randomUUID(),
        residentId: resident!.residentId,
        date: formData.date,
        items,
        amount: items.reduce((sum, item) => sum + item.value, 0),
        fundAccountId: formData.fundAccountId,
        type: hasNonMandatory ? TransactionType.COLLECTION_OTHERS : TransactionType.COLLECTION,
        proofLink: finalProofLink,
        status: "PENDING",
        notes: formData.notes
      });
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
      toast.success("Payment submitted successfully");
      goto("/resident/payment-requests");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      isSubmitting = false;
    }
  }
</script>

<div class="mx-auto max-w-7xl space-y-3">
  <ContentHeader title="Add Payment Request" />
  <div class="mx-auto max-w-3xl space-y-6">
    {#if isLoading}
      <LoadingView />
    {:else if error}
      <ErrorView error={error || "Account record not found."} />
    {:else}
      <Card.Root>
        <Card.Content class="space-y-8">
          <!-- General Info Section -->
          <div class="space-y-4">
            <Label
              class="flex items-center gap-2 text-xs font-bold tracking-widest text-foreground uppercase"
            >
              <Calendar class="h-3.5 w-3.5" /> General Information
            </Label>
            <div class="grid gap-6 md:grid-cols-2">
              <div class="space-y-2">
                <Label>Transaction Date</Label>
                <Input type="date" bind:value={formData.date} disabled={isSubmitting} />
              </div>
              <div class="space-y-2">
                <Label>Fund Account</Label>
                <Combobox
                  bind:value={formData.fundAccountId}
                  options={fundAccountOptions}
                  disabled={isSubmitting}
                  class="w-full"
                />
              </div>
            </div>
          </div>

          <!-- Payment Details Section -->
          <div class="space-y-4 border-t pt-4">
            <Label
              class="flex items-center gap-2 text-xs font-bold tracking-widest text-foreground uppercase"
            >
              <Wallet class="h-3.5 w-3.5" /> Payment Details
            </Label>

            <div class="space-y-6">
              {#each feeCodesState.list as cfg (cfg.id)}
                {#if cfg.isMandatory}
                  {@const limit = getFeeLimit(cfg.id)}
                  {@const newBal = getRemainingBalance(cfg.id)}
                  <div class="grid gap-4 md:grid-cols-2">
                    <div class="space-y-1.5">
                      <Label>{cfg.label}</Label>
                      <div class="flex items-center gap-2">
                        <Input
                          type="number"
                          step="0.01"
                          bind:value={formData.fees[cfg.id]}
                          disabled={isSubmitting}
                          class="text-right font-mono"
                        />
                        <Tooltip.Root>
                          <Tooltip.Trigger>
                            {#snippet child({ props })}
                              <Button
                                variant="outline"
                                size="icon"
                                class="h-9 w-9 shrink-0"
                                {...props}
                                onclick={() => (formData.fees[cfg.id] = limit.toString())}
                                disabled={limit <= 0 || isSubmitting}
                                icon={ArrowLeftToLine}
                              />
                            {/snippet}
                          </Tooltip.Trigger>
                          <Tooltip.Content>
                            <p class="text-xs font-bold">
                              Pay remaining {cfg.shortLabel.toLowerCase()} balance
                            </p>
                          </Tooltip.Content>
                        </Tooltip.Root>
                      </div>
                    </div>
                    <div class="space-y-1.5">
                      <Label>New {cfg.shortLabel} Balance</Label>
                      <div
                        class="flex h-9 items-center justify-between rounded-md bg-muted/20 px-3"
                      >
                        {#if newBal < 0}
                          <Badge variant="destructive" class="font-bold">OVERPAID</Badge>
                        {:else}
                          <span></span>
                        {/if}
                        <div
                          class="font-mono text-sm font-bold {newBal > 0
                            ? 'text-destructive'
                            : 'text-primary'}"
                        >
                          {formatAccounting(newBal)}
                        </div>
                      </div>
                    </div>
                  </div>
                {:else}
                  <div class="space-y-1.5">
                    <Label>{cfg.label}</Label>
                    <Input
                      type="number"
                      step="0.01"
                      bind:value={formData.fees[cfg.id]}
                      disabled={isSubmitting}
                      class="text-right font-mono"
                    />
                  </div>
                {/if}
              {/each}
            </div>
          </div>

          <!-- Proof & Notes Section -->
          <div class="space-y-4 border-t pt-4">
            <Label
              class="flex items-center gap-2 text-xs font-bold tracking-widest text-foreground uppercase"
            >
              <Link class="h-3.5 w-3.5" /> Verification
            </Label>
            <div class="space-y-4">
              <ImageUpload
                label="Proof of Payment"
                bind:value={formData.proofLink}
                bind:file={pendingFile}
                bind:previewUrl
                allowUrl={true}
                disabled={isSubmitting}
              />
              <div class="space-y-2">
                <Label>Remarks</Label>
                <Input
                  placeholder="Optional notes about this payment…"
                  bind:value={formData.notes}
                  disabled={isSubmitting}
                />
              </div>
            </div>
          </div>
        </Card.Content>
      </Card.Root>

      <!-- Summary Section -->
      <div class="space-y-4">
        <div
          class="flex items-start gap-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-amber-700 dark:text-amber-500"
        >
          <TriangleAlert class="mt-0.5 h-4 w-4 shrink-0" />
          <p class="text-sm font-medium">
            Once submitted, this request cannot be modified. If you make a mistake, please create a
            new request and cancel the previous one.
          </p>
        </div>

        <div class="rounded-xl border border-brand/10 bg-brand/5 p-6">
          <div class="flex">
            <div>
              <p class="text-xs font-bold tracking-widest text-brand uppercase">Total Amount</p>
              <p class="text-3xl font-black text-brand tabular-nums">
                {formatCurrency(totalAmount)}
              </p>
            </div>
          </div>
        </div>
      </div>

      <Button
        size="lg"
        class="w-full gap-3 font-bold"
        onclick={handleSubmit}
        isLoading={isSubmitting}
        icon={HandCoins}
      >
        Submit Payment
      </Button>
    {/if}
  </div>
</div>
