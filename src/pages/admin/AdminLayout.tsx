import { Link, NavLink, Outlet } from 'react-router-dom'
import logoAlvim from '../../assets/Logo_Alvim_Icone_transparent.png'

const tabs = [
  { to: '/admin', label: 'Questionário' },
  { to: '/contatos', label: 'Contatos' },
  { to: '/respostas', label: 'Respostas' },
  { to: '/whatsapp', label: 'WhatsApp' },
  { to: '/logs', label: 'Logs' },
]

export function AdminLayout() {
  return (
    <div className="min-h-screen bg-[#f4f2f8]">
      <div className="sticky top-0 z-50 bg-white shadow-sm">
        <header className="border-b border-navy/10 px-5 py-3 sm:px-8">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <Link to="/admin" className="inline-flex items-center gap-3 no-underline">
              <img
                src={logoAlvim}
                alt="Informática"
                className="h-12 w-auto object-contain sm:h-14"
              />
              <div>
                <p className="text-lg font-semibold text-navy sm:text-xl">Informática</p>
              </div>
            </Link>
          </div>
        </header>

        <nav className="border-b border-navy/10">
          <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-5 sm:px-8">
            {tabs.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  `shrink-0 cursor-pointer border-b-2 px-4 py-3 text-sm font-semibold no-underline transition-colors ${
                    isActive
                      ? 'border-orange text-orange'
                      : 'border-transparent text-muted hover:border-navy/20 hover:text-navy'
                  }`
                }
              >
                {tab.label}
              </NavLink>
            ))}
          </div>
        </nav>
      </div>

      <main className="mx-auto max-w-6xl px-5 py-6 sm:px-8">
        <Outlet />
      </main>
    </div>
  )
}
