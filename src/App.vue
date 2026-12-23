<script setup lang="ts">
import { onMounted, ref } from "vue";
import { Link2, TriangleAlert } from "@lucide/vue";
import "vue-sonner/style.css";
import { toast } from "vue-sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Toaster } from "@/components/ui/sonner";
import EntryEditDialog from "@/components/EntryEditDialog.vue";
import EntryForm from "@/components/EntryForm.vue";
import EntryList from "@/components/EntryList.vue";
import { ApiError, errorMessage, request } from "@/lib/api";
import type { Entry, EntryError, EntryInput } from "@/lib/entries";

const entries = ref<Entry[]>([]);
const isDev = import.meta.env.DEV;
const cursor = ref<string | null>(null);
const editing = ref<Entry | null>(null);
const pendingDelete = ref<Entry | null>(null);
const resetKey = ref(0);
const loading = ref(false);
const saving = ref(false);
const formError = ref<EntryError | null>(null);
const editError = ref<EntryError | null>(null);
const listError = ref("");

async function loadEntries(append = false) {
  loading.value = true;
  listError.value = "";
  try {
    const suffix = append && cursor.value ? "?cursor=" + encodeURIComponent(cursor.value) : "";
    const page = await request<{ entries: Entry[]; cursor: string | null }>(
      "/api/entries" + suffix,
    );
    entries.value = append ? [...entries.value, ...page.entries] : page.entries;
    cursor.value = page.cursor;
  } catch (cause) {
    listError.value = errorMessage(cause, "Could not load entries.");
  } finally {
    loading.value = false;
  }
}

function editEntry(entry: Entry) {
  editing.value = entry;
  editError.value = null;
}

function closeEdit() {
  editing.value = null;
  editError.value = null;
}

function toEntryError(cause: unknown, fallback: string): EntryError {
  return {
    message: errorMessage(cause, fallback),
    field: cause instanceof ApiError ? cause.field : undefined,
  };
}

async function createEntry(input: EntryInput) {
  saving.value = true;
  formError.value = null;
  try {
    const entry = await request<Entry>("/api/entries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    entries.value.unshift(entry);
    toast.success("Entry created");
    resetKey.value++;
  } catch (cause) {
    formError.value = toEntryError(cause, "Could not save entry.");
  } finally {
    saving.value = false;
  }
}

async function updateEntry(input: EntryInput) {
  const current = editing.value;
  if (!current) return;
  saving.value = true;
  editError.value = null;
  try {
    const entry = await request<Entry>("/api/entries/" + encodeURIComponent(current.slug), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const index = entries.value.findIndex((item) => item.slug === entry.slug);
    if (index >= 0) entries.value.splice(index, 1, entry);
    toast.success("Entry updated");
    closeEdit();
  } catch (cause) {
    editError.value = toEntryError(cause, "Could not save entry.");
  } finally {
    saving.value = false;
  }
}

function onDeleteDialogOpen(open: boolean) {
  if (!open) pendingDelete.value = null;
}

async function confirmDelete() {
  const entry = pendingDelete.value;
  if (!entry) return;
  pendingDelete.value = null;
  try {
    await request("/api/entries/" + encodeURIComponent(entry.slug), {
      method: "DELETE",
    });
    entries.value = entries.value.filter((item) => item.slug !== entry.slug);
    if (editing.value?.slug === entry.slug) closeEdit();
    toast.success("Entry deleted");
  } catch (cause) {
    listError.value = errorMessage(cause, "Could not delete entry.");
  }
}

async function copyEntry(entry: Entry) {
  try {
    await navigator.clipboard.writeText(window.location.origin + "/" + entry.slug);
    toast.success("Short link copied");
  } catch {
    listError.value = "Could not copy the short link.";
  }
}

onMounted(() => {
  void loadEntries();
});
</script>

<template>
  <div class="min-h-screen">
    <header class="border-b">
      <div class="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
        <a
          href="/admin"
          aria-label="Link Desk home"
          class="inline-flex items-center gap-2 text-lg font-semibold"
        >
          <span
            class="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground"
          >
            <Link2 class="size-4" />
          </span>
          Link Desk
        </a>
        <Badge
          v-if="isDev"
          variant="destructive"
          title="Data is stored locally; nothing is saved to the cloud."
        >
          <TriangleAlert />
          <span class="max-sm:hidden"> Dev mode — nothing is saved to the cloud </span>
          <span class="sm:hidden">Dev mode</span>
        </Badge>
      </div>
    </header>

    <main class="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <div class="mb-6">
        <h1 class="text-3xl font-bold tracking-tight">Short links</h1>
        <p class="mt-1 text-sm text-muted-foreground">Create and manage short links and text.</p>
      </div>

      <div class="grid items-start gap-6 md:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Create entry</CardTitle>
            <CardDescription>Add a link to redirect visitors, or save some text.</CardDescription>
          </CardHeader>
          <CardContent>
            <EntryForm
              :key="resetKey"
              :entry="null"
              :saving="saving"
              :error="formError"
              @save="createEntry"
            />
          </CardContent>
        </Card>

        <EntryList
          :entries="entries"
          :cursor="cursor"
          :loading="loading"
          :error="listError"
          @edit="editEntry"
          @delete="pendingDelete = $event"
          @copy="copyEntry"
          @retry="loadEntries()"
          @more="loadEntries(true)"
        />
      </div>
    </main>

    <EntryEditDialog
      :entry="editing"
      :saving="saving"
      :error="editError"
      @save="updateEntry"
      @cancel="closeEdit"
    />

    <AlertDialog :open="pendingDelete !== null" @update:open="onDeleteDialogOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete /{{ pendingDelete?.slug }}?</AlertDialogTitle>
          <AlertDialogDescription>This can’t be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button variant="destructive" @click="confirmDelete">Delete</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <Toaster />
  </div>
</template>
