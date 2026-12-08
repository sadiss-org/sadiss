<script setup lang="ts">
import HeadlineWithCancelButton from "../components/HeadlineWithCancelButton.vue"
import FileUploadInput from "../components/FileUploadInput.vue"
import { computed, nextTick, onMounted, reactive, ref, useTemplateRef } from "vue"
import { midiFilesInVoiceOrder } from "@server/types/UploadPartName"
import { StoreTrack, Track } from "../types"
import { useI18n } from "vue-i18n"
import { useTrackStore } from "../stores/useTrackStore"
import { isOwnedByMe } from "../utils/ownership"
import { downloadTrack } from "../api/trackService"
import IconChoir from "../assets/choir.svg"

const { t } = useI18n()

/** Stores the track; fails with an Error whose message is for the user. */
type SaveTrack = (track: StoreTrack) => Promise<void>

/**
 * What the form is for: adding a track, editing a stored one, or only showing it. Each mode names
 * the props it lacks as undefined, so that Vue does not require a prop another mode lacks.
 */
const props = defineProps<
  | { mode: "add"; trackId?: undefined; save: SaveTrack }
  | { mode: "edit"; trackId: string; save: SaveTrack }
  | { mode: "view"; trackId: string; save?: undefined }
>()

const isEditMode = computed(() => props.mode === "edit")
const isViewMode = computed(() => props.mode === "view")
const trackId = computed(() => (props.mode === "add" ? null : props.trackId))

interface TrackFormData {
  name: string
  partialFile: File | null
  /** The MIDI file chosen for each voice, by voice number from 0; null once its input is cleared. */
  midiFiles: Record<number, File | null>
  mode: "choir" | "nonChoir"
  ttsFiles: Record<number, Record<string, File>>
  notes: string
  waveform: string
  ttsRate: number
  isPublic: boolean
}

const formData = reactive<TrackFormData>({
  name: "",
  partialFile: null,
  midiFiles: {},
  mode: "nonChoir",
  ttsFiles: {},
  notes: "",
  waveform: "sine",
  ttsRate: 1,
  isPublic: false,
})

// An emptied number field holds "" instead of a number.
const numberOfVoices = ref<number | string>(1)

/** The voice count as a whole number of at least 1, or null while the field holds anything else. */
const voiceCount = computed(() => {
  const count = numberOfVoices.value
  return typeof count === "number" && Number.isInteger(count) && count >= 1
    ? count
    : null
})

// In choir mode the partials come either from a partials file or from one MIDI file per voice.
const partialsFromMidi = ref(false)
const usesMidi = computed(
  () => formData.mode === "choir" && partialsFromMidi.value
)

/**
 * The track as it is sent, or why the form refuses to send it. With MIDI as the partials source it
 * carries the MIDI files of the voices shown and needs one for each; otherwise the partials file.
 */
const trackRequest = (): { track: StoreTrack } | { rejection: string } => {
  const { partialFile, midiFiles, mode, ...fields } = formData
  if (!usesMidi.value) {
    return { track: { ...fields, mode, partialFile } }
  }
  if (voiceCount.value === null) {
    return { rejection: t("voice_count_invalid") }
  }
  const chosen = Object.entries(midiFiles).flatMap(([voice, file]) =>
    file ? [{ voice: Number(voice), file }] : []
  )
  const inVoiceOrder = midiFilesInVoiceOrder(chosen, voiceCount.value)
  if ("rejection" in inVoiceOrder) {
    return inVoiceOrder
  }
  return {
    track: {
      ...fields,
      mode: "choir",
      midiFiles: Object.fromEntries(
        inVoiceOrder.files.map((file, voice) => [voice, file])
      ),
    },
  }
}

/** Why the last attempt to save the track failed; each attempt starts without one. */
const submitError = ref("")
const submitErrorLine = useTemplateRef("submitErrorLine")

const showSubmitError = async (message: string) => {
  submitError.value = message
  // The message sits at the top of the form, out of sight of the submit button. Centred in the
  // window, it stays clear of the fixed top bar.
  await nextTick()
  submitErrorLine.value?.scrollIntoView({ behavior: "smooth", block: "center" })
}

const submitTrack = async () => {
  if (props.mode === "view") {
    return
  }
  submitError.value = ""
  const request = trackRequest()
  if ("rejection" in request) {
    await showSubmitError(request.rejection)
    return
  }
  try {
    await props.save(request.track)
  } catch (error) {
    await showSubmitError(
      error instanceof Error ? error.message : t("error.anErrorOccurred")
    )
  }
}

// #region Text to Speech
const setTtsFile = (file: File | null, voice: number, lang: string) => {
  if (!file) {
    delete formData.ttsFiles[voice]?.[lang]
    return
  }
  if (!formData.ttsFiles[voice]) {
    formData.ttsFiles[voice] = {}
  }
  formData.ttsFiles[voice][lang] = file
}

