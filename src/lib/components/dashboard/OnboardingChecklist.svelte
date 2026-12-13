<script lang="ts">
  import { untrack } from "svelte";
  import { cubicOut } from "svelte/easing";
  import { slide } from "svelte/transition";
  import { prefersReducedMotion } from "svelte/motion";
  import { Check, ChevronDown, Minus } from "@lucide/svelte";
  import { Badge } from "$ui/badge";
  import { Button } from "$ui/button";
  import * as Card from "$ui/card";
  import * as Collapsible from "$ui/collapsible";
  import { Progress } from "$ui/progress";
  type OnboardingTask = { id: string; title: string; description: string; required: boolean };

  type OnboardingChecklistConfig = {
    title: string;
    description: string;
    tasks: OnboardingTask[];
    display: {
      startMinimized: boolean;
      autoExpandNextTask: boolean;
      allowMinimize: boolean;
      allowDismissWhenComplete: boolean;
    };
  };

  type OnboardingProgress = {
    taskStatus(task: OnboardingTask): "completed" | "skipped" | undefined;
    allRequiredDone(tasks: OnboardingTask[]): boolean;
  };

  let {
    config,
    progress
  }: {
    config: OnboardingChecklistConfig;
    progress: OnboardingProgress;
  } = $props();

  const id = $props.id();
  const nextTaskId = $derived(config.tasks.find((task) => !progress.taskStatus(task))?.id);
  let openTask = $state<{ id: string | null; nextTaskId?: string }>();
  const expandedId = $derived(
    openTask && openTask.nextTaskId === nextTaskId
      ? openTask.id
      : config.display.autoExpandNextTask
        ? nextTaskId
        : null
  );
  let minimized = $state(untrack(() => config.display.startMinimized));
  let dismissed = $state(false);

  const applicableTasks = $derived(
    config.tasks.filter((task) => task.required || progress.taskStatus(task) !== "skipped")
  );
  const completedCount = $derived(
    applicableTasks.filter((task) => progress.taskStatus(task) === "completed").length
  );
  const percentage = $derived(
    applicableTasks.length ? Math.round((completedCount / applicableTasks.length) * 100) : 100
  );
  const allRequiredDone = $derived(progress.allRequiredDone(config.tasks));
  const accordionTransition = $derived({
    duration: prefersReducedMotion.current ? 0 : 200,
    easing: cubicOut
  });
</script>

{#snippet completedIndicator()}
  <span
    class="grid size-5 shrink-0 place-items-center rounded-full border border-brand text-brand"
    aria-hidden="true"
  >
    <Check class="size-3.5" />
  </span>
{/snippet}

{#if !dismissed}
  <section aria-labelledby="{id}-title" out:slide={accordionTransition}>
    <Collapsible.Root open={!minimized} onOpenChange={(open) => (minimized = !open)}>
      <Card.Root class="gap-2.5 py-4">
        <Card.Header class="px-4 sm:px-5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <h2 id="{id}-title" class="text-xl leading-tight font-bold wrap-break-word">
                {config.title}
              </h2>
              {#if config.description}
                <Card.Description class="mt-0.5">{config.description}</Card.Description>
              {/if}
            </div>
            {#if config.display.allowMinimize}
              <Collapsible.Trigger
                aria-label={minimized
                  ? "Expand onboarding checklist"
                  : "Minimize onboarding checklist"}
                class="group inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-hidden hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <ChevronDown
                  class="size-4 transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </Collapsible.Trigger>
            {/if}
          </div>
        </Card.Header>
        <Card.Content class="space-y-2 px-4 sm:px-5">
          <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span class="text-muted-foreground" aria-live="polite">
              {completedCount} of {applicableTasks.length} tasks completed
            </span>
            <span class="font-semibold text-brand tabular-nums">{percentage}%</span>
          </div>
          <Progress value={percentage} aria-label="Onboarding progress" />
          <Collapsible.Content forceMount>
            {#if !minimized}
              <div transition:slide={accordionTransition}>
                <ul class="mt-1">
                  {#each config.tasks as task (task.id)}
                    {@const status = progress.taskStatus(task)}
                    {@const canExpand = status !== "completed"}
                    {@const expanded = canExpand && expandedId === task.id}
                    <li
                      class={[
                        "rounded-lg transition-colors motion-reduce:transition-none",
                        expanded && "bg-muted/40"
                      ]}
                    >
                      {#if !canExpand}
                        <div class="flex items-center gap-2.5 px-2.5 py-1.5 text-sm">
                          {@render completedIndicator()}
                          <span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                            <span
                              class="font-medium wrap-break-word text-muted-foreground"
                            >
                              {task.title}
                            </span>
                            {#if !task.required}<Badge variant="outline">Optional</Badge>{/if}
                            <span class="sr-only">Completed</span>
                          </span>
                        </div>
                      {:else}
                        <Collapsible.Root
                          open={expanded}
                          onOpenChange={(open) =>
                            (openTask = { id: open ? task.id : null, nextTaskId })}
                        >
                          <Collapsible.Trigger
                            class="group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm outline-hidden hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-ring"
                          >
                            {#if status === "completed"}
                              {@render completedIndicator()}
                            {:else}
                              <span
                                aria-hidden="true"
                                class={[
                                  "grid size-5 shrink-0 place-items-center rounded-full border",
                                  expanded
                                    ? "border-brand text-brand"
                                    : "border-muted-foreground/60 text-muted-foreground"
                                ]}
                              >
                                {#if status === "skipped"}
                                  <Minus class="size-3" />
                                {:else if expanded}
                                  <span class="size-1.5 rounded-full bg-brand"></span>
                                {/if}
                              </span>
                            {/if}
                            <span
                              class="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1"
                            >
                              <span
                                class={[
                                  "wrap-break-word",
                                  expanded ? "font-semibold" : "font-medium",
                                  status === "completed" &&
                                    "text-muted-foreground"
                                ]}
                              >
                                {task.title}
                              </span>
                              {#if !task.required}<Badge variant="outline">Optional</Badge>{/if}
                              {#if status === "skipped"}
                                <Badge variant="secondary">Skipped</Badge>
                              {:else}
                                <span class="sr-only">
                                  {status === "completed" ? "Completed" : "Incomplete"}
                                </span>
                              {/if}
                            </span>
                            <ChevronDown
                              class="size-4 shrink-0 transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
                              aria-hidden="true"
                            />
                          </Collapsible.Trigger>
                          <Collapsible.Content forceMount>
                            {#if expanded}
                              <div
                                class="space-y-2 pr-2.5 pb-2.5 pl-10"
                                transition:slide={accordionTransition}
                              >
                                {#if task.description}
                                  <p class="text-sm text-muted-foreground">{task.description}</p>
                                {/if}
                              </div>
                            {/if}
                          </Collapsible.Content>
                        </Collapsible.Root>
                      {/if}
                    </li>
                  {/each}
                </ul>
                {#if allRequiredDone && config.display.allowDismissWhenComplete}
                  <div class="mt-2 flex justify-end">
                    <Button
                      size="sm"
                      onclick={() => (dismissed = true)}
                    >
                      Start using HAOne
                    </Button>
                  </div>
                {/if}
              </div>
            {/if}
          </Collapsible.Content>
        </Card.Content>
      </Card.Root>
    </Collapsible.Root>
  </section>
{/if}
