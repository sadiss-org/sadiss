import mongoose from 'mongoose'

/** The message of each field that failed validation, joined into one answer for the client. */
export const validationMessage = (error: mongoose.Error.ValidationError) =>
  Object.values(error.errors)
    .map(({ message }) => message)
    .join(' ')
