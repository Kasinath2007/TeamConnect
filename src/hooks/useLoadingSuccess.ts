import { useState, useCallback, useRef, useEffect } from 'react'

/**
 * Hook to manage MICRO-INTERACTION: Loading to Success
 * Seamlessly tracks loading -> success transition -> reset.
 * Guarantees that errors restore the button to idle without showing false success.
 */
export function useLoadingSuccess(successDuration = 1500) {
  const [isLoading, setIsLoading] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
      }
    }
  }, [])

  const execute = useCallback(
    async <T,>(action: () => Promise<T>): Promise<T> => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      setIsLoading(true)
      setIsSuccess(false)
      try {
        const result = await action()
        setIsLoading(false)
        setIsSuccess(true)
        timerRef.current = window.setTimeout(() => {
          setIsSuccess(false)
        }, successDuration)
        return result
      } catch (err) {
        setIsLoading(false)
        setIsSuccess(false)
        throw err
      }
    },
    [successDuration]
  )

  const triggerSuccess = useCallback(
    (callback?: () => void) => {
      setIsLoading(false)
      setIsSuccess(true)
      timerRef.current = window.setTimeout(() => {
        setIsSuccess(false)
        callback?.()
      }, successDuration)
    },
    [successDuration]
  )

  const reset = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setIsLoading(false)
    setIsSuccess(false)
  }, [])

  return { isLoading, isSuccess, execute, triggerSuccess, reset, setIsLoading, setIsSuccess }
}
