<script lang="ts">
  import { untrack } from "svelte";
  import { cubicOut } from "svelte/easing";
  import { slide } from "svelte/transition";
  import { prefersReducedMotion } from "svelte/motion";
  import { SvelteSet } from "svelte/reactivity";
  import { Check, ChevronDown, ExternalLink, Minus } from "@lucide/svelte";
  import { Badge } from "$ui/badge";
  import { Button } from "$ui/button";
  import * as Card from "$ui/card";
  import * as Collapsible from "$ui/collapsible";
  import { Input } from "$ui/input";
  import { Progress } from "$ui/progress";
  import type { OnboardingProgress } from "$state/onboarding-progress.svelte";
  import type { OnboardingChecklistConfig, OnboardingTask } from "./onboarding-checklist";

  let {
    config,
    progress,
    onStartTour
  }: {
    config: OnboardingChecklistConfig;
    progress: OnboardingProgress;
    onStartTour?: () => void;
  } = $props();

  const id = $props.id();
  const incorrectAnswers = new SvelteSet<string>();

  function submitAnswer(task: OnboardingTask, form: HTMLFormElement) {
    if (task.completion?.type !== "input") return;

    const answer = new FormData(form).get("answer");
    if (
      typeof answer === "string" &&
      answer.trim().toLowerCase() === task.completion.trueAnswer.trim().toLowerCase()
    ) {
      progress.save({ type: "setTaskStatus", taskId: task.id, status: "completed" });
      incorrectAnswers.delete(task.id);
    } else {
      incorrectAnswers.add(task.id);
    }
  }

  const nextTaskId = $derived(config.tasks.find((task) => !progress.taskStatus(task))?.id);
  let openTask = $state<{ id: string | null; nextTaskId?: string }>();
  const expandedId = $derived(
    openTask && openTask.nextTaskId === nextTaskId
      ? openTask.id
      : config.display.autoExpandNextTask
        ? nextTaskId
        : null
  );
  let minimized = $state(untrack(() => progress.savedMinimized ?? config.display.startMinimized));

  $effect(() => {
    if (!progress.isSaving) {
      minimized = progress.savedMinimized ?? config.display.startMinimized;
    }
  });

  const applicableTasks = $derived(
    config.tasks.filter((task) => task.required || progress.taskStatus(task) !== "skipped")
  );
  const completedCount = $derived(
    applicableTasks.filter((task) => progress.taskStatus(task) === "completed").length
  );
  const percentage = $derived(
    applicableTasks.length ? Math.round((completedCount / applicableTasks.length) * 100) : 100
  );
  const requiredTaskIds = $derived(
    config.tasks.filter((task) => task.required).map((task) => task.id)
  );
  const allRequiredDone = $derived(progress.allRequiredDone(config.tasks));
  const dismissed = $derived(
    !!progress.dismissedAt &&
      requiredTaskIds.every((taskId) => progress.dismissedRequiredTaskIds.includes(taskId)) &&
      allRequiredDone
  );
  const accordionTransition = $derived({
    duration: prefersReducedMotion.current ? 0 : 200,
    easing: cubicOut
  });
</script>