const ttsLanguages = ref("en-US, de-DE")

const voiceLangCombinations = computed(() => {
  // If nonChoir, only allow 1 voice
  const allowedNumberOfVoices =
    formData.mode === "choir" ? (voiceCount.value ?? 0) : 1
  const combinations: { voice: number; lang: string }[] = []
  for (let i = 0; i < allowedNumberOfVoices; i++) {
    for (const lang of ttsLanguages.value.split(",")) {
      combinations.push({ voice: i, lang: lang.trim() })
    }
  }

  return combinations
})
// #endregion

const title = computed(() => {
  if (isEditMode.value && formData.name) {
    return t("edit_track") + ": " + formData.name
  }
  if (isViewMode.value && formData.name) {
    return formData.name
  }
  return t("add_track")
})

const track = computed(() => {
  if (!trackId.value) {
    return null
  }
  const trackStore = useTrackStore()
  return trackStore.getTrackById(trackId.value)
})

const canEdit = computed(() => !!track.value && isOwnedByMe(track.value))

const partialFileName = computed(() => {
  if (track.value) {
    return track.value.partialFile?.origName ?? ""
  }
  return ""
})

const ttsFileNames = computed(() => {
  if (track.value) {
    return track.value.ttsFiles?.map(file => file.origName) ?? []
  }
  return []
})

/** The voice count and the TTS files: shown while adding a track, and when viewing one with TTS files. */
const showsVoiceInputs = computed(
  () =>
    props.mode === "add" ||
    (props.mode === "view" && ttsFileNames.value.length > 0)
)

/**
 * The form's fields for a stored track. It returns a whole TrackFormData, so a field added there must
 * be filled here; otherwise editing would save the field's create-mode default over the stored value.
 * The files are not editable, so they start empty.
 */
const formFromTrack = (stored: Track): TrackFormData => ({
  name: stored.name,
  partialFile: null,
  midiFiles: {},
  mode: stored.mode,
  ttsFiles: {},
  notes: stored.notes ?? "",
  waveform: stored.waveform,
  ttsRate: stored.ttsRate || 1,
  isPublic: stored.isPublic,
})

onMounted(() => {
  if (!trackId.value) {
    return
  }

  if (track.value) {
    Object.assign(formData, formFromTrack(track.value))
  }
})
</script>

