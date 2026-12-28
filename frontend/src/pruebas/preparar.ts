// Se ejecuta antes de cada archivo de tests.

import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { olvidarFiltros } from '../filtros.ts'

afterEach(() => {
  cleanup()
  olvidarFiltros()
})

// jsdom todavía no sabe abrir ni cerrar un <dialog>. Solo se simula eso: lo demás es suyo.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true
}
HTMLDialogElement.prototype.close = function () {
  this.open = false
}
