import { Types } from 'mongoose'

/**
 * Tracks, performances and track performances are deleted softly: they stay in
 * the database, marked deleted, and every read leaves them out with this filter.
 */
export const notDeleted = { deleted: { $ne: true } }

interface SoftDeletable {
  deleted: boolean
  deletedAt: Date
  deletedBy: Types.ObjectId
  save(): Promise<unknown>
}

/** Marks a record deleted by an account, now, and saves it. */
export const softDelete = async (record: SoftDeletable, userId: Types.ObjectId) => {
  record.deleted = true
  record.deletedAt = new Date()
  record.deletedBy = userId
  await record.save()
}
