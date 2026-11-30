<script lang="ts">
  import {
    PERMISSION_DEFINITIONS,
    PERMISSION_PRESETS,
    type PermissionDefinition
  } from "$lib/auth/permissions";
  import { Badge } from "$ui/badge";
  import { Button } from "$ui/button";
  import * as Card from "$ui/card";
  import { Checkbox } from "$ui/checkbox";
  import { Label } from "$ui/label";
  import { Shield } from "@lucide/svelte";

  let {
    permissions = $bindable<string[]>([])
  }: {
    permissions?: string[];
  } = $props();

  const groups = $derived.by(() => {
    const map = new Map<string, PermissionDefinition[]>();
    for (const def of PERMISSION_DEFINITIONS) {
      const list = map.get(def.group) || [];
      list.push(def);
      map.set(def.group, list);
    }
    return Array.from(map.entries());
  });

  const hasWildcard = $derived(permissions.includes("*"));

  function togglePermission(key: string) {
    if (permissions.includes(key)) {
      permissions = permissions.filter((k) => k !== key);
    } else {
      permissions = [...permissions, key];
    }
  }

  function applyPreset(presetId: string) {
    const preset = PERMISSION_PRESETS.find((p) => p.id === presetId);
    if (!preset) {
      return;
    }
    const existingRestrictions = permissions.filter((p) => p.startsWith("!"));
    permissions = [...new Set([...preset.permissions, ...existingRestrictions])];
  }
</script>

<Card.Root>
  <Card.Header>
    <Card.Title class="flex items-center gap-2 text-lg">
      <Shield class="h-5 w-5" />
      Access Control
    </Card.Title>
  </Card.Header>

  <Card.Content class="space-y-6">
    <!-- Presets -->
    <div class="space-y-2">
      <Label class="text-xs font-semibold text-muted-foreground uppercase">Apply Preset</Label>
      <div class="flex flex-wrap gap-2">
        {#each PERMISSION_PRESETS as preset (preset.id)}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onclick={() => applyPreset(preset.id)}
            title={preset.description}
          >
            {preset.label}
          </Button>
        {/each}
      </div>
    </div>

    <!-- Grouped Permissions (single column) -->
    <div class="grid grid-cols-1 gap-4">
      {#each groups as [groupName, defs] (groupName)}
        <div class="space-y-3 rounded-lg border border-border p-4">
          <div class="flex items-center justify-between">
            <h4 class="text-xs font-bold tracking-wider text-muted-foreground uppercase">
              {groupName}
            </h4>
            {#if groupName === "Restrictions"}
              <Badge variant="destructive" class="text-[10px]">Deny</Badge>
            {/if}
          </div>
          <div class="space-y-2.5">
            {#each defs as def (def.key)}
              {@const checked = permissions.includes(def.key)}
              {@const disabled = hasWildcard && def.key !== "*" && !def.isRestriction}
              <label
                class="flex cursor-pointer items-start gap-2.5 text-sm {disabled
                  ? 'opacity-50'
                  : ''}"
              >
                <Checkbox
                  {checked}
                  {disabled}
                  onCheckedChange={() => togglePermission(def.key)}
                  class="mt-0.5"
                />
                <div class="leading-tight">
                  <div class="font-medium text-foreground">{def.label}</div>
                  <div class="text-xs text-muted-foreground">{def.description}</div>
                </div>
              </label>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  </Card.Content>
</Card.Root>
