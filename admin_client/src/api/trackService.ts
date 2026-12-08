import { isAxiosError } from "axios"
import {
  midiFilePartName,
  partialFilePartName,
  ttsFilePartName,
} from "@server/types/UploadPartName"
import { StoreTrack, Track } from "../types"
import i18n from "../i18n.config"
import apiClient from "./axiosInstance"

const t = i18n.global.t

export async function getTracks() {
  const response = await apiClient.get<{ tracks: Track[] }>("/api/tracks")

  return response.data.tracks
}

export async function getTrack(trackId: string) {
  const response = await apiClient.get<{ track: Track }>(
    `/api/track/${trackId}`
  )
  return response.data.track
}

/** A file's name without its extension; a name without a dot is kept whole. */
const withoutExtension = (fileName: string) => {
  const extensionAt = fileName.lastIndexOf(".")
  return extensionAt === -1 ? fileName : fileName.slice(0, extensionAt)
}

/**
 * An Error whose message is for the user: the server's own text when it rejects a request (400),
 * which says what to change, and the admin's text otherwise. `field` is where the route puts that text.
 */
const errorForUser = (error: unknown, field: "message" | "error") => {
  if (!isAxiosError<Partial<Record<"message" | "error", string>>>(error)) {
    return new Error(t("error.anErrorOccurred"))
  }
  if (!error.response) {
    return new Error(t("error.noResponseFromServer"))
  }
  const serverText = error.response.data?.[field]
  if (error.response.status === 400 && serverText) {
    return new Error(serverText)
  }
  return new Error(t("error.anErrorOccurred"))
}

/** Sends a new track. Fails with an Error whose message is for the user. */
export async function storeTrack(trackData: StoreTrack) {
  const createTrackData = (trackDataToStore: StoreTrack) => {
    const data = new FormData()
    data.append("name", trackDataToStore.name)
    data.append("notes", trackDataToStore.notes)
    data.append("mode", trackDataToStore.mode)
    data.append("waveform", trackDataToStore.waveform)
    data.append("ttsRate", trackDataToStore.ttsRate.toString())
    data.append("isPublic", trackDataToStore.isPublic.toString())

    const { partialFile } = trackDataToStore
    if (partialFile) {
      data.append(
        "files",
        partialFile,
        partialFilePartName(withoutExtension(partialFile.name))
      )
    }

    for (const [voice, midiFile] of Object.entries(
      trackDataToStore.midiFiles ?? {}
    )) {
      data.append(
        "files",
        midiFile,
        midiFilePartName(Number(voice), midiFile.name)
      )
    }

    for (const voice in trackDataToStore.ttsFiles) {
      for (const lang in trackDataToStore.ttsFiles[voice]) {
        const ttsFile = trackDataToStore.ttsFiles[voice][lang]
        data.append(
          "files",
          ttsFile,
          ttsFilePartName(voice, lang, withoutExtension(ttsFile.name))
        )
      }
    }

    return data
  }

  const track = createTrackData(trackData)

  try {
    const response = await apiClient.post<{ track: Track }>(
      "/api/track/create",
      track
    )
    return response.data!.track
  } catch (error) {
    throw errorForUser(error, "message")
  }
}

/** Saves the changes to a stored track. Fails with an Error whose message is for the user. */
export async function editTrack(trackId: string, trackData: StoreTrack) {
  try {
    const response = await apiClient.post<{ track: Track }>(
      `/api/track/edit/${trackId}`,
      trackData
    )
    return response.data.track
  } catch (error) {
    throw errorForUser(error, "error")
  }
}

export async function deleteTrack(trackId: string) {
  const response = await apiClient.post<{ message: string }>(
    `/api/track/delete/${trackId}`
  )

  return response.data.message
}

export async function downloadTrack(trackId: string, trackName: string) {
  const response = await apiClient.get("/api/track/download/" + trackId, {
    responseType: "blob",
  })

  const blob = await response.data
  const downloadUrl = window.URL.createObjectURL(blob)

  const link = document.createElement("a")
  link.href = downloadUrl
  link.download = `${trackName.replace(" ", "_")}.zip`
  document.body.appendChild(link)
  link.click()

  document.body.removeChild(link)
  window.URL.revokeObjectURL(downloadUrl)
}

export async function uploadTrackZip(trackZip: FormData) {
  const response = await apiClient.post<{ track: Track }>(
    "/api/track/upload-zip",
    trackZip
  )
  return response.data!.track
}
