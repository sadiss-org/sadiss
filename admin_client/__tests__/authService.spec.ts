import { AxiosError } from "axios"
import MockAdapter from "axios-mock-adapter"
import { login } from "../src/api"
import apiClient from "../src/api/axiosInstance"
import { describe, afterEach, it, expect } from "vitest"

// The API functions send through their own axios instance, so the mock must
// sit on that instance; a mock on the global axios would let the requests
// reach the network.
const mock = new MockAdapter(apiClient)

describe("login function", () => {
  afterEach(() => {
    mock.reset()
  })

  it("should return a message on successful login", async () => {
    mock.onPost("/login").reply(200, { message: "Logged in" })

    await expect(login("test@example.com", "password123")).resolves.toBe(
      "Logged in"
    )
  })

  it("should throw an error with a message when API returns an error response", async () => {
    mock.onPost("/login").reply(401)

    await expect(login("test@example.com", "wrongpassword")).rejects.toThrow(
      "Invalid email or password"
    )
  })

  it("should throw a network error when there is no response from the server", async () => {
    // The adapter's own networkError() leaves the error without a request,
    // which real axios never does for a failed connection; reject the way
    // axios's browser adapter does, with the request that got no answer.
    mock
      .onPost("/login")
      .reply(() =>
        Promise.reject(
          new AxiosError("Network Error", AxiosError.ERR_NETWORK, undefined, {})
        )
      )

    await expect(login("test@example.com", "password123")).rejects.toThrow(
      "No response from server. Please try again later."
    )
  })

  it("should ask for an email and password when the server rejects the input", async () => {
    mock.onPost("/login").reply(400)

    await expect(login("", "")).rejects.toThrow(
      "Please provide an email and password"
    )
  })

  it("should throw a generic error when an unknown error occurs", async () => {
    mock.onPost("/login").reply(500)

    await expect(login("test@example.com", "password123")).rejects.toThrow(
      "An error occurred. Please try again later."
    )
  })

  it("should throw a generic error when the request fails before it is sent", async () => {
    // An error with neither a response nor a request, as when axios cannot build the request.
    mock
      .onPost("/login")
      .reply(() => Promise.reject(new Error("request could not be built")))

    await expect(login("test@example.com", "password123")).rejects.toThrow(
      "An error occurred. Please try again later."
    )
  })
})
