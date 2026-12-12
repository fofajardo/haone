<script lang="ts">
  import { onMount } from "svelte";
  import { Button } from "$ui/button";
  import { Save } from "@lucide/svelte";
  import ContentHeader from "$components/content/ContentHeader.svelte";
  import LoadingView from "$components/content/LoadingView.svelte";
  import { addOfficer, fetchOfficers } from "$api/controllers/officer-controller";
  import { fetchResidents } from "$api/controllers/resident-controller";
  import { brandingState } from "$state/branding.svelte";
  import type { OfficerRecord, ResidentRecord } from "$lib/types";
  import { OfficerStatus } from "$lib/types";
  import { toast } from "svelte-sonner";
  import { Label } from "$ui/label";
  import { Input } from "$ui/input";
  import { Combobox } from "$ui/combobox";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { pageState } from "$state/page-info.svelte";
  import * as Card from "$ui/card";

  import { formatTermLabel } from "$utils/formatters";
  import { settings } from "$state/settings.svelte";

  let residents = $state<ResidentRecord[]>([]);
  let officers = $state<OfficerRecord[]>([]);
  let isLoading = $state(true);
  let isSaving = $state(false);

  let newOfficerData = $state({
    residentId: page.url.searchParams.get("residentId") || "",
    position: page.url.searchParams.get("position") || "",
    committee: ""
  });

  async function loadData() {
    isLoading = true;
    try {
      [residents, officers] = await Promise.all([
        fetchResidents(false, settings.currentTermId),
        fetchOfficers()
      ]);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      isLoading = false;
    }
  }

  onMount(() => {
    pageState.title = "Add Officer";
  });

  $effect(() => {
    settings.currentTermId;
    loadData();
  });

  const positions = $derived(
    (brandingState.profile.officerPositions as { title: string; limit: number }[]) || []
  );

  const availablePositions = $derived.by(() => {
    return positions.map((p) => {
      const currentCount = officers.filter(
        (o) => o.position === p.title && o.termId === settings.currentTermId
      ).length;
      const isFull = p.limit > 0 && currentCount >= p.limit;
      return {
        label: p.title + (p.limit > 0 ? ` (${currentCount}/${p.limit})` : ""),
        value: p.title,
        disabled: isFull
      };
    });
  });

  const residentOptions = $derived(
    residents
      .filter((r) => r.termId === settings.currentTermId)
      .map((r) => ({
        label: `${r.name} (${r.room}${r.bed})`,
        value: r.residentId
      }))
  );

  async function handleAddOfficer() {
    if (!newOfficerData.residentId || !newOfficerData.position) {
      toast.error("Please select a resident and a position");
      return;
    }

    const resident = residents.find((r) => r.residentId === newOfficerData.residentId);
    if (!resident) {
      return;
    }

    isSaving = true;
    try {
      await addOfficer({
        residentId: resident.residentId,
        position: newOfficerData.position,
        name: resident.name,
        termId: settings.currentTermId,
        committee: newOfficerData.committee,
        id: "",
        status: OfficerStatus.ACTIVE
      });
      toast.success("Officer added successfully");
      goto("/admin/residents/officers");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      isSaving = false;
    }
  }
</script>

<div class="mx-auto max-w-7xl space-y-3">
  <ContentHeader title="Add Officer" />

  {#if isLoading}
    <LoadingView />
  {:else}
    <Card.Root class="mx-auto max-w-2xl">
      <Card.Header>
        <Card.Title>Officer Details</Card.Title>
        <Card.Description>
          Assign a resident to an officer position for {settings.currentTermRecord
            ? formatTermLabel(settings.currentTermRecord)
            : settings.currentTermId}.
        </Card.Description>
      </Card.Header>
      <Card.Content class="space-y-6">
        <div class="space-y-2">
          <Label>Resident</Label>
          <Combobox
            options={residentOptions}
            bind:value={newOfficerData.residentId}
            placeholder="Select resident…"
          />
        </div>

        <div class="space-y-2">
          <Label>Position</Label>
          <Combobox
            options={availablePositions}
            bind:value={newOfficerData.position}
            placeholder="Select position…"
          />
        </div>

        <div class="space-y-2">
          <Label>Committee (Optional)</Label>
          <Input bind:value={newOfficerData.committee} placeholder="e.g., Information" />
        </div>
      </Card.Content>
      <Card.Footer class="justify-end gap-2 border-t pt-6">
        <Button onclick={handleAddOfficer} isLoading={isSaving} icon={Save}>Assign</Button>
      </Card.Footer>
    </Card.Root>
  {/if}
</div>
