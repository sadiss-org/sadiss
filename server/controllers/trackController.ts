import { NextFunction, Request, Response } from 'express'
// The following is a hack to get the types to work.
// See https://github.com/DefinitelyTyped/DefinitelyTyped/issues/47780#issuecomment-790684085
import { Multer } from 'multer' // Don't remove this line
type File = Express.Multer.File
import { chunk } from '../tools'
import { convertSrtToJson } from '../tools/convertSrtToJson'
import mongoose, { isValidObjectId, Types } from 'mongoose'
import { TtsJson } from '../types'
import { trackSchema } from '../models/track'
import { TrackPerformance } from '../models'
import { createSession, startSession, stopSession } from '../services/playbackService'
import path from 'path'
import fs from 'fs'
import { logger } from '../tools'
import {
  createTrack,
  createTrackZip,
  getTrackDataForDownload,
  getTracksByCreatorId,
  loadTrackForPlayback,
  uploadTrackFromJson
} from '../services/trackService'
import { InvalidInputError } from '../errors/InvalidInputError'
import { NotFoundError } from '../errors/NotFoundError'
import { ProcessingError } from '../errors/ProcessingError'
import { ForbiddenError } from '../errors/ForbiddenError'
import unzipper from 'unzipper'
import { midiToFrames } from '../tools/midiToFrames'
import { midiFilesInVoiceOrder, readUploadPartName } from '../types/UploadPartName'
import { listNames, publicPerformanceRuleBreaches } from '../services/publicPerformanceRule'

const uuid = require('uuid')

const Track = mongoose.model('Track', trackSchema)

const ttsRateMessage = 'TTS rate must be a number from 0.2 to 1.5.'

export const handleLoadTrackForPlayback = async (req: Request, res: Response, next: NextFunction) => {
  const { trackId, performanceId } = req.body

  try {
    if (!isValidObjectId(trackId)) {
      throw new InvalidInputError('Invalid trackId provided.')
    }

    if (!isValidObjectId(performanceId)) {
      throw new InvalidInputError('Invalid performanceId provided.')
    }

    const result = await loadTrackForPlayback(trackId, performanceId)

    return res.status(200).json(result)
  } catch (error) {
    next(error)
  }
}

export const startTrack = async (req: Request, res: Response, next: NextFunction) => {
  const { trackId, performanceId, loop } = req.body

  // The server is the clock authority: it stamps the start time in its own epoch
  // (seconds). Devices sync to the server clock, so no client needs its own
  // shared clock to schedule playback.
  const startTime = Date.now() / 1000

  try {
    if (!isValidObjectId(trackId)) {
      throw new InvalidInputError('Invalid trackId provided.')
    }

    if (!isValidObjectId(performanceId)) {
      throw new InvalidInputError('Invalid performanceId provided.')
    }

    const session = await createSession(trackId, performanceId, Boolean(loop))

    const trackStarted = startSession(session, startTime, req.wss)
    if (trackStarted) {
      res.json({ data: 'Track started.' })
    } else {
      res.json({ data: 'Track already running.' })
    }
  } catch (error) {
    next(error)
  }
}

export const deleteTrack = async (req: Request, res: Response) => {
  try {
    const track = await Track.findById(req.params.id)

    if (!track) {
      return res.status(404).json({ error: 'Track not found' })
    }

    // Check if user owns track
    if (track.creator.toString() !== req.user!._id.toString()) {
      return res.status(401).json({ error: 'Unauthorized' })
    }

    // Soft delete TrackPerformances, if any
    const trackPerformances = await TrackPerformance.find({ track })
    for (const trackPerformance of trackPerformances) {
      trackPerformance.deleted = true
      trackPerformance.deletedAt = new Date()
      trackPerformance.deletedBy = req.user!._id
      await trackPerformance.save()
    }

    // Soft delete track
    track.deleted = true
    track.deletedAt = new Date()
    track.deletedBy = req.user!._id
    await track.save()

    res.status(200).json({ message: 'Track deleted' })
  } catch (error) {
    res.status(500).json({ error: 'Server error' })
  }
}

export const getTracks = async (req: Request, res: Response) => {
  try {
    const allTracks = await getTracksByCreatorId(req.user!._id)
    res.json({ tracks: allTracks })
  } catch (err) {
    res.status(500).json({ Error: 'Failed fetching tracks.' })
  }
}

