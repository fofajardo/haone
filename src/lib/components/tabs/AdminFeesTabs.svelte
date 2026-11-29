<script lang="ts">
  import { goto } from "$app/navigation";
  import * as Tabs from "$ui/tabs";
  import { GraduationCap, Landmark, Tags } from "@lucide/svelte";

  let {
    active = "fee-codes"
  }: {
    active?: "fee-codes" | "terms" | "fund-accounts";
  } = $props();

  function handleTabChange(value: string) {
    if (value === "fee-codes") {
      goto("/admin/fees");
    } else if (value === "terms") {
      goto("/admin/fees/terms");
    } else if (value === "fund-accounts") {
      goto("/admin/fees/fund-accounts");
    }
  }
</script>

<Tabs.Root value={active} onValueChange={handleTabChange}>
  <Tabs.List>
    <Tabs.Trigger value="fee-codes" class="flex items-center gap-1.5">
      <Tags class="h-3.5 w-3.5" />
      Fee Codes
    </Tabs.Trigger>
    <Tabs.Trigger value="terms" class="flex items-center gap-1.5">
      <GraduationCap class="h-3.5 w-3.5" />
      Terms
    </Tabs.Trigger>
    <Tabs.Trigger value="fund-accounts" class="flex items-center gap-1.5">
      <Landmark class="h-3.5 w-3.5" />
      Fund Accounts
    </Tabs.Trigger>
  </Tabs.List>
</Tabs.Root>
