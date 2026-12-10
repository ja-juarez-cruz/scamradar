import { useCallback, useEffect, useRef, useState } from 'react'
import type { CheckResult, PendingCheck, Signal } from '../server/engine/types.ts'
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
      })
      update((current) => ({ ...current, result }))
    } catch (error) {
      update((current) => ({ ...current, error: error instanceof CheckError ? error.code : 'server' }))
    }
  }, [])

  return { state, run }
}
