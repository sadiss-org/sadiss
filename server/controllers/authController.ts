import { NextFunction, Request, Response } from 'express'
import { LOGIN_COOKIE, generateToken } from '../services/authService'

export const login = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      // Passport somehow didn't find a user, should not happen
      return res.status(401).json({ message: 'Unauthorized' })
    }

    const token = generateToken(req.user._id.toString())

    const secureOption = process.env.NODE_ENV === 'production'

    res
      .cookie(LOGIN_COOKIE, token, {
        httpOnly: true,
        secure: secureOption,
        //@ts-ignore 'Strict' seems to be correct here, not 'strict'
        sameSite: 'Strict',
        expires: new Date(Date.now() + 1000 * 60 * 60 * 24) // 1 day
      })
      .json({ message: 'Login successful' })
  } catch (error) {
    next(error)
  }
}

export const isLoggedIn = async (req: Request, res: Response) => {
  try {
    res.json({ message: 'Logged in', userId: req.user?._id })
  } catch (err) {
    res.status(500).json({ message: 'Failed to check login status' })
  }
}

export const logout = async (req: Request, res: Response) => {
  try {
    res.clearCookie(LOGIN_COOKIE).json({ message: 'Logged out' })
  } catch (err) {
    res.status(500).json({ message: 'Failed to logout' })
  }
}
