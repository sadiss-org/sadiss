import { execFile } from 'child_process'
import path from 'path'
import { randomUUID } from 'crypto'
import { promisify } from 'util'
import { describe, expect, inject, it } from 'vitest'

/**
 * A program of its own that loads only the track model and makes a track
 * private while a public performance holds it. The performance, its owner and
 * the link are written straight to their collections, so no other model module
 * is loaded before the rule runs.
 */
const program = `
const mongoose = require('mongoose')
const { Track } = require('./models/track')

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI)
  const db = mongoose.connection.db
  const owner = (await db.collection('users').insertOne({ username: 'Bea' })).insertedId
  const track = await Track.create({ name: 'Choir A', isPublic: true, mode: 'choir', creator: owner })
  const performance = (await db.collection('sadissperformances').insertOne({ name: 'Open Air', isPublic: true, creator: owner }))
    .insertedId
  await db.collection('trackperformances').insertOne({ track: track._id, performance, sortOrder: 1, startTime: 0 })
  track.isPublic = false
  try {
    await track.save()
    return 'saved'
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  } finally {
    await mongoose.disconnect()
  }
}
run().then((outcome) => console.log(outcome))
`

describe('the track model loaded on its own', () => {
  it('applies the public performance rule, naming the performance and its owner', async () => {
    const uri = new URL(inject('mongoUri'))
    uri.pathname = `/test-${randomUUID()}`
    const serverDir = path.join(__dirname, '..')

    const { stdout } = await promisify(execFile)(
      path.join(serverDir, 'node_modules/.bin/ts-node'),
      ['--transpile-only', '-e', program],
      { cwd: serverDir, env: { ...process.env, MONGO_URI: uri.toString() }, timeout: 60_000 }
    )

    expect(stdout).toContain('Open Air (owner Bea)')
    expect(stdout).not.toContain("hasn't been registered")
  }, 90_000)
})
