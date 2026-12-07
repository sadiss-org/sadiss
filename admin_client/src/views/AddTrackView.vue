<script setup lang="ts">
import { storeTrack } from "../api"
import { useRouter } from "vue-router"
import TrackForm from "../components/TrackForm.vue"
import { StoreTrack } from "../types"

const router = useRouter()

const saveTrack = async (track: StoreTrack) => {
  await storeTrack(track)
  await router.push("/tracks")
}
</script>
<template>
  <TrackForm mode="add" :save="saveTrack" />
</template>
