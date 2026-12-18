<script setup lang="ts">
import { computed, onMounted, ref, Ref, watch, useTemplateRef } from "vue"
import { VueDraggable } from "vue-draggable-plus"
import {
  PerformanceTrack,
  PerformanceWithTracks,
  TrackPerformanceIdAndSortOrder,
} from "../types"
import {
  deleteTrackFromPerformance,
  getPerformanceWithTracks,
  loadTrackForPlayback,
  updateTrackPerformanceOrder,
} from "../api"
import { messageForUser } from "../api/serverError"
import ConnectedClientsList from "../components/ConnectedClientsList.vue"
import PlayerControls from "../components/PlayerControls.vue"
import { formatTime } from "../utils/formatTime"
import WaveformIcon from "../assets/waveform.svg"
import TtsRateIcon from "../assets/tts_rate.svg"
import ClockIcon from "../assets/clock.svg"
import IconTrash from "../assets/trash.svg"
import IconQrCode from "../assets/qr_code.svg"
import ModalSetStartTime from "../components/modals/ModalSetStartTime.vue"
import ActionButtonLink from "../components/ActionButtonLink.vue"
import { useI18n } from "vue-i18n"
import { useAdminInfo } from "../composables/useAdminInfo"
import { voiceCounts } from "../utils/voiceCounts"
import { useElementSize } from "@vueuse/core"
import { isOwnedByMe } from "../utils/ownership"

const { t } = useI18n()

type VisibleTrack = Exclude<PerformanceTrack, { hidden: true }>

const isVisibleTrack = (track: PerformanceTrack): track is VisibleTrack =>
  !("hidden" in track)

const props = defineProps<{ performanceId: string }>()

const { info, live } = useAdminInfo(props.performanceId)

const header = useTemplateRef<HTMLDivElement>("header")
const { height: headerHeight } = useElementSize(header)

const performance: Ref<PerformanceWithTracks | null> = ref(null)

// Only the creator may change the performance; everyone else sees it read-only.
const isMine = computed(
  () => !!performance.value && isOwnedByMe(performance.value)
)
const tracks: Ref<PerformanceTrack[] | null> = ref(null)

const selectedTrackIndex = ref(-1)
const selectedTrackLengthInChunks = ref(-1)
const setStartTimeModalDisplayed = ref(false)

const selectedTrack = computed(() => {
  const track = tracks.value?.[selectedTrackIndex.value]
  return track && isVisibleTrack(track) ? track : undefined
})

const nextTrack = computed(() => {
  if (selectedTrackIndex.value === -1 || !tracks.value) return
  return tracks.value
    .slice(selectedTrackIndex.value + 1)
    .find(isVisibleTrack)
})

const onSortOrderUpdate = async () => {
  if (!tracks.value) return

  const trackPerformanceIdsAndSortOrders: TrackPerformanceIdAndSortOrder[] = []

  for (const [index, track] of tracks.value.entries()) {
    trackPerformanceIdsAndSortOrders.push({
      trackPerformanceId: track.trackPerformanceId as string,
      sortOrder: index + 1,
    })
  }

  // Make no track selected to prevent a visual issue where the selected track
  // changes to the one taking its place after it was dragged.
  selectedTrackIndex.value = -1

  await updateTrackPerformanceOrder(trackPerformanceIdsAndSortOrders)
}

// Selecting a track loads it for playback, so only the creator can select one;
// without a selected track neither the player controls nor the start time
// editor show.
const handleTrackSelect = async (index: number) => {
  const track = tracks.value?.[index]
  if (
    !isMine.value ||
    !track ||
    !isVisibleTrack(track) ||
    selectedTrackIndex.value === index
  )
    return

  selectedTrackLengthInChunks.value = -1

  try {
    selectedTrackIndex.value = index
    selectedTrackLengthInChunks.value = await loadTrackForPlayback(
      track._id,
      props.performanceId
    )
  } catch (error) {
    selectedTrackIndex.value = -1
    selectedTrackLengthInChunks.value = -1
    // A start time button opens the editor in the same click that selects its
    // track; with no track selected it must not open on the next selection.
    setStartTimeModalDisplayed.value = false
  }
}

