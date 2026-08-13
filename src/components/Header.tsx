import { Link } from 'react-router-dom'
import logoIcone from '../assets/Logo_Alvim_Icone_transparent.png'

type Props = {
  compact?: boolean
}

export function Header({ compact = false }: Props) {
  return (
    <header className="sticky top-0 z-50 border-b border-navy/10 bg-white px-5 py-2.5 sm:px-8">
      <div className="flex items-center gap-3">
        <Link to="/" className="inline-flex items-center gap-2.5 no-underline">
          <img
            src={logoIcone}
            alt="Informática"
            className={
              compact
                ? 'h-10 w-auto object-contain sm:h-11'
                : 'h-12 w-auto object-contain sm:h-14'
            }
          />
          <div>
            <p className="text-sm font-semibold text-navy sm:text-base">Informática</p>
            <p className="text-xs text-muted">Formulário</p>
          </div>
        </Link>
      </div>
    </header>
  )
}
