export async function connect() {
  const serviceWorker = navigator.serviceWorker
  if (!serviceWorker) throw new Error('This example needs a browser with service worker support.')

  const registration = await serviceWorker.register('./worker.js', { type: 'module', scope: './' })
  // Wait for our own worker even when more than one example is open.
  const script = new URL('worker.js', registration.scope).href
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      serviceWorker.removeEventListener('controllerchange', checkController)
      reject(new Error('The example could not start. Reload to try again.'))
    }, 15_000)
    function checkController() {
      if (serviceWorker.controller?.scriptURL !== script) return
      clearTimeout(timeout)
      serviceWorker.removeEventListener('controllerchange', checkController)
      resolve()
    }
    serviceWorker.addEventListener('controllerchange', checkController)
    checkController()
  })
  return new URL('graphql', registration.scope)
}

export function showError(error: unknown) {
  const root = document.getElementById('root')
  if (root) root.textContent = error instanceof Error ? error.message : String(error)
}