/** Moves the selection to the track the server is playing. */
const followTrack = (trackId: string) => {
  if (!tracks.value) return
  const index = tracks.value.findIndex(
    track => isVisibleTrack(track) && track._id === trackId
  )
  const track = tracks.value[index]
  if (index === -1 || !track || !isVisibleTrack(track)) return

  selectedTrackIndex.value = index
  selectedTrackLengthInChunks.value = track.trackLengthInChunks
}

const showModalSetStartTime = () => {
  setStartTimeModalDisplayed.value = true
}

// The track list is only fetched on mount, so the saved value has to be applied
// to the loaded track as well, or the list keeps showing the old start time.
const handleStartTimeSet = (startTimeInChunks: number) => {
  const track = selectedTrack.value
  if (track) {
    track.startTime = startTimeInChunks
  }
  setStartTimeModalDisplayed.value = false
}

const handleDeleteTrackFromPerformance = async (trackPerformanceId: string) => {
  if (!confirm(t("confirm_delete_track_from_performance"))) return

  if (!trackPerformanceId) return

  try {
    await deleteTrackFromPerformance(trackPerformanceId)
    if (!tracks.value) return

    const selectedId =
      tracks.value[selectedTrackIndex.value]?.trackPerformanceId
    tracks.value = tracks.value.filter(
      track => track.trackPerformanceId !== trackPerformanceId
    )
    selectedTrackIndex.value = tracks.value.findIndex(
      track => track.trackPerformanceId === selectedId
    )
    if (selectedTrackIndex.value === -1) {
      selectedTrackLengthInChunks.value = -1
    }
  } catch (error) {
    console.error(error)
    alert(messageForUser(error))
  }
}

// We calculate here instead of on the server because we don't fetch the performance with tracks
// again when deleting a track from the performance.
const maxVoiceCount = computed(() => {
  if (!tracks.value) return 0

  return Math.max(
    0,
    ...tracks.value.flatMap(track =>
      isVisibleTrack(track)
        ? [track.partialsCount ?? 0, track.ttsFiles?.length ?? 0]
        : []
    )
  )
})

/** The track the server says this performance is playing, if any. */
const playingTrackId = computed(() => {
  const playback = info.value?.playback
  return playback?.playing ? playback.trackId : undefined
})

const isPlayingTrack = (track: PerformanceTrack) =>
  isVisibleTrack(track) && track._id === playingTrackId.value

const clientsConnectedToPerformanceByChoirId = computed(() =>
  voiceCounts(
    info.value?.clientsConnectedToPerformanceByChoirId ?? {},
    maxVoiceCount.value
  )
)

const clientsConnectedToPerformanceByProtocolVersion = computed(
  () => info.value?.clientsConnectedToPerformanceByProtocolVersion ?? {}
)

const serverProtocolVersion = computed(() => info.value?.serverProtocolVersion ?? 0)

watch(
  () => performance.value,
  newValue => {
    if (newValue) {
      tracks.value = newValue.tracks
    }
  }
)

