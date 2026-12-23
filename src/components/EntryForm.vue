<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import {
  type CalendarDate,
  fromDate,
  getLocalTimeZone,
  toCalendarDate,
  today,
} from "@internationalized/date";
import type { DateValue } from "@internationalized/date";
import { Calendar as CalendarIcon, Check, FileText, Link2, Plus, X } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import {
  detectEntryKind,
  MAX_LINK_LENGTH,
  MAX_TEXT_BYTES,
  normalizeEntry,
  type Entry,
  type EntryError,
  type EntryInput,
} from "@/lib/entries";

type ExpiryPreset = "never" | "hour" | "day" | "three-days" | "week" | "month" | "custom";

const props = defineProps<{
  entry: Entry | null;
  saving: boolean;
  error: EntryError | null;
}>();
const emit = defineEmits<{ save: [input: EntryInput]; cancel: [] }>();

const EXPIRY_OPTIONS: {
  value: Exclude<ExpiryPreset, "custom">;
  label: string;
}[] = [
  { value: "never", label: "Never" },
  { value: "hour", label: "1 hour" },
  { value: "day", label: "1 day" },
  { value: "three-days", label: "3 days" },
  { value: "week", label: "1 week" },
  { value: "month", label: "30 days" },
];
const PRESET_MS: Record<"hour" | "day" | "three-days" | "week" | "month", number> = {
  hour: 60 * 60 * 1000,
  day: 24 * 60 * 60 * 1000,
  "three-days": 3 * 24 * 60 * 60 * 1000,
  week: 7 * 24 * 60 * 60 * 1000,
  month: 30 * 24 * 60 * 60 * 1000,
};

const editing = computed(() => props.entry !== null);
const value = ref("");
const slug = ref("");
const expiry = ref<ExpiryPreset>("never");
const customDate = shallowRef<CalendarDate | undefined>(undefined);
const originalExpiresAt = ref<string | null>(null);
const datePickerOpen = ref(false);
const serverError = ref<EntryError | null>(null);
const valueError = ref("");
const slugError = ref("");
const expiryError = ref("");

const trimmed = computed(() => value.value.trim());
const detectedKind = computed(() => detectEntryKind(value.value));
const textBytes = computed(() => new TextEncoder().encode(value.value).byteLength);
const minDate = today(getLocalTimeZone());
const customDateLabel = computed(() => {
  if (!customDate.value) return "";
  return customDate.value
    .toDate(getLocalTimeZone())
    .toLocaleDateString(undefined, { dateStyle: "medium" });
});

const serverValueError = computed(() =>
  serverError.value?.field === "value" ? serverError.value.message : "",
);
const serverSlugError = computed(() =>
  serverError.value?.field === "slug" ? serverError.value.message : "",
);
const serverExpiryError = computed(() =>
  serverError.value?.field === "expiresAt" ? serverError.value.message : "",
);
const generalError = computed(() =>
  serverError.value && !serverError.value.field ? serverError.value.message : "",
);

watch(
  () => props.error,
  (error) => {
    serverError.value = error;
  },
);

watch(
  () => props.entry,
  (entry) => {
    value.value = entry?.value ?? "";
    slug.value = entry?.slug ?? "";
    originalExpiresAt.value = entry?.expiresAt ?? null;
    const date = entry?.expiresAt ? new Date(entry.expiresAt) : null;
    if (date && !Number.isNaN(date.getTime())) {
      expiry.value = "custom";
      customDate.value = toCalendarDate(fromDate(date, getLocalTimeZone()));
    } else {
      expiry.value = "never";
      customDate.value = undefined;
    }
    valueError.value = "";
    slugError.value = "";
    expiryError.value = "";
  },
  { immediate: true },
);

function chooseExpiry(next: ExpiryPreset) {
  expiry.value = next;
  expiryError.value = "";
  serverError.value = null;
  if (next !== "custom") datePickerOpen.value = false;
}

function selectDate(date: DateValue | undefined) {
  customDate.value = date as CalendarDate | undefined;
  serverError.value = null;
  if (date) {
    expiryError.value = "";
    datePickerOpen.value = false;
  }
}

function resolveExpiresAt(): { ok: true; value: string | null } | { ok: false; error: string } {
  if (expiry.value === "never") return { ok: true, value: null };
  if (expiry.value === "custom") {
    if (!customDate.value) return { ok: false, error: "Pick a date, or choose Never." };
    const picked = customDate.value.toDate(getLocalTimeZone());
    if (originalExpiresAt.value) {
      const original = new Date(originalExpiresAt.value);
      if (!Number.isNaN(original.getTime()) && original.toDateString() === picked.toDateString()) {
        return { ok: true, value: original.toISOString() };
      }
    }
    picked.setHours(23, 59, 59, 999);
    return { ok: true, value: picked.toISOString() };
  }
  return {
    ok: true,
    value: new Date(Date.now() + PRESET_MS[expiry.value]).toISOString(),
  };
}

