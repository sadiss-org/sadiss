import { Types } from 'mongoose'

export interface UserDocument {
  _id: Types.ObjectId
  username: string
  password: string
  email: string
}