<template>
  <div class="pb-10 w-full">
    <HeadlineWithCancelButton :to="{ name: 'Tracks' }" :text="title" />

    <form>
      <p v-if="submitError" ref="submitErrorLine" class="text-danger">
        {{ submitError }}
      </p>

      <div class="space-y-default md:space-y-0 md:flex md:justify-between">
        <!-- Choir mode -->
        <div class="flex gap-2">
          <!-- Checkbox -->
          <div>
            <input
              type="checkbox"
              id="isChoir"
              :checked="formData.mode === 'choir'"
              :disabled="isViewMode"
              @change="(event: Event) => {
                const target = event.target as HTMLInputElement;
                formData.mode = target.checked ? 'choir' : 'nonChoir';
              }" />
          </div>

          <!-- Choir mode label -->
          <div class="flex flex-col">
            <label for="isChoir" class="text-black">{{
              $t("choir_mode")
            }}</label>
            <span>{{ $t("choir_mode_description") }}</span>
          </div>

          <IconChoir class="ml-5 h-[30px] w-[30px] md:h-[31px] md:w-[38px]" />
        </div>

        <!-- Public track -->
        <div class="flex gap-2">
          <div>
            <input
              type="checkbox"
              id="isPublic"
              v-model="formData.isPublic"
              :disabled="isViewMode" />
          </div>
          <div class="flex flex-col">
            <label for="isPublic" class="text-black">{{
              $t("public_track")
            }}</label>
            <span class="max-w-[240px]">{{
              $t("public_track_description")
            }}</span>
          </div>
        </div>
      </div>

      <!-- Title -->
      <div class="label-and-input">
        <label for="title">{{ $t("title") }}</label>
        <input
          type="text"
          id="title"
          v-model="formData.name"
          :disabled="isViewMode" />
      </div>

      <!-- Number of Voices -->
      <div
        v-if="formData.mode === 'choir' && showsVoiceInputs"
        class="label-and-input">
        <label for="numberOfVoices">{{ $t("voice_count") }}</label>
        <input
          type="number"
          id="numberOfVoices"
          v-model="numberOfVoices"
          min="1"
          :disabled="isViewMode" />
      </div>

      <!-- Partials Source -->
      <div
        v-if="formData.mode === 'choir' && !isEditMode && !isViewMode"
        class="label-and-input">
        <label for="partialsSource">{{ $t("partials_source") }}</label>
        <select id="partialsSource" v-model="partialsFromMidi" class="input">
          <option :value="false">{{ $t("partials_source_file") }}</option>
          <option :value="true">{{ $t("partials_source_midi") }}</option>
        </select>
      </div>

      <!-- MIDI File Upload -->
      <template v-if="usesMidi && !isEditMode && !isViewMode">
        <div
          v-for="voice in voiceCount ?? 0"
          :key="voice"
          class="label-and-input">
          <label :for="`midiFile-${voice - 1}`">
            {{ $t("midi_file") }} - {{ $t("voice") }} {{ voice }}
          </label>
          <FileUploadInput
            v-model="formData.midiFiles[voice - 1]"
            :buttonText="$t('midi_file_upload_button')"
            accept=".mid,.midi" />
        </div>
      </template>

      <!-- Partial File Upload -->
      <div v-if="!isEditMode && !usesMidi" class="label-and-input">
        <label for="partialFile">{{ $t("partial_file") }}</label>
        <FileUploadInput
          v-if="!isViewMode"
          v-model="formData.partialFile"
          :buttonText="$t('partial_file_upload_button')"
          :selectedFileName="partialFileName"
          accept="*.txt" />
        <div v-else>
          <span>{{ partialFileName }}</span>
        </div>
      </div>

      <!-- Waveform -->
      <div class="label-and-input">
        <label for="waveform">{{ $t("waveform") }}</label>
        <select
          id="waveform"
          v-model="formData.waveform"
          class="input"
          :disabled="isViewMode">
          <option value="sine">{{ $t("waveforms.sine") }}</option>
          <option value="square">{{ $t("waveforms.square") }}</option>
          <option value="sawtooth">{{ $t("waveforms.sawtooth") }}</option>
          <option value="triangle">{{ $t("waveforms.triangle") }}</option>
        </select>
      </div>

      <!-- TTS Rate -->
      <div class="label-and-input">
        <label for="ttsRate">{{ $t("tts_rate") }}</label>
        <input
          type="number"
          id="ttsRate"
          v-model="formData.ttsRate"
          min="0.2"
          max="1.5"
          step="0.1"
          :disabled="isViewMode" />
      </div>

      <div
        v-if="isEditMode && trackId"
        class="text-danger flex flex-col items-center gap-4 p-4 border border-danger">
        <p>
          Partials and TTS files are currently not editable. You can download
          the track as a ZIP and then edit and reupload it instead.
        </p>
        <button
          class="button-primary"
          @click.prevent="downloadTrack(trackId, formData.name)">
          Download ZIP
        </button>
      </div>

      <!-- Text to Speech -->
      <div v-if="showsVoiceInputs" class="space-y-2 md:space-y-6">
        <p class="text-lg md:text-xl">{{ $t("text_to_speech") }}</p>

        <!-- Languages -->
        <div class="label-and-input">
          <label for="ttsLanguages" class="md:!text-lg">{{
            $t("languages")
          }}</label>
          <input
            type="text"
            id="ttsLanguages"
            v-model="ttsLanguages"
            placeholder="e.g. en-US"
            :disabled="isViewMode" />
        </div>

        <!-- TTS File Upload -->
        <div class="space-y-2">
          <div
            v-for="(combination, index) in voiceLangCombinations"
            :key="index">
            <div class="label-and-input mb-4">
              <label
                :for="`ttsFile-${combination.voice}-${combination.lang}`"
                class="md:!text-lg">
                {{ $t("voice") }} {{ combination.voice + 1 }} -
                {{ combination.lang }}
              </label>
              <FileUploadInput
                v-if="!isViewMode"
                :buttonText="$t('tts_file_upload_button')"
                :modelValue="
                  formData.ttsFiles[combination.voice]?.[combination.lang] ??
                  null
                "
                :selectedFileName="ttsFileNames[index]"
                accept="*.srt, *.txt"
                @update:modelValue="
                  setTtsFile($event, combination.voice, combination.lang)
                " />
              <div v-else>
                <span>{{ ttsFileNames[index] }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Notes -->
      <div class="label-and-input">
        <label for="notes" class="md:self-start">{{ $t("notes") }}</label>
        <textarea
          id="notes"
          v-model="formData.notes"
          class="input"
          rows="4"
          :disabled="isViewMode" />
      </div>

      <!-- Submit button -->
      <div class="flex justify-end">
        <button
          v-if="mode === 'add'"
          type="submit"
          class="button-primary"
          @click.prevent="submitTrack">
          {{ $t("add_track") }}
        </button>

        <RouterLink
          v-if="isViewMode && canEdit"
          :to="{ name: 'EditTrack', params: { trackId: trackId } }"
          class="button-primary">
          {{ $t("edit_track") }}
        </RouterLink>

        <div v-if="isEditMode" class="flex gap-2">
          <RouterLink :to="{ name: 'Tracks' }" class="button-secondary">
            {{ $t("cancel") }}
          </RouterLink>
          <button
            type="submit"
            class="button-primary"
            @click.prevent="submitTrack">
            {{ $t("save_changes") }}
          </button>
        </div>
      </div>
    </form>
  </div>
</template>
