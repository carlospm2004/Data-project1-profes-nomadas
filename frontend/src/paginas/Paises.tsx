import { useEffect, useState } from 'react'

type Pais = {
  id: number
  codigo_iso: string
  nombre: string
}

function Paises() {
  const [paises, setPaises] = useState<Pais[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    async function cargarPaises() {
      try {
        const respuesta = await fetch('/api/paises')
        if (!respuesta.ok) throw new Error(`Error ${respuesta.status}`)
        setPaises(await respuesta.json())
      } catch {
        setError(true)
      }
    }
    cargarPaises()
  }, [])

  return (
    <>
      <h1>Países</h1>
      {error && (
        <p role="alert">
          No se han podido cargar los países. Comprueba que el backend y la base
          de datos están encendidos.
        </p>
      )}
      {!error && !paises && <p>Cargando…</p>}
      {paises && (
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">Código</th>
              <th scope="col">País</th>
            </tr>
          </thead>
          <tbody>
            {paises.map((pais) => (
              <tr key={pais.id}>
                <td>{pais.codigo_iso}</td>
                <td>{pais.nombre}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

export default Paises