onMounted(async () => {
  try {
    performance.value = await getPerformanceWithTracks(props.performanceId)
  } catch (error) {
    console.error(error)
  }
})
</script>
<template>
  <div v-if="performance" class="w-full relative">
    <div ref="header" class="fixed left-0 right-0 bg-white shadow-lg">
      <ConnectedClientsList
        ref="connectedClientsList"
        :connected-clients="clientsConnectedToPerformanceByChoirId"
        :protocol-versions="clientsConnectedToPerformanceByProtocolVersion"
        :server-protocol-version="serverProtocolVersion" />
      <h1>{{ performance.name }}</h1>
      <!--
        Everything above is only as current as the connection carrying it, so a
        connection that has stopped being heard from is said plainly rather than
        left to be inferred from numbers that have quietly stopped moving.
      -->
      <p v-if="!live" class="text-center text-danger text-sm">
        {{ $t("connection_lost") }}
      </p>
      <!-- QR Code generation button -->
      <RouterLink
        class="absolute top-12 md:top-6 left-5"
        :to="`/performance/${performanceId}/create-qr-codes`">
        <IconQrCode class="w-[27px] h-[27px]" />
      </RouterLink>
      <p v-if="selectedTrack" class="text-center mb-4">
        {{ selectedTrackIndex + 1 }} {{ selectedTrack.name }}
        <PlayerControls
          :performance-id="performanceId"
          :selected-track="selectedTrack"
          :next-track="nextTrack"
          :track-loaded="selectedTrackLengthInChunks > -1"
          :selected-track-length-in-chunks="selectedTrackLengthInChunks"
          @next-track-started="nextTrack && followTrack(nextTrack._id)"
          @set-current-track="followTrack" />
      </p>
    </div>

    <VueDraggable
      v-if="tracks"
      v-model="tracks"
      class="list-container"
      :style="{
        'padding-top': `${headerHeight}px`,
      }"
      handle=".drag-handle"
      :animation="100"
      @update="onSortOrderUpdate">
      <div
        class="list-entry first:border-t-0"
        :class="{ 'bg-secondary text-white': selectedTrackIndex === index }"
        v-for="(track, index) of tracks"
        :key="track.trackPerformanceId"
        @click="handleTrackSelect(index)">
        <div class="flex gap-3">
          <!-- Drag handle -->
          <div v-if="isMine" class="cursor-grab">
            <span class="drag-handle text-2xl">☰</span>
          </div>

          <!-- Track info -->
          <div class="space-y-2">
            <div class="space-x-2 text-md">
              <span>{{ index + 1 }}</span>
              <span v-if="isVisibleTrack(track)">{{ track.name }}</span>
              <span v-else class="text-silver">{{ $t("private_track") }}</span>
            </div>

            <div v-if="isVisibleTrack(track)" class="flex gap-3">
              <!-- Start time -->
              <button
                v-if="isMine"
                class="icon-and-label"
                @click="showModalSetStartTime()">
                <ClockIcon
                  class="w-[18px] h-[18px]"
                  :class="{
                    '[&>*]:stroke-white': selectedTrackIndex === index,
                  }" />
                <span>{{ formatTime(track.startTime) }}</span>
              </button>
              <div v-else class="icon-and-label">
                <ClockIcon class="w-[18px] h-[18px]" />
                <span>{{ formatTime(track.startTime) }}</span>
              </div>

              <!-- Waveform -->
              <div class="icon-and-label">
                <WaveformIcon
                  class="w-[21px]"
                  :class="{
                    '[&>*]:stroke-white': selectedTrackIndex === index,
                  }" />
                <span>{{ $t(`waveforms.${track.waveform}`) }}</span>
              </div>

              <!-- TTS rate -->
              <div v-if="track.ttsRate" class="icon-and-label">
                <TtsRateIcon
                  class="w-[18px] h-[18px]"
                  :class="{
                    '[&>*]:fill-white': selectedTrackIndex === index,
                  }" />
                <span>{{ track.ttsRate }}</span>
              </div>
            </div>
          </div>

          <!--
            Delete track from performance. The track the server is playing
            cannot go: removing it would take the stop button with it while
            the devices keep playing.
          -->
          <div v-if="isMine" class="flex justify-end flex-1">
            <button
              class="button-secondary disabled:opacity-40 disabled:cursor-not-allowed"
              :disabled="isPlayingTrack(track)"
              :title="
                isPlayingTrack(track)
                  ? t('stop_playback_before_removing')
                  : undefined
              "
              @click.stop="
                handleDeleteTrackFromPerformance(track.trackPerformanceId)
              ">
              <IconTrash
                :class="{
                  '[&>*]:fill-white': selectedTrackIndex === index,
                }" />
            </button>
          </div>
        </div>
      </div>
    </VueDraggable>

    <ActionButtonLink
      v-if="isMine"
      :to="`/performance/${performanceId}/add-tracks`"
      :text="$t('add_tracks_to_performance')" />

    <ModalSetStartTime
      v-if="tracks && selectedTrack"
      v-model="setStartTimeModalDisplayed"
      @confirm="handleStartTimeSet"
      :trackperformance-id="selectedTrack.trackPerformanceId"
      :title="`Set start time for track ${selectedTrack.name}`" />
  </div>
</template>

<style scoped>
.icon-and-label {
  @apply flex gap-2 items-center text-silver text-sm;
}
</style>