export const getTrack = async (req: Request, res: Response) => {
  try {
    const track = await Track.find(
      { _id: req.params.id, deleted: { $ne: true } },
      '_id name notes mode waveform ttsRate partialFile ttsFiles'
    )

    if (!track.length) {
      res.status(404).json({ error: 'Track not found' })
      return
    }
    res.json(track)
  } catch (err) {
    logger.error('Failed getting track with:', err)
    res.status(500).json({ Error: 'Failed fetching track.' })
  }
}

export const uploadTrack = async (req: Request, res: Response, next: NextFunction) => {
  const files = Array.isArray(req.files) ? req.files : []
  const validated = validateInputsForUpload(req, files)

  if ('rejection' in validated) {
    deleteUploads(files)
    res.status(400).send({ message: validated.rejection })
    return
  }

  const { name, partialFile, midiVoices, ttsFiles } = validated
  // The frames file built from the MIDI files is stored with the uploads, like an uploaded partials file.
  const framesFile = midiVoices.length ? framesFileFor(name, path.dirname(midiVoices[0].file.path)) : null
  try {
    if (framesFile) {
      writeFramesFile(midiVoices, framesFile.path)
    }

    const partialFileInfo = partialFile
      ? { origName: partialFile.name + '.txt', fileName: partialFile.file.filename, path: partialFile.file.path }
      : framesFile

    const { ttsFilesToSave, ttsLangs, ttsJson } = handleUploadedTtsFiles(ttsFiles)

    const filename = uuid.v4()

    const { partialsCount, chunks } = await chunk(partialFileInfo?.path, ttsJson)

    fs.writeFile(`${process.env.CHUNKS_DIR}/${filename}`, JSON.stringify(chunks), (err: any) => {
      if (err) {
        console.error(err)
        throw new ProcessingError('Failed writing chunks.')
      }
    })

    const notes = req.body.notes
    const mode = req.body.mode
    const waveform = req.body.waveform
    const ttsRate = req.body.ttsRate
    const isPublic = req.body.isPublic === 'true'
    const trackLengthInChunks = chunks.length

    const track = await createTrack(
      filename,
      name,
      mode,
      notes,
      ttsLangs,
      waveform,
      ttsRate,
      ttsFilesToSave,
      partialFileInfo,
      partialsCount,
      isPublic,
      req.user!._id,
      trackLengthInChunks
    )

    // The track keeps the frames file built from the MIDI files, not the MIDI files themselves.
    deleteUploads(midiVoices.map(({ file }) => file))
    res.status(201).json(track)
  } catch (err) {
    logger.error('Failed uploading track with:', err)
    deleteUploads(framesFile ? [...files, framesFile] : files)
    next(err)
  }
}

type PartialFileUpload = { file: File; name: string }
type MidiVoiceUpload = { file: File; name: string }
type TtsFileUpload = { file: File; voice: string; lang: string; name: string }

/** The uploaded files by what their part names say: the MIDI files in voice order. */
interface UploadParts {
  partialFile: PartialFileUpload | null
  midiVoices: MidiVoiceUpload[]
  ttsFiles: TtsFileUpload[]
}

/** A track upload that can be used: the track's name as the track rules read it, and its files by kind. */
interface ValidUpload extends UploadParts {
  name: string
}

/** Why the upload cannot be used, or the name and the files to build the track from. */
const validateInputsForUpload = (req: Request, files: File[]): { rejection: string } | ValidUpload => {
  if (!files.length) {
    return { rejection: 'No files were uploaded.' }
  }

  if (!req.body.name) {
    return { rejection: 'No name provided.' }
  }

  // A field sent more than once, or with a key in brackets, arrives as an array or an object.
  const named = new Track({ name: req.body.name })
  if (named.validateSync(['name'])) {
    return { rejection: 'Track name must be text.' }
  }
  const { name } = named

  if (!req.body.mode) {
    return { rejection: 'No mode provided.' }
  }

  if (!req.body.waveform) {
    return { rejection: 'No waveform provided.' }
  }

  if (new Track({ ttsRate: req.body.ttsRate }).validateSync(['ttsRate'])) {
    return { rejection: ttsRateMessage }
  }

  const parts = uploadPartsOf(files)
  if ('rejection' in parts) {
    return parts
  }
  if (parts.midiVoices.length && parts.partialFile) {
    return { rejection: 'A track takes either a partials file or MIDI files, not both.' }
  }
  if (parts.midiVoices.length && req.body.mode !== 'choir') {
    return { rejection: 'MIDI files can only be used in choir mode.' }
  }
  return { name, ...parts }
}

