import { format as formatMessage } from 'util'
import { createLogger, format, transports } from 'winston'
const { combine, timestamp, printf, colorize } = format

const myFormat = printf(({ level, message, timestamp, [Symbol.for('splat')]: args = [] }) => {
  // Winston already appends a leading Error's message to plain log lines.
  const [first] = args
  const included = first instanceof Error && typeof message === 'string' && message.endsWith(` ${first.message}`)
  const extra = included ? args.slice(1) : args
  return `${timestamp} ${level}: ${formatMessage(message, ...extra)}`
})

let desiredLogLevel = 'info'
if (process.env.NODE_ENV === 'test' || process.env.NODE_ENV === 'development') {
  desiredLogLevel = 'debug'
}

export const logger = createLogger({
  level: desiredLogLevel,
  format: combine(timestamp(), colorize(), myFormat),
  transports: [new transports.Console()]
})
