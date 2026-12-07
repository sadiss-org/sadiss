<script setup lang="ts">
import HeadlineWithCancelButton from "../components/HeadlineWithCancelButton.vue"
import FileUploadInput from "../components/FileUploadInput.vue"
import { computed, nextTick, onMounted, reactive, ref, useTemplateRef } from "vue"
import { StoreTrack, TtsFileDownloadInformation } from "../types"
import { useI18n } from "vue-i18n"
import { useTrackStore } from "../stores/useTrackStore"
import { downloadTrack } from "../api/trackService"
import IconChoir from "../assets/choir.svg"

const { t } = useI18n()

const props = defineProps<{
  isEditMode?: boolean
  isViewMode?: boolean
  trackId?: string
  /** Stores a new track; fails with an Error whose message is for the user. */
  save?: (track: StoreTrack) => Promise<void>
}>()

defineEmits<{
  (event: "editTrack", track: StoreTrack): void
}>()

const formData = reactive({
  name: "",
  partialFile: null as File | null,
  midiFiles: {} as Record<number, File>,
  mode: "nonChoir" as "choir" | "nonChoir",
  ttsFiles: {} as Record<number, Record<string, File>>,
  notes: "",
  waveform: "sine",
  ttsRate: 1,
  isPublic: false,
})

const handlePartialFileSelected = (file: File | null) => {
  if (!file) {
    return
  }
  formData.partialFile = file
}

const numberOfVoices = ref(1)

// In choir mode the partials come either from a partials file or from one MIDI file per voice.
const partialsFromMidi = ref(false)
const usesMidi = computed(
  () => formData.mode === "choir" && partialsFromMidi.value
)

const handleMidiFileSelected = (file: File | null, voice: number) => {
  if (!file) {
    return
  }
  formData.midiFiles[voice] = file
}

/** The first voice shown without a MIDI file, counted from 1 as the form shows voices. */
const voiceMissingMidiFile = computed(() => {
  if (!usesMidi.value) {
    return null
  }
  for (let voice = 0; voice < numberOfVoices.value; voice++) {
    if (!formData.midiFiles[voice]) {
      return voice + 1
    }
  }
  return null
})

/**
 * The track as it is sent: the MIDI files of the voices shown when MIDI is the partials source,
 * otherwise the partials file, never both.
 */
const trackToStore = (): StoreTrack => {
  const { partialFile, midiFiles, mode, ...fields } = formData
  if (usesMidi.value) {
    return {
      ...fields,
      mode: "choir",
      midiFiles: Object.fromEntries(
        Object.entries(midiFiles).filter(
          ([voice]) => Number(voice) < numberOfVoices.value
        )
      ),
    }
  }
  return { ...fields, mode, partialFile }
}

/** Why the last attempt to add the track failed; each attempt starts without one. */
const submitError = ref("")
const submitErrorLine = useTemplateRef("submitErrorLine")

const showSubmitError = async (message: string) => {
  submitError.value = message
  // The message sits above the form, out of sight of the submit button.
  await nextTick()
  submitErrorLine.value?.scrollIntoView({ behavior: "smooth" })
}

const submitTrack = async () => {
  submitError.value = ""
  if (voiceMissingMidiFile.value !== null) {
    await showSubmitError(
      t("midi_file_missing", { voice: voiceMissingMidiFile.value })
    )
    return
  }
  try {
    await props.save?.(trackToStore())
  } catch (error) {
    await showSubmitError(
      error instanceof Error ? error.message : t("error.anErrorOccurred")
    )
  }
}

// #region Text to Speech
const handleTtsFileSelected = async (
  file: File | null,
  voice: number,
  lang: string
) => {
  if (!file) {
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
    formData.mode === "choir" ? numberOfVoices.value : 1
  const combinations = []
  for (let i = 0; i < allowedNumberOfVoices; i++) {
    for (const lang of ttsLanguages.value.split(",")) {
      const combination = <
        { voice: number; lang: string; file?: TtsFileDownloadInformation }
      >{
        voice: i,
        lang: lang.trim(),
      }

      combinations.push(combination)
    }
  }

  return combinations
})
// #endregion

const title = computed(() => {
  if (props.isEditMode && formData.name) {
    return t("edit_track") + ": " + formData.name
  }
  if (props.isViewMode && formData.name) {
    return formData.name
  }
  return t("add_track")
})

const track = computed(() => {
  if (!props.trackId) {
    return null
  }
  const trackStore = useTrackStore()
  return trackStore.getTrackById(props.trackId)
})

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
    (!props.isEditMode && !props.isViewMode) ||
    (props.isViewMode && ttsFileNames.value.length > 0)
)

onMounted(() => {
  if (!props.trackId) {
    return
  }

  if (track.value) {
    formData.name = track.value.name
    formData.mode = track.value.mode
    formData.notes = track.value.notes ?? ""
    formData.waveform = track.value.waveform

    if (track.value.ttsRate) {
      formData.ttsRate = track.value.ttsRate
    }
  }
})
</script>

<template>
  <div class="pb-10 w-full">
    <HeadlineWithCancelButton :to="{ name: 'Tracks' }" :text="title" />

    <p v-if="submitError" ref="submitErrorLine" class="text-danger">
      {{ submitError }}
    </p>

    <form>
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
          v-for="voice in numberOfVoices"
          :key="voice"
          class="label-and-input">
          <label :for="`midiFile-${voice - 1}`">
            {{ $t("midi_file") }} - {{ $t("voice") }} {{ voice }}
          </label>
          <FileUploadInput
            :buttonText="$t('midi_file_upload_button')"
            :selectedFileName="formData.midiFiles[voice - 1]?.name"
            accept=".mid,.midi"
            @fileSelected="handleMidiFileSelected($event, voice - 1)" />
        </div>
      </template>

      <!-- Partial File Upload -->
      <div v-if="!isEditMode && !usesMidi" class="label-and-input">
        <label for="partialFile">{{ $t("partial_file") }}</label>
        <FileUploadInput
          v-if="!isViewMode"
          :buttonText="$t('partial_file_upload_button')"
          :selectedFileName="partialFileName"
          accept="*.txt"
          @fileSelected="handlePartialFileSelected" />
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
                :selectedFileName="ttsFileNames[index]"
                accept="*.srt, *.txt"
                @fileSelected="
                  handleTtsFileSelected(
                    $event,
                    combination.voice,
                    combination.lang
                  )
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
          v-if="!isViewMode && !isEditMode"
          type="submit"
          class="button-primary"
          @click.prevent="submitTrack">
          {{ $t("add_track") }}
        </button>

        <RouterLink
          v-if="isViewMode"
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
            @click.prevent="$emit('editTrack', trackToStore())">
            {{ $t("save_changes") }}
          </button>
        </div>
      </div>
    </form>
  </div>
</template>