/**
 * The uploaded files by kind, read from their part names (types/UploadPartName.ts), or why they cannot
 * be used: a part name of no kind, or MIDI voices that do not run from 0 without gaps or repeats.
 */
const uploadPartsOf = (files: File[]): UploadParts | { rejection: string } => {
  let partialFile: PartialFileUpload | null = null
  const midiFiles: { voice: number; file: MidiVoiceUpload }[] = []
  const ttsFiles: TtsFileUpload[] = []
  for (const file of files) {
    const part = readUploadPartName(file.originalname)
    if (!part) {
      return { rejection: `File "${file.originalname}" is not named as a partials, MIDI or TTS file.` }
    }
    if ('partialFile' in part) {
      partialFile ??= { file, ...part.partialFile }
    } else if ('midiFile' in part) {
      const { voice, name } = part.midiFile
      midiFiles.push({ voice, file: { file, name } })
    } else {
      ttsFiles.push({ file, ...part.ttsFile })
    }
  }

  // The voices sent must run from 0, so as many voices as files are needed.
  const midiVoices = midiFilesInVoiceOrder(midiFiles, midiFiles.length)
  if ('rejection' in midiVoices) {
    return midiVoices
  }
  return { partialFile, midiVoices: midiVoices.files, ttsFiles }
}

/**
 * Deletes each file at the path it was stored at. A file already gone is skipped, and a file that
 * cannot be deleted is logged without stopping the rest.
 */
const deleteUploads = (files: { path: string }[]) => {
  for (const file of files) {
    try {
      fs.unlinkSync(file.path)
    } catch (err) {
      if (err instanceof Error && 'code' in err && err.code === 'ENOENT') {
        continue
      }
      logger.error(`Failed deleting upload ${file.path} with:`, err)
    }
  }
}

export const editTrack = async (req: Request, res: Response) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      res.status(400).send({ error: 'Invalid track id.' })
      return
    }

    const track = await Track.findById(req.params.id)
    if (!track) {
      res.status(404).send({ error: 'Track not found.' })
      return
    }

    if (track.creator.toString() !== req.user!._id.toString()) {
      res.status(403).send({ error: 'Forbidden.' })
      return
    }

    const patch = pickEditableTrackFields(req.body)

    // Editing track currently disabled since it doesn't work correctly
    // see https://github.com/wildyeast/sadiss/issues/71#issuecomment-1587183286 for more information
    // TODO: Fix this
    // const { path, partialFileToSave } = handleUploadedPartialFile(<File[]>req.files)
    // if (Object.keys(partialFileToSave).length) {
    //   patch.partialFile = partialFileToSave
    // }

    // const { ttsFilesToSave, ttsLangs, ttsJson } = handleUploadedTtsFiles(<File[]>req.files)
    // if (ttsFilesToSave.length && ttsLangs) {
    //   patch.ttsFiles = ttsFilesToSave
    //   patch.ttsLangs = Array.from(ttsLangs)
    // }

    // const { partialsCount, chunks } = await chunk(path, ttsJson)

    // if (Object.keys(chunks)) {
    //   const filename = uuid.v4()
    //   fs.writeFile(`${process.env.CHUNKS_DIR}/${filename}`, JSON.stringify(chunks), (err: any) => {
    //     if (err) {
    //       console.error(err)
    //     }
    //   })
    // }

    // if (partialsCount > 0 && patch.mode === 'choir') {
    //   patch.partialsCount = partialsCount
    // } else {
    //   patch.partialsCount = undefined
    // }

    // patch.chunks = JSON.stringify(chunks)

    track.set(patch)

    const breaches = await publicPerformanceRuleBreaches({ track })
    if (breaches.length) {
      const performanceNames = listNames(breaches.map((breach) => breach.performanceName))
      res.status(400).send({
        error:
          `A public performance can hold only public tracks, and this track is in these public performances: ${performanceNames}. ` +
          'To make the track private, first make those performances private or remove the track from them.'
      })
      return
    }

    track.save((err, updatedTrack) => {
      if (err instanceof mongoose.Error.ValidationError && err.errors.ttsRate) {
        res.status(400).send({ error: ttsRateMessage })
      } else if (err) {
        res.status(500).send({ error: err.message })
      } else {
        res.json(updatedTrack)
      }
    })
  } catch (err) {
    res.status(500).json({ error: 'Server error' })
  }
}

// The fields the track edit form changes. Everything else, such as the owner,
// the deleted flag and the stored files, stays as it is.
const editableTrackFields = ['name', 'notes', 'mode', 'waveform', 'ttsRate', 'isPublic'] as const

