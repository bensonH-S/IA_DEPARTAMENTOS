import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { appBasename } from '../lib/basePath'

/** Garante /formulario sem barra final (não mexe em /formulario/whatsapp etc.). */
export function StripFormTrailingSlash() {
  const location = useLocation()
  const bare = appBasename()

  useEffect(() => {
    if (!bare || bare === '/') return
    const { pathname, search, hash } = window.location
    if (pathname === `${bare}/`) {
      window.history.replaceState(null, '', `${bare}${search}${hash}`)
    }
  }, [bare, location.pathname, location.search, location.hash])

  return null
}
