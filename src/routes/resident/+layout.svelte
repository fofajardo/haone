<script lang="ts">
  import AppShell from "$components/nav/AppShell.svelte";
  import { auth } from "$state/auth.svelte";
  import { residentState } from "$state/resident-state.svelte";
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import { isResidentRouteAllowed } from "$api/controllers/resident-controller";
  import { getOnboardingChecklist } from "$components/dashboard/onboarding-checklist";
  import { brandingState } from "$state/branding.svelte";
  import { OnboardingProgress, setResidentOnboarding } from "$state/onboarding-progress.svelte";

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
      return onboardingProgress;
    }
  });

  const blockedByChecklist = $derived.by(() => {
    const checklist = onboarding;
    const progress = onboardingProgress;
    if (!checklist?.blockServices || !progress) return false;

    const pathname = page.url.pathname;
    return (
      checklist.blockedPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`)) &&
      !progress.allRequiredDone(checklist.tasks)
    );
  });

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

<AppShell {isLoading}>
  {#if !blockedByChecklist}
    {@render children()}
  {/if}
</AppShell>
