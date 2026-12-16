<script lang="ts">
  import AppShell from "$components/nav/AppShell.svelte";
  import { auth } from "$state/auth.svelte";
  import { residentState } from "$state/resident-state.svelte";
  import { onMount, untrack } from "svelte";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import { isResidentRouteAllowed } from "$api/controllers/resident-controller";
  import { getOnboardingChecklist } from "$components/dashboard/onboarding-checklist";
  import { brandingState } from "$state/branding.svelte";
  import { OnboardingProgress, setResidentOnboarding } from "$state/onboarding-progress.svelte";
  import { Button } from "$ui/button";

  let { children } = $props();
  let isLoadingAuth = $state(true);

  const residentId = $derived(auth.userId);
  const onboardingProgress = $derived(residentId ? new OnboardingProgress() : null);
  const onboarding = $derived.by(() => {
    const current = residentState.status;
    if (!current?.hasActiveAccount || !current.account || !current.systemActiveTerm) return null;
    if (current.account.termId !== current.systemActiveTerm.termId) return null;
    if (residentState.needsOnboarding) return null;
    return getOnboardingChecklist(brandingState.profile.onboarding, current.account.type);
  });

  setResidentOnboarding({
    get checklist() {
      return onboarding;
    },
    get progress() {
      return onboardingProgress?.loadStatus === "ready" ? onboardingProgress : null;
    }
  });

  function loadOnboardingProgress() {
    if (onboardingProgress && residentId) {
      void onboardingProgress.load(residentId, brandingState.selectedKey);
    }
  }

  $effect(() => {
    if (isLoadingAuth || !onboarding || !residentId) return;
    untrack(loadOnboardingProgress);
  });

  const isGuardedService = $derived.by(() => {
    if (!onboarding?.blockServices) return false;
    const pathname = page.url.pathname;
    return onboarding.blockedPaths.some(
      (path) => pathname === path || pathname.startsWith(`${path}/`)
    );
  });

  const waitingForProgress = $derived(
    isGuardedService &&
      (!onboardingProgress ||
        onboardingProgress.loadStatus === "idle" ||
        onboardingProgress.loadStatus === "loading")
  );
  const progressLoadFailed = $derived(
    onboarding !== null && onboardingProgress?.loadStatus === "error"
  );
  const blockedByChecklist = $derived(
    isGuardedService &&
      onboarding !== null &&
      onboardingProgress?.loadStatus === "ready" &&
      !onboardingProgress.allRequiredDone(onboarding.tasks)
  );

  const isLoading = $derived(
    isLoadingAuth ||
      (auth.isAuthenticated && !residentState.status) ||
      (!auth.isAuthenticated && page.url.pathname !== "/sign-in")
  );

  onMount(async () => {
    try {
      if (auth.isAuthenticated) {
        await residentState.refresh();
      }
    } finally {
      isLoadingAuth = false;
    }
  });

  // Redirect logic
  $effect(() => {
    if (isLoadingAuth) return;

    const pathname = page.url.pathname as string;
    const isSignInPage = pathname === "/sign-in";

    if (!auth.isAuthenticated && !isSignInPage) {
      auth.redirectTo = page.url.pathname + page.url.search;
      goto("/sign-in");
      return;
    }

    if (auth.isAuthenticated) {
      if (auth.isInstanceAdmin && pathname.startsWith("/resident")) {
        goto("/admin");
        return;
      }

      if (auth.ability.cannot("access", "App")) {
        auth.signOut();
        goto("/sign-in");
        return;
      }
      if (blockedByChecklist) {
        goto("/resident", { replaceState: true });
        return;
      }
      if (
        page.url.pathname.startsWith("/resident/achievements") &&
        auth.ability.cannot("view", "Achievement")
      ) {
        goto("/resident");
        return;
      }
      if (
        page.url.pathname.startsWith("/resident/payment-requests/add") &&
        auth.ability.cannot("submit", "PaymentRequest")
      ) {
        goto("/resident/payment-requests");
        return;
      }
      if (residentState.status) {
        if (residentState.needsOnboarding) {
          goto("/onboarding");
          return;
        }

        const reservationType =
          residentState.status?.account?.type ||
          residentState.status?.currEntry?.reservationType ||
          "";
        const room = residentState.status?.account?.room || "";
        if (!isResidentRouteAllowed(pathname, reservationType, room)) {
          goto("/resident");
          return;
        }
      }
    }
  });
</script>

<AppShell isLoading={isLoading || waitingForProgress}>
  {#if progressLoadFailed && (isGuardedService || page.url.pathname === "/resident")}
    <div class="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3">
      <p role="alert" class="text-sm">Couldn’t load your onboarding progress.</p>
      <Button variant="outline" size="sm" onclick={loadOnboardingProgress}>Retry</Button>
    </div>
  {/if}

  {#if !blockedByChecklist && (!isGuardedService || (!waitingForProgress && !progressLoadFailed))}
    {@render children()}
  {/if}
</AppShell>
