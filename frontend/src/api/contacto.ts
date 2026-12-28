// Llamada a la API de contacto (backend/app/contacto.py).

import { pedir } from './peticiones.ts'

/** El número lleva solo cifras, con el prefijo del país. Vacío si no está configurado. */
export type Contacto = { whatsapp: string | null }

export const verContacto = (): Promise<Contacto> => pedir('/api/contacto')

/** Dirección que abre el chat con ese número, en la aplicación o en WhatsApp Web. */
export const urlWhatsapp = (numero: string) => `https://wa.me/${numero}`
