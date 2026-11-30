<script lang="ts">
  import AppShell from "$components/nav/AppShell.svelte";
  import { auth } from "$state/auth.svelte";
  import { isAdminRouteAllowed } from "$lib/auth/permissions";
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import { globalDialog } from "$state/dialog.svelte";

  let { children } = $props();

  const isLoading = $derived(
    (!auth.isAuthenticated && page.url.pathname !== "/sign-in") || !auth.canAdmin
  );

  // Redirect logic
  $effect(() => {
    if (auth.isAuthenticated) {
      if (auth.ability.cannot("access", "App")) {
        auth.signOut();
        globalDialog.show(
          "Account Suspended",
          "Your account has been suspended. Please contact an administrator."
        );
        goto("/sign-in");
        return;
      }
      if (!auth.canAdmin) {
        goto("/resident");
        return;
      }
      if (!isAdminRouteAllowed(page.url.pathname, auth.ability)) {
        goto("/admin");
        return;
      }
      return;
    }

    // Save path for restoration
    auth.redirectTo = page.url.pathname + page.url.search;
    goto("/sign-in");
  });
</script>

<AppShell {isLoading}>
  {@render children()}
</AppShell>
