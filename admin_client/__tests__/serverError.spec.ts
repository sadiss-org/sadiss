import { AxiosError } from "axios"
import { describe, expect, it } from "vitest"
import { messageForUser } from "../src/api/serverError"
import { serverAnswer } from "./serverRefusal"

const adminText = "An error occurred. Please try again later."

describe("messageForUser", () => {
  it.each([400, 403, 404, 409])("passes on the server's message for %i", status => {
    expect(messageForUser(serverAnswer(status, { message: "Why." }))).toBe("Why.")
  })

  it("uses the admin's text for a refusal that carries no message", () => {
    expect(messageForUser(serverAnswer(409, {}))).toBe(adminText)
  })

  it("uses the admin's text for a server failure, whatever the server wrote", () => {
    expect(messageForUser(serverAnswer(500, { message: "Internal detail." }))).toBe(adminText)
  })

  it("says the server did not answer when no answer came", () => {
    expect(messageForUser(new AxiosError("Network Error", "ERR_NETWORK"))).toBe(
      "No response from server. Please try again later."
    )
  })

  it("uses the admin's text for an error that did not come from a request", () => {
    expect(messageForUser(new Error("Something else broke."))).toBe(adminText)
  })
})
