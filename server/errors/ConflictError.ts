/** A request that cannot be done in the state the record is in now, such as removing a track while it plays. */
export class ConflictError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConflictError'
  }
}
