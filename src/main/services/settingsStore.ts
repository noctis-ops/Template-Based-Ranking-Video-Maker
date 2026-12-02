import fs from 'node:fs'
import path from 'node:path'
import type { AppSettings } from '@shared/schema'
import { AppSettingsSchema } from '@shared/schema'
import { defaultOutputDir } from '../paths'
import { tryReadJson, writeJsonAtomic } from './fsx'
import type { Logger } from './logger'

export class SettingsStore {
  private value: AppSettings
  private saveTimer: NodeJS.Timeout | null = null

  constructor(
    private readonly file: string,
    private readonly logger: Logger
  ) {
    this.value = this.load()
  }

  private load(): AppSettings {
    const read = tryReadJson<unknown>(this.file)
    if (!read.ok) {
      return {
        outputDir: defaultOutputDir(),
        ffmpegPathOverride: null,
        lastOpened: null,
        cleanExit: true,
        startersSeeded: false
      }
    }
    const parsed = AppSettingsSchema.safeParse(read.data)
    if (!parsed.success) {
      this.logger.warn('settings', 'settings.json is invalid — using defaults')
      return {
        outputDir: defaultOutputDir(),
        ffmpegPathOverride: null,
        lastOpened: null,
        cleanExit: true,
        startersSeeded: false
      }
    }
    return parsed.data
  }

  get(): AppSettings {
    return this.value
  }

  update(patch: Partial<AppSettings>): AppSettings {
    this.value = { ...this.value, ...patch }
    this.persist()
    return this.value
  }

  private persist(): void {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      writeJsonAtomic(this.file, this.value, { backup: false })
    } catch (err) {
      this.logger.error('settings', 'could not write settings.json', String(err))
    }
  }

  /** `cleanExit` is set false on boot and true when the app closes normally (§22.1). */
  markRunning(): void {
    this.value = { ...this.value, cleanExit: false }
    this.persist()
  }

  markCleanExit(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.value = { ...this.value, cleanExit: true }
    this.persist()
  }
}
