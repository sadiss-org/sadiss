import { AxiosError, AxiosHeaders } from "axios"

/** The error axios fails with when the server answers `status` with `data`. */
export const serverAnswer = (status: number, data: unknown) => {
  const config = { headers: new AxiosHeaders() }
  return new AxiosError(
    `Request failed with status code ${status}`,
    "ERR_BAD_REQUEST",
    config,
    undefined,
    { status, statusText: "", headers: {}, config, data }
  )
}
