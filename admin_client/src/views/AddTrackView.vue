<script setup lang="ts">
import { ref } from "vue"
import { isAxiosError } from "axios"
import { useI18n } from "vue-i18n"
import { storeTrack } from "../api"
import { useRouter } from "vue-router"
import TrackForm from "../components/TrackForm.vue"
import { StoreTrack } from "../types"

const router = useRouter()
const { t } = useI18n()

const errorMessage = ref("")

const handleStoreTrack = async (formData: StoreTrack) => {
  try {
    await storeTrack(formData)
    await router.push("/tracks")
  } catch (error) {
    console.error(error)
    // A rejected upload comes back as { message }, which says what to change.
    errorMessage.value =
      (isAxiosError<{ message?: string }>(error) &&
        error.response?.data?.message) ||
      t("error.anErrorOccurred")
  }
}
</script>
<template>
  <div class="w-full">
    <p v-if="errorMessage" class="text-danger">{{ errorMessage }}</p>
    <TrackForm @storeTrack="handleStoreTrack" />
  </div>
</template>
