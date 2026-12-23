<script setup lang="ts">
import { computed } from "vue";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import EntryForm from "@/components/EntryForm.vue";
import type { Entry, EntryError, EntryInput } from "@/lib/entries";

const props = defineProps<{ entry: Entry | null; saving: boolean; error: EntryError | null }>();
const emit = defineEmits<{ save: [input: EntryInput]; cancel: [] }>();

const open = computed({
  get: () => props.entry !== null,
  set: (value: boolean) => {
    if (!value) emit("cancel");
  },
});
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Edit entry</DialogTitle>
        <DialogDescription>Update the link or text.</DialogDescription>
      </DialogHeader>
      <EntryForm
        v-if="entry"
        :key="entry.slug"
        :entry="entry"
        :saving="saving"
        :error="error"
        @save="emit('save', $event)"
        @cancel="emit('cancel')"
      />
    </DialogContent>
  </Dialog>
</template>
