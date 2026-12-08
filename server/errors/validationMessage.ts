import mongoose from 'mongoose'
import { InvalidInputError } from './InvalidInputError'

/** Whether the schema gave this field a cast message of its own; mongoose leaves this out of its types. */
const hasOwnCastMessage = (error: mongoose.Error.CastError) => 'messageFormat' in error && Boolean(error.messageFormat)

/**
 * The message of each field that failed validation, joined into one answer for
 * the client. A value of the wrong type answers with the schema's own cast
 * message where the field has one, and with a short generic line otherwise.
 */
export const validationMessage = (error: mongoose.Error.ValidationError) =>
  Object.values(error.errors)
    .map((fieldError) =>
      fieldError instanceof mongoose.Error.CastError && !hasOwnCastMessage(fieldError)
        ? `${fieldError.path} has an invalid value.`
        : fieldError.message
    )
    .join(' ')

/**
 * Whether every field failed because of its value. A validator that throws
 * anything but an InvalidInputError, such as a failed query, did not judge the
 * value, so the error is the server's and not the client's.
 */
export const refusesValue = (error: mongoose.Error.ValidationError) =>
  Object.values(error.errors).every(
    (fieldError) =>
      !(fieldError instanceof mongoose.Error.ValidatorError) ||
      !fieldError.reason ||
      fieldError.reason instanceof InvalidInputError
  )
