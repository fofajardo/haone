<script lang="ts">
  import { auth } from "$state/auth.svelte";
  import { onMount } from "svelte";
  import { Button } from "$ui/button";
  import { Tour, type TourStep } from "$ui/tour";
  import {
    RefreshCcw,
    Wallet,
    WashingMachine,
    Banknote,
    Trophy,
    House,
    Settings,
    Megaphone,
    BookUser,
    Refrigerator,
    ListOrdered
  } from "@lucide/svelte";
  import AnnouncementsSection from "$components/dashboard/AnnouncementsSection.svelte";
  import RecentActivityCard from "$components/dashboard/RecentActivityCard.svelte";
  import { formatTermLabel } from "$utils/formatters";
  import { pageState } from "$state/page-info.svelte";
  import DashboardActionCard from "$components/dashboard/DashboardActionCard.svelte";
  import OnboardingChecklist from "$components/dashboard/OnboardingChecklist.svelte";
  import type { ResidentStatus } from "$state/resident-state.svelte";
  import { getResidentOnboarding } from "$state/onboarding-progress.svelte";
  import {
    fetchResidentStatus,
    isResidentRouteAllowed
  } from "$api/controllers/resident-controller";
  import { getCustomServices } from "$lib/services";
  import { namecase } from "@compwright/namecase";
  import { settings } from "$state/settings.svelte";
  import ErrorView from "$components/content/ErrorView.svelte";

  let status = $state<ResidentStatus | null>(null);
  let isLoading = $state(true);
  let error = $state<string | null>(null);

  async function loadData(bypassCache = false) {
    isLoading = true;
    error = null;
    try {
      status = await fetchResidentStatus(settings.currentTermId, bypassCache);
    } catch (e: any) {
      error = e.message;
    } finally {
      isLoading = false;
    }
  }

  const allActions = [
    {
      title: "Finance",
      description: "View your financial standing and history.",
      href: "/resident/finance",
      icon: Wallet
    },
    {
      title: "Occupancy",
      description: "View your current room details and history.",
      href: "/resident/occupancy",
      icon: House
    },
    {
      title: "Laundry",
      description: "Book and manage your laundry reservations.",
      href: "/resident/laundry",
      icon: WashingMachine
    },
    {
      title: "Fridge",
      description: "Browse inventory and store items in the shared fridge.",
      href: "/resident/fridge",
      icon: Refrigerator
    },
    {
      title: "Payment Requests",
      description: "Upload your transaction entries for verification.",
      href: "/resident/payment-requests",
      icon: Banknote
    },
    ...getCustomServices("resident").map((s) => ({
      title: s.title,
      description: s.description || "",
      href: s.url,
      icon: s.icon
    })),
    {
      title: "Announcements",
      description: "View updates and announcements from house council officers.",
      href: "/resident/announcements",
      icon: Megaphone
    },
    {
      title: "Achievements",
      description: "View your earned achievements and badges.",
      href: "/resident/achievements",
      icon: Trophy
    },
    {
      title: "Leaderboards",
      description: "View achievement leaderboards and resident rankings.",
      href: "/resident/leaderboards",
      icon: ListOrdered
    },
    {
      title: "Officers",
      description: "View profiles and contacts of house council officers.",
      href: "/resident/officers",
      icon: BookUser
    },
    {
      title: "Settings",
      description: "Customize your profile and application preferences.",
      href: "/resident/settings",
      icon: Settings
    }
  ];

  const actions = $derived.by(() => {
    const type = status?.account?.type || "";
    const room = status?.account?.room || "";
    return allActions.filter((tool) => isResidentRouteAllowed(tool.href, type, room));
  });

  const onboarding = getResidentOnboarding();
  const tourTask = $derived(
    onboarding.checklist?.tasks.find((task) => task.action?.type === "start-tour")
  );
  const tourSteps = $derived<TourStep[]>(
    (onboarding.checklist?.tourSteps ?? []).map((step) => ({
      title: step.title,
      description: step.description,
      target: () => document.getElementById(step.target)
    }))
  );
  const canStartTour = $derived(!!tourTask && tourSteps.length > 0);
  let tourOpen = $state(false);
  let tourStep = $state(0);

  function startTour() {
    if (isLoading) return;
    tourStep = 0;
    tourOpen = true;
  }

  function finishTour() {
    const { checklist, progress } = onboarding;
    if (!checklist || !progress) return;

    for (const task of checklist.tasks) {
      if (
        task.completion?.type === "event" &&
        task.completion.event === "tour-finished" &&
        progress.taskStatus(task) !== "completed"
      ) {
        progress.save({ type: "setTaskStatus", taskId: task.id, status: "completed" });
      }
    }
  }

  function skipTour() {
    const progress = onboarding.progress;
    if (
      progress &&
      tourTask &&
      !tourTask.required &&
      progress.taskStatus(tourTask) !== "completed"
    ) {
      progress.save({ type: "setTaskStatus", taskId: tourTask.id, status: "skipped" });
    }
  }

  onMount(() => {
    pageState.title = "Dashboard";
    pageState.isTopLevel = true;
  });

  $effect(() => {
    settings.currentTermId;
    loadData();
  });
</script>

<div class="mx-auto max-w-7xl space-y-8">
  <!-- Header Section -->
  <div id="dashboard-welcome" class="mb-5 flex items-start justify-between">
    <div id="dashboard-status" tabindex="-1">
      <h1 class="mb-2 text-4xl font-bold tracking-tight">
        Welcome back, {namecase(auth.preferredName)}
      </h1>
      <div>
        View your profile, track your financial standing, and manage your clearance for <span
          class="font-semibold"
        >
          {settings.currentTermRecord
            ? formatTermLabel(settings.currentTermRecord)
            : settings.currentTermId || "Active Term"}
        </span>.
      </div>
    </div>
    <Button
      variant="ghost"
      size="icon"
      class="h-10 w-10 text-muted-foreground hover:text-foreground"
      onclick={() => loadData(true)}
      {isLoading}
      icon={RefreshCcw}
      title="Refresh"
    />
  </div>

  {#if error}
    <ErrorView {error}>
      <Button onclick={() => loadData()} class="mt-4" {isLoading} icon={RefreshCcw}>Retry</Button>
    </ErrorView>
  {/if}

  {#if onboarding.checklist && onboarding.progress}
    <OnboardingChecklist
      config={onboarding.checklist}
      progress={onboarding.progress}
      onStartTour={canStartTour && !isLoading ? startTour : undefined}
    />
  {/if}

  <div class="mt-6 grid min-w-0 gap-8 lg:grid-cols-3">
    <!-- Recent Transactions (1 col) -->
    <div class="min-w-0">
      <RecentActivityCard {status} />
    </div>
    <!-- Announcements Section (2 cols) -->
    <div id="dashboard-announcements" class="min-w-0 lg:col-span-2">
      <AnnouncementsSection />
    </div>
  </div>

  <!-- Tools Section (3 cols) -->
  <div id="dashboard-tools" class="my-6 space-y-6">
    <h2 class="h2-base">Tools</h2>
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {#each actions as tool}
        <DashboardActionCard {...tool} />
      {/each}
    </div>
  </div>
</div>

{#if canStartTour}
  <Tour
    bind:open={tourOpen}
    bind:current={tourStep}
    steps={tourSteps}
    restoreFocus={() => document.getElementById("dashboard-status")}
    onfinish={finishTour}
    onskip={skipTour}
  />
{/if}
