/** What `$fetch` throws. */
export interface FailedCall { status?: number, data?: { message?: string } }

/**
 * What to do with an error of a call that changes something: it opens the login page when the login is over,
 * and shows the message of the server otherwise.
 */
export function useCallFailed() {
  const toast = useToast()
  return async (error: unknown) => {
    const { status } = error as FailedCall
    if (status === 401) {
      await navigateTo('/login', { external: true })
      return
    }
    toast.add(status
      ? { title: 'Not saved', description: failureReason(error), color: 'error' }
      : { title: 'The server did not answer', description: 'Your change may not be saved.', color: 'error' })
  }
}

/** Why a call failed, in the words of the server when it has some. */
export function failureReason(error: unknown) {
  const { status, data } = error as FailedCall
  return data?.message || (status ? `The server answered ${status}.` : 'The server did not answer.')
}