const pickEditableTrackFields = (body: Record<string, unknown>) =>
  Object.fromEntries(editableTrackFields.filter((field) => field in body).map((field) => [field, body[field]]))

export const stopTrack = (req: Request, res: Response) => {
  if (stopSession(req.body.performanceId)) {
    res.send({ message: 'Track stopped.' })
  } else {
    res.status(404).send({ message: 'Performance not found.' })
  }
}

const handleUploadedTtsFiles = (ttsFiles: TtsFileUpload[]) => {
  let ttsLangs: Set<string> | undefined
  let ttsJson: TtsJson | undefined
  let ttsFilesToSave: { origName: string; fileName: string }[] = []
  if (ttsFiles.length) {
    ;({ ttsLangs, ttsJson } = convertSrtToJson(ttsFiles.map(({ file, voice, lang }) => ({ path: file.path, voice, lang }))))
    ttsFilesToSave = ttsFiles.map(({ file, voice, lang, name }) => {
      return {
        voice,
        lang,
        origName: name + '.txt', // Add .txt even if original was .srt
        fileName: file.filename
      }
    })
  }
  return { ttsFilesToSave, ttsLangs, ttsJson }
}

/** Where the frames file built from a track's MIDI files goes, and the name it gets in the track's zip. */
const framesFileFor = (trackName: string, uploadsFolder: string) => {
  const fileName = uuid.v4()
  // Kept to characters that are safe in a file name.
  const origName = `${trackName.replace(/[^\p{L}\p{N} _-]/gu, '_')}_frames.txt`
  return { origName, fileName, path: path.join(uploadsFolder, fileName) }
}

/** Writes the frames file of the uploaded MIDI files, one per voice, to `framesPath`. */
const writeFramesFile = (midiVoices: MidiVoiceUpload[], framesPath: string) => {
  const frames = midiToFrames(midiVoices.map(({ file, name }) => ({ name, bytes: fs.readFileSync(file.path) })))
  fs.writeFileSync(framesPath, frames)
}

export const downloadTrack = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!isValidObjectId(req.params.trackId)) {
      res.status(400).send({ error: 'Invalid track id.' })
      return
    }

    const trackDataForDownload = await getTrackDataForDownload(new Types.ObjectId(req.params.trackId))

    if (req.user!._id.toString() !== trackDataForDownload.creator.toString() && !trackDataForDownload.isPublic) {
      throw new ForbiddenError('Forbidden.')
    }

    const zipFilePath = await createTrackZip(trackDataForDownload)

    res.setHeader('Content-Type', 'application/zip')
    res.setHeader('Content-Disposition', `attachment; filename="${trackDataForDownload.name.replace(' ', '_')}.zip"`)

    res.download(zipFilePath, (err) => {
      if (err) {
        logger.error('Failed downloading track with:', err)
        res.status(500).send({ error: 'Failed downloading track.' })
      }
    })

    // setTimeout(() => {
    //   fs.unlink(zipFilePath, (err) => {
    //     if (err) {
    //       logger.error('Failed deleting zip file with:', err)
    //     }
    //   })
    // }, 10000)
  } catch (err: any) {
    next(err)
  }
}

export const uploadZip = async (req: Request, res: Response, next: NextFunction) => {
  if (!req.headers.cookie) {
    throw new ForbiddenError('Forbidden.')
  }

  if (!req.file) {
    throw new InvalidInputError('No file uploaded.')
  }

  const extractPath = path.join(process.cwd(), 'public', `${uuid.v4()}`)

  if (!fs.existsSync(extractPath)) {
    fs.mkdirSync(extractPath, { recursive: true })
  }

  const zipFilePath = req.file.path

  try {
    await fs
      .createReadStream(zipFilePath)
      .pipe(unzipper.Extract({ path: extractPath }))
      .promise()

    const trackJsonPath = path.join(extractPath, 'track.json')

    if (!fs.existsSync(trackJsonPath)) {
      throw new ProcessingError('No track.json found in zip file.')
    }

    const uploadSuccessful = await uploadTrackFromJson(
      trackJsonPath,
      extractPath,
      process.env.API_BASE_URL + '/api/track/create',
      req.headers.cookie
    )

    if (uploadSuccessful) {
      res.status(201).send({ message: 'Track uploaded successfully.' })
    } else {
      throw new ProcessingError('Error uploading track.')
    }
  } catch (err: any) {
    next(err)
  }
}
