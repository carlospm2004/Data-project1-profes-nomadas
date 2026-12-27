import { createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import Confirmar from './Confirmar.tsx'

function abrir(confirmar: () => Promise<void> = async () => {}) {
  const acciones = { confirmar: vi.fn(confirmar), cerrar: vi.fn() }
  render(
    <Confirmar titulo="¿Borrar la fase?" accion="Borrar la fase" {...acciones}>
      No se puede deshacer.
    </Confirmar>,
  )
  return acciones
}

const boton = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })

/** jsdom no convierte la tecla Escape en el evento "cancel" del <dialog>, así que se lanza a mano. */
function pulsarEscape() {
  const ventana = screen.getByRole('dialog', { name: '¿Borrar la fase?' })
  const evento = createEvent('cancel', ventana, { cancelable: true })
  fireEvent(ventana, evento)
}

test('cancelar o pulsar Escape cierra la ventana sin hacer nada', async () => {
  const { confirmar, cerrar } = abrir()

  await userEvent.click(boton('Cancelar'))
  pulsarEscape()

  expect(cerrar).toHaveBeenCalledTimes(2)
  expect(confirmar).not.toHaveBeenCalled()
})

test('al confirmar, espera a que termine antes de cerrarse', async () => {
  let terminar = () => {}
  const { confirmar, cerrar } = abrir(() => new Promise((resolver) => (terminar = resolver)))

  await userEvent.click(boton('Borrar la fase'))
  pulsarEscape()

  expect(boton('Borrar la fase').disabled).toBe(true)
  expect(boton('Cancelar').disabled).toBe(true)
  expect(cerrar).not.toHaveBeenCalled()

  terminar()
  await waitFor(() => expect(cerrar).toHaveBeenCalledOnce())
  expect(confirmar).toHaveBeenCalledOnce()
})
