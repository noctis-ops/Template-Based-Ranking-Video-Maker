import type { AppError, Result } from '@shared/schema'
import type { Logger } from '../services/logger'

export function ok<T>(data: T): Result<T> {
  return { ok: true, data }
}

export function fail(code: string, message: string, detail?: string): Result<never> {
  return { ok: false, error: { code, message, detail } }
}

interface CodedError extends Error {
  code?: string
  detail?: string
}

/** Every IPC handler goes through this: no thrown error ever reaches the renderer. */
export async function guard<T>(logger: Logger, scope: string, fn: () => Promise<T> | T): Promise<Result<T>> {
  try {
    return ok(await fn())
  } catch (err) {
    const e = err as CodedError
    const appError: AppError = {
      code: e.code ?? 'E_UNEXPECTED',
      message: e.message ?? 'Something went wrong.',
      detail: e.detail
    }
    logger.error(scope, appError.message, e.detail ?? e.stack ?? '')
    return { ok: false, error: appError }
  }
}
