import fs from 'fs'
import mongoose from 'mongoose'
import { describe, expect, it, vi } from 'vitest'

/**
 * Loads the server module a second time in this test file. Its models are already registered, and
 * mongoose refuses to register a model again under the same name, so overwriting is allowed while
 * the module loads. Afterwards each model is registered again from the first load's schema: the
 * rest of the file gets the same schemas, as new model objects, so compare models by name, not
 * by identity.
 */
const loadServerAgain = async () => {
  const models = Object.values(mongoose.models)
  mongoose.set('overwriteModels', true)
  vi.resetModules()
  try {
    return await import('../server')
  } finally {
    for (const model of models) {
      mongoose.model(model.modelName, model.schema)
    }
    mongoose.set('overwriteModels', false)
  }
}

describe('server start', () => {
  it('starts when another process makes the chunks folder at the same moment', async () => {
    // The folder exists, but looked missing a moment earlier: what one test file sees when a test
    // file running in parallel creates the folder between the check and the creation.
    const chunksDir = process.env.CHUNKS_DIR ?? ''
    fs.mkdirSync(chunksDir, { recursive: true })
    const existsSync = fs.existsSync
    vi.spyOn(fs, 'existsSync').mockImplementation((file) => file !== chunksDir && existsSync(file))

    const started = await loadServerAgain()

    started.server.close()
    started.wss.close()
    expect(fs.statSync(chunksDir).isDirectory()).toBe(true)
  })
})
