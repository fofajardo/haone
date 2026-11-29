<script lang="ts">
  import * as Card from "$ui/card";
  import { Button } from "$ui/button";
  import { CircleAlert } from "@lucide/svelte";

  let {
    error,
    onRetry
  }: {
    error: string;
    onRetry: () => void;
  } = $props();
</script>

<Card.Root class="w-full max-w-sm shadow-none ring-0 sm:shadow-sm sm:ring-1 sm:ring-destructive/50">
  <Card.Header class="text-center">
    <CircleAlert class="mx-auto mb-3 h-10 w-10 text-destructive" />
    <Card.Title class="text-destructive">Error</Card.Title>
    <Card.Description>{error}</Card.Description>
  </Card.Header>
  <Card.Footer>
    <Button onclick={onRetry} variant="outline" class="w-full">Retry</Button>
  </Card.Footer>
</Card.Root>
