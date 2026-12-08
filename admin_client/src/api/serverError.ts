import { isAxiosError } from "axios"
import i18n from "../i18n.config"

const t = i18n.global.t

/**
 * The statuses whose `message` the server writes for the user: a request it
 * rejects (400) says what to change, and a refusal (403, 404, 409) says why.
 * Any other answer is a failure, worded by the admin.
 */
const statusesWithTextForUser = [400, 403, 404, 409]

/** What to tell the user about a failed request to the server. */
export const messageForUser = (error: unknown) => {
  if (!isAxiosError<{ message?: string }>(error)) {
    return t("error.anErrorOccurred")
  }
  if (!error.response) {
    return t("error.noResponseFromServer")
  }
  const serverText = error.response.data?.message
  if (statusesWithTextForUser.includes(error.response.status) && serverText) {
    return serverText
  }
  return t("error.anErrorOccurred")
}
