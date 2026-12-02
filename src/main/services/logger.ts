import fs from 'node:fs'
import path from 'node:path'

const MAX_BYTES = 2 * 1024 * 1024
const MAX_FILES = 3

export class Logger {
  private stream: fs.WriteStream | null = null
  private lastError: string | null = null

  constructor(private readonly file: string) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    this.rotateIfNeeded()
    this.stream = fs.createWriteStream(file, { flags: 'a' })
    this.stream.on('error', () => {
      // never throw from logging
      this.stream = null
    })
  }

  private rotateIfNeeded(): void {
    try {
      if (!fs.existsSync(this.file)) return
      if (fs.statSync(this.file).size < MAX_BYTES) return
      for (let i = MAX_FILES - 1; i >= 1; i--) {
        const from = `${this.file}.${i}`
        const to = `${this.file}.${i + 1}`
        if (fs.existsSync(from)) fs.renameSync(from, to)
      }
      fs.renameSync(this.file, `${this.file}.1`)
    } catch {
      /* ignore rotation failures */
    }
  }

  write(level: 'info' | 'warn' | 'error' | 'debug', scope: string, message: string, detail?: unknown): void {
    const line = `[${new Date().toISOString()}] ${level.toUpperCase()} ${scope}: ${message}${
      detail === undefined ? '' : ` :: ${typeof detail === 'string' ? detail : safeJson(detail)}`
    }`
    this.stream?.write(line + '\n')
    if (level === 'error') this.lastError = line
    if (process.env.RVM_LOG_STDOUT === '1') {
      // eslint-disable-next-line no-console
      console.log(line)
    }
  }

  info(scope: string, message: string, detail?: unknown): void {
    this.write('info', scope, message, detail)
  }
  warn(scope: string, message: string, detail?: unknown): void {
    this.write('warn', scope, message, detail)
  }
  error(scope: string, message: string, detail?: unknown): void {
    this.write('error', scope, message, detail)
  }
  debug(scope: string, message: string, detail?: unknown): void {
    this.write('debug', scope, message, detail)
  }

  tail(lines = 200): string {
    try {
      const content = fs.readFileSync(this.file, 'utf8').split('\n')
      return content.slice(-lines).join('\n')
    } catch {
      return this.lastError ? this.lastError : ''
    }
  }

  close(): void {
    this.stream?.end()
    this.stream = null
  }
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}
