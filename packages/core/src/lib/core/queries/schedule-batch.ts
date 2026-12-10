// On Node, include promise continuations before dispatching. Other runtimes
// can dispatch in an immediate or timer when they don't provide nextTick.
export const scheduleBatch: (callback: () => void) => void =
  typeof process === 'object' && typeof process.nextTick === 'function'
    ? callback => {
        Promise.resolve().then(() => process.nextTick(callback))
      }
    : typeof setImmediate === 'function'
      ? setImmediate
      : callback => {
          setTimeout(callback)
        }
