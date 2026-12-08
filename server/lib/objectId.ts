import { Types } from 'mongoose'

/**
 * The ObjectId a value from a request names, or undefined if it names none. It
 * names one when it is an ObjectId or the 24-character lowercase hex string an
 * ObjectId prints as. Mongoose's own isValidObjectId also accepts numbers and
 * any 12-character string, which then fail to cast, and other spellings of the
 * same id, which would not match where the id is used as a key or a file name.
 */
export const objectIdFrom = (value: unknown) => {
  if (value instanceof Types.ObjectId) {
    return value
  }
  return typeof value === 'string' && /^[0-9a-f]{24}$/.test(value) ? new Types.ObjectId(value) : undefined
}