{#snippet completedIndicator()}
  <span
    class="grid size-5 shrink-0 place-items-center rounded-full border border-green-600/50 text-green-700 dark:text-green-400"
    aria-hidden="true"
  >
    <Check class="size-3.5" />
  </span>
{/snippet}

{#if !dismissed}
  <section aria-labelledby="{id}-title" out:slide={accordionTransition}>
    <Collapsible.Root
      open={!minimized}
      onOpenChange={(open) => {
        minimized = !open;
        progress.save({ type: "setMinimized", minimized });
      }}
    >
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
                disabled={progress.isSaving}
                aria-label={minimized
                  ? "Expand onboarding checklist"
                  : "Minimize onboarding checklist"}
                class="group inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-hidden hover:bg-muted hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
              >
                <ChevronDown
                  class="size-4 transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </Collapsible.Trigger>
            {/if}
          </div>
        </Card.Header>
        <Card.Content class="px-4 sm:px-5">
          <div class="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span class="text-muted-foreground" aria-live="polite">
              {completedCount} of {applicableTasks.length} tasks completed
            </span>
            <span class="font-semibold text-brand tabular-nums">{percentage}%</span>
          </div>
          {#if progress.saveFailed}
            <div
              class="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3"
            >
              <p role="alert" class="text-sm">Couldn’t save your onboarding progress.</p>
              <Button
                variant="outline"
                size="sm"
                onclick={() => void progress.savePendingChanges()}
              >
                Retry
              </Button>
            </div>
          {/if}
          <div
            class={["onboarding-progress", !minimized && "mb-4"]}
            style:--onboarding-progress={`${percentage}%`}
          >
            <Progress
              value={percentage}
              aria-label="Onboarding progress"
              class="h-2 bg-muted [&_[data-slot=progress-indicator]]:bg-brand"
            />
          </div>
          <Collapsible.Content forceMount>
            {#if !minimized}
              <div transition:slide={accordionTransition}>
                <ul class="grid gap-2">
                  {#each config.tasks as task (task.id)}
                    {@const status = progress.taskStatus(task)}
                    {@const canStartTour = task.action?.type === "start-tour" && !!onStartTour}
                    {@const canExpand =
                      status !== "completed" || !!task.action?.href || canStartTour}
                    {@const expanded = canExpand && expandedId === task.id}
                    {@const rule = task.completion}
                    <li
                      class={[
                        "rounded-lg transition-colors motion-reduce:transition-none",
                        expanded && "bg-muted/25"
                      ]}
                    >
                      {#if !canExpand}
                        <div class="flex items-center gap-2.5 px-4 py-3 text-sm">
                          {@render completedIndicator()}
                          <span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                            <span
                              class="font-medium wrap-break-word text-muted-foreground dark:text-muted-foreground/85"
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
                            class="group flex w-full items-center gap-2.5 rounded-lg px-4 py-3 text-left text-sm outline-hidden hover:bg-muted/30 focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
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
                                    "text-muted-foreground dark:text-muted-foreground/85"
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
                                class="space-y-3 ps-11.5 pe-4 pt-1 pb-4"
                                transition:slide={accordionTransition}
                              >
                                {#if task.description}
                                  <p class="text-sm text-muted-foreground">{task.description}</p>
                                {/if}
                                {#if task.action || (!status && rule?.type === "button")}
                                  <div class="flex flex-wrap items-center gap-2">
                                    {#if task.action?.href}
                                      <Button
                                        class="h-auto min-h-9 max-w-full whitespace-normal"
                                        href={task.action.href}
                                        target={task.action.external ? "_blank" : undefined}
                                        rel={task.action.external
                                          ? "noopener noreferrer"
                                          : undefined}
                                        onclick={() => {
                                          if (task.action?.external)
                                            progress.recordLinkVisit(task.id);
                                        }}
                                      >
                                        {task.action.label}
                                        {#if task.action.external}
                                          <ExternalLink class="size-3" aria-hidden="true" />
                                          <span class="sr-only"> (opens in a new tab)</span>
                                        {/if}
                                      </Button>
                                    {:else if task.action?.type === "start-tour"}
                                      <Button disabled={!canStartTour} onclick={onStartTour}>
                                        {task.action.label}
                                      </Button>
                                    {:else if task.action}
                                      <Button disabled>{task.action.label}</Button>
                                    {/if}

                                    {#if !status && rule?.type === "button" && (!rule.after || progress.visitedLinks.has(task.id))}
                                      <Button
                                        disabled={progress.isSaving}
                                        onclick={() =>
                                          progress.save({
                                            type: "setTaskStatus",
                                            taskId: task.id,
                                            status: "completed"
                                          })}
                                      >
                                        {rule.label}
                                      </Button>
                                    {/if}
                                  </div>
                                {/if}

                                {#if !status && rule?.type === "input" && (!rule.after || progress.visitedLinks.has(task.id))}
                                  <form
                                    class="max-w-md space-y-3"
                                    onsubmit={(event) => {
                                      event.preventDefault();
                                      submitAnswer(task, event.currentTarget);
                                    }}
                                  >
                                    <label class="grid gap-2 text-sm">
                                      <span>{rule.label}</span>
                                      <Input
                                        name="answer"
                                        required
                                        oninput={() => incorrectAnswers.delete(task.id)}
                                      />
                                    </label>
                                    <Button type="submit" disabled={progress.isSaving}>
                                      Submit
                                    </Button>
                                    {#if incorrectAnswers.has(task.id)}
                                      <p role="alert" class="text-sm text-destructive">
                                        That answer didn’t match. Try again.
                                      </p>
                                    {/if}
                                  </form>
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
                      size="lg"
                      class="min-h-11 px-6 text-base font-semibold"
                      disabled={progress.isSaving}
                      onclick={() => progress.save({ type: "dismiss", requiredTaskIds })}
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

<style>
  .onboarding-progress :global([data-slot="progress-indicator"]) {
    flex: none;
    width: var(--onboarding-progress);
    border-radius: 9999px;
    transform: none !important;
    transition: width 250ms ease-out;
  }

  @media (prefers-reduced-motion: reduce) {
    .onboarding-progress :global([data-slot="progress-indicator"]) {
      transition: none;
    }
  }
</style>
