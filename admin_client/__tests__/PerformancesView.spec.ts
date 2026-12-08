import { beforeEach, describe, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { flushPromises, mount, RouterLinkStub } from "@vue/test-utils"
import i18n from "../src/i18n.config"
import PerformancesView from "../src/views/PerformancesView.vue"
import { getPerformances } from "../src/api/performanceService"
import { useUserStore } from "../src/stores/useUserStore"
import { SadissPerformance } from "../src/types"

vi.mock("../src/api/performanceService", async importOriginal => ({
  ...(await importOriginal<typeof import("../src/api/performanceService")>()),
  getPerformances: vi.fn(),
}))

const performance: SadissPerformance = {
  _id: "performance-1",
  name: "Test Performance",
  creator: { _id: "user-owner", username: "owner" },
  isPublic: true,
  tracks: [],
  trackCount: 0,
}

const mountAs = async (userId: string) => {
  vi.mocked(getPerformances).mockResolvedValue([performance])
  useUserStore().loggedInUserId = userId
  const wrapper = mount(PerformancesView, {
    global: {
      plugins: [i18n],
      stubs: { RouterLink: RouterLinkStub, ActionButtonLink: true },
    },
  })
  await flushPromises()
  return wrapper
}

const linksToEdit = (wrapper: Awaited<ReturnType<typeof mountAs>>) =>
  wrapper
    .findAllComponents(RouterLinkStub)
    .filter(link => link.props().to === "/performance/performance-1/edit")

describe("the performance list", () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it("offers the creator to edit the performance", async () => {
    expect(linksToEdit(await mountAs("user-owner"))).toHaveLength(1)
  })

  it("offers no edit to anyone else", async () => {
    expect(linksToEdit(await mountAs("user-other"))).toHaveLength(0)
  })
})