function submit() {
  valueError.value = "";
  slugError.value = "";
  expiryError.value = "";
  const expiryResult = resolveExpiresAt();
  if (!expiryResult.ok) {
    expiryError.value = expiryResult.error;
    return;
  }
  const input: EntryInput = {
    ...(slug.value.trim() ? { slug: slug.value.trim() } : {}),
    value: value.value,
    expiresAt: expiryResult.value,
  };
  const result = normalizeEntry(input);
  if (!result.ok) {
    if (result.field === "value") valueError.value = result.error;
    else if (result.field === "slug") slugError.value = result.error;
    else expiryError.value = result.error;
    return;
  }
  emit("save", input);
}
</script>

<template>
  <form class="grid gap-5" @submit.prevent="submit">
    <div class="grid gap-2">
      <Label for="value">Link or text</Label>
      <Textarea
        id="value"
        :model-value="value"
        rows="5"
        placeholder="https://example.com or any text…"
        :aria-invalid="Boolean(valueError || serverValueError)"
        @update:model-value="
          value = String($event);
          valueError = '';
          serverError = null;
        "
      />
      <p v-if="valueError || serverValueError" role="alert" class="text-sm text-destructive">
        {{ valueError || serverValueError }}
      </p>
      <p v-else-if="trimmed" class="flex items-center gap-1.5 text-xs text-muted-foreground">
        <template v-if="detectedKind === 'link'">
          <Link2 class="size-3.5 shrink-0" />
          Redirects visitors · {{ trimmed.length.toLocaleString() }} /
          {{ MAX_LINK_LENGTH.toLocaleString() }} characters
        </template>
        <template v-else>
          <FileText class="size-3.5 shrink-0" />
          Saved as text · {{ textBytes.toLocaleString() }} /
          {{ MAX_TEXT_BYTES.toLocaleString() }} bytes
        </template>
      </p>
    </div>

    <div class="grid gap-2">
      <Label for="slug">
        Short name
        <span v-if="!editing" class="font-normal text-muted-foreground">(optional)</span>
      </Label>
      <div class="flex items-center">
        <span
          class="grid h-9 place-items-center rounded-l-md border border-r-0 bg-muted px-3 text-sm text-muted-foreground"
          >/</span
        >
        <Input
          id="slug"
          :model-value="slug"
          :disabled="editing"
          maxlength="48"
          placeholder="e.g. my-link"
          class="rounded-l-none"
          :aria-invalid="Boolean(slugError || serverSlugError)"
          @update:model-value="
            slug = String($event);
            slugError = '';
            serverError = null;
          "
        />
      </div>
      <p v-if="slugError || serverSlugError" role="alert" class="text-sm text-destructive">
        {{ slugError || serverSlugError }}
      </p>
      <p v-else class="text-xs text-muted-foreground">
        {{
          editing
            ? "Short names can’t be changed."
            : "Leave blank and one will be chosen for you, or use 3–48 lowercase letters, numbers or hyphens."
        }}
      </p>
    </div>

    <div class="grid gap-2">
      <span class="text-sm leading-none font-medium">Expires</span>
      <div role="group" aria-label="Expires" class="flex flex-wrap gap-1.5">
        <Button
          v-for="option in EXPIRY_OPTIONS"
          :key="option.value"
          type="button"
          size="sm"
          :variant="expiry === option.value ? 'default' : 'outline'"
          :aria-pressed="expiry === option.value"
          @click="chooseExpiry(option.value)"
          >{{ option.label }}</Button
        >
        <Popover v-model:open="datePickerOpen">
          <PopoverTrigger as-child>
            <Button
              type="button"
              size="sm"
              :variant="expiry === 'custom' ? 'default' : 'outline'"
              :aria-pressed="expiry === 'custom'"
              @click="chooseExpiry('custom')"
              >Custom</Button
            >
          </PopoverTrigger>
          <PopoverContent class="w-auto p-0" align="start">
            <Calendar
              :model-value="customDate"
              :min-value="minDate"
              @update:model-value="selectDate"
            />
          </PopoverContent>
        </Popover>
      </div>
      <p v-if="expiry === 'custom'" class="flex items-center gap-1.5 text-xs text-muted-foreground">
        <CalendarIcon class="size-3.5 shrink-0" />
        {{ customDate ? `Expires at the end of ${customDateLabel}.` : "Pick a date." }}
      </p>
      <p v-if="expiryError || serverExpiryError" role="alert" class="text-sm text-destructive">
        {{ expiryError || serverExpiryError }}
      </p>
    </div>

    <p v-if="generalError" role="alert" class="text-sm text-destructive">
      {{ generalError }}
    </p>

    <div class="flex gap-2">
      <Button type="submit" :disabled="saving" class="flex-1">
        <Plus v-if="!editing" /><Check v-else />
        {{ saving ? "Saving…" : editing ? "Save changes" : "Create entry" }}
      </Button>
      <Button v-if="editing" type="button" variant="outline" @click="emit('cancel')"
        ><X /> Cancel</Button
      >
    </div>
  </form>
</template>
