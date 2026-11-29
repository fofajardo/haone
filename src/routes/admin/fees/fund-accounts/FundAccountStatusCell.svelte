<script lang="ts">
  import { Badge } from "$ui/badge";
  import type { FundAccountStatus } from "$lib/types";

  let { status }: { status: FundAccountStatus } = $props();

  const statusClass = $derived(
    status === "ACTIVE"
      ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600"
      : status === "INACTIVE"
        ? "border-amber-500/20 bg-amber-500/10 text-amber-600"
        : "border-border bg-muted text-muted-foreground"
  );
</script>

<Badge variant="outline" class="font-bold uppercase {statusClass}">
  {status}
</Badge>
