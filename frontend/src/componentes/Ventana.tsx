import { type ReactNode, useEffect, useId, useRef } from 'react'

type Props = {
  titulo: string
  cerrar: () => void
  bloqueada?: boolean // mientras se guarda, Escape no la cierra
  ancha?: boolean // para una lista
  children: ReactNode
}

/** Ventana sobre la página. Se abre al ponerla y se cierra al quitarla. */
function Ventana({ titulo, cerrar, bloqueada = false, ancha = false, children }: Props) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const id = useId()

  useEffect(() => {
    const ventana = dialogo.current!
    ventana.showModal()
    return () => ventana.close()
  }, [])

  return (
    <dialog
      ref={dialogo}
      className={ancha ? 'tarjeta ventana ancha' : 'tarjeta ventana'}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        if (!bloqueada) cerrar()
      }}
    >
      <h2 id={id}>{titulo}</h2>
      {children}
    </dialog>
  )
}

export default Ventana
