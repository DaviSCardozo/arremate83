import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import { reiniciarHub } from './signalr-falso'

vi.mock('@microsoft/signalr', () => import('./signalr-falso'))

// O jsdom não implementa o <dialog> modal.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true
}
HTMLDialogElement.prototype.close = function () {
  this.open = false
}

afterEach(() => {
  cleanup()
  reiniciarHub()
  sessionStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
