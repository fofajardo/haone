<script lang="ts">
  import { twMerge } from "tailwind-merge";
  import RichTextWrapper from "./RichTextWrapper.svelte";

  let { content = $bindable(), class: className }: { content: string; class?: string } = $props();
</script>

<RichTextWrapper>
  <div class={twMerge(className, "tiptap")}>
    {@html content}
  </div>
</RichTextWrapper>
