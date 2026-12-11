import { useCallback, useEffect, useRef, useState } from 'react'
import type { CheckResult, PendingCheck, Signal } from '../server/engine/types.ts'
import { accessToken } from './lib/account.ts'
import { check, CheckError, type CheckErrorCode, type CheckRequest } from './lib/api.ts'

export interface CheckState {
  request: CheckRequest
  checks: PendingCheck[]
  signals: Signal[]
  result?: CheckResult
  error?: CheckErrorCode
}

/** Runs one check at a time and exposes its progress. */
export function useCheck() {
  const [state, setState] = useState<CheckState | null>(null)
  const running = useRef<AbortController | null>(null)
  /** Screenshots the person has left today, once the server said so. */
  const [imagesLeft, setImagesLeft] = useState<number | undefined>(undefined)
  useEffect(() => () => running.current?.abort(), [])

  const run = useCallback(async (request: CheckRequest) => {
    running.current?.abort()
    const controller = new AbortController()
    running.current = controller
    const update = (change: (state: CheckState) => CheckState) => {
      if (!controller.signal.aborted) setState((current) => current && change(current))
    }
    setState({ request, checks: [], signals: [] })
    try {
      const result = await check(request, controller.signal, (event) => {
        if (event.event === 'start') update((current) => ({ ...current, checks: event.checks }))
        if (event.event === 'signal') update((current) => ({ ...current, signals: [...current.signals, event.signal] }))
        if (event.event === 'images_left') setImagesLeft(event.left)
      }, accessToken)
      update((current) => ({ ...current, result }))
    } catch (error) {
      update((current) => ({ ...current, error: error instanceof CheckError ? error.code : 'server' }))
    }
  }, [])

  return { state, run, imagesLeft }
}
