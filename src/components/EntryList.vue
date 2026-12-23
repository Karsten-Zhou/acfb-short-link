<script setup lang="ts">
import { computed, ref } from "vue";
import {
  ArrowUpRight,
  ChevronDown,
  Copy,
  FileText,
  Link2,
  Pencil,
  Search,
  Trash2,
} from "@lucide/vue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { Entry } from "@/lib/entries";

const props = defineProps<{
  entries: Entry[];
  cursor: string | null;
  loading: boolean;
  error: string;
}>();
const emit = defineEmits<{
  edit: [entry: Entry];
  delete: [entry: Entry];
  copy: [entry: Entry];
  retry: [];
  more: [];
}>();
const search = ref("");
const filtered = computed(() => {
  const query = search.value.trim().toLowerCase();
  return props.entries.filter(
    (entry) => !query || (entry.slug + " " + entry.value).toLowerCase().includes(query),
  );
});

function formatExpiry(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
</script>

<template>
  <Card class="min-h-[420px] overflow-hidden">
    <CardHeader>
      <div class="flex items-center gap-2">
        <CardTitle>Saved entries</CardTitle>
        <Badge variant="secondary">{{ entries.length }}</Badge>
      </div>
      <div class="relative mt-2">
        <Search
          class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          :model-value="search"
          aria-label="Search entries"
          placeholder="Search entries…"
          class="pl-9"
          @update:model-value="search = String($event)"
        />
      </div>
    </CardHeader>

    <div
      v-if="error"
      role="alert"
      class="mx-6 mb-4 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive"
    >
      {{ error }}
      <button type="button" class="font-medium underline" @click="emit('retry')">Retry</button>
    </div>

    <div
      v-if="loading && !entries.length"
      class="grid min-h-[240px] place-items-center text-sm text-muted-foreground"
    >
      Loading entries…
    </div>
    <div
      v-else-if="!filtered.length && !error"
      class="flex min-h-[240px] flex-col items-center justify-center px-6 pb-8 text-center"
    >
      <span class="mb-4 grid size-10 place-items-center rounded-md bg-muted text-muted-foreground">
        <Link2 class="size-5" />
      </span>
      <h3 class="font-semibold">{{ search ? "No matching entries" : "No entries yet" }}</h3>
      <p class="mt-1 text-sm text-muted-foreground">
        {{
          search
            ? cursor
              ? "Try a different search, or load more entries."
              : "Try a different search."
            : "Your saved links and text will appear here. Create your first entry using the form."
        }}
      </p>
    </div>

    <div v-else class="border-t">
      <article
        v-for="entry in filtered"
        :key="entry.slug"
        class="flex items-center gap-3 border-b px-6 py-3 last:border-b-0"
      >
        <span
          class="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
        >
          <Link2 v-if="entry.kind === 'link'" class="size-4" /><FileText v-else class="size-4" />
        </span>
        <div class="min-w-0 flex-1">
          <a
            :href="'/' + entry.slug"
            target="_blank"
            rel="noopener"
            class="inline-flex items-center gap-1 text-sm font-medium hover:underline"
          >
            /{{ entry.slug }} <ArrowUpRight class="size-3.5" />
          </a>
          <p :title="entry.value" class="truncate text-xs text-muted-foreground">
            {{ entry.value }}
          </p>
          <p v-if="entry.expiresAt" class="text-xs text-muted-foreground">
            Expires {{ formatExpiry(entry.expiresAt) }}
          </p>
        </div>
        <div class="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            :aria-label="'Copy /' + entry.slug"
            title="Copy short link"
            @click="emit('copy', entry)"
            ><Copy
          /></Button>
          <Button
            variant="ghost"
            size="icon-sm"
            :aria-label="'Edit /' + entry.slug"
            title="Edit entry"
            @click="emit('edit', entry)"
            ><Pencil
          /></Button>
          <Button
            variant="ghost"
            size="icon-sm"
            :aria-label="'Delete /' + entry.slug"
            title="Delete entry"
            @click="emit('delete', entry)"
            ><Trash2
          /></Button>
        </div>
      </article>
    </div>

    <div v-if="cursor" class="border-t px-6 py-3 text-center">
      <Button variant="outline" :disabled="loading" @click="emit('more')"
        ><ChevronDown /> {{ loading ? "Loading…" : "Load more" }}</Button
      >
    </div>
  </Card>
</template>
