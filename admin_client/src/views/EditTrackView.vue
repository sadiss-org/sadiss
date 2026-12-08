<script setup lang="ts">
import { editTrack } from "../api"
import TrackForm from "../components/TrackForm.vue"
import { StoreTrack } from "../types"
import { useRouter } from "vue-router"

const { trackId } = defineProps<{ trackId: string }>()

const router = useRouter()

const saveChanges = async (track: StoreTrack) => {
  await editTrack(trackId, track)
  await router.push({ name: "Tracks" })
}
</script>
<template>
  <TrackForm mode="edit" :trackId="trackId" :save="saveChanges" />
</template>
