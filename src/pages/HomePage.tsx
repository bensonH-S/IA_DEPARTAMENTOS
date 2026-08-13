import { Link } from 'react-router-dom'
import { Header } from '../components/Header'

export function HomePage() {
  return (
    <div className="page-shell">
      <Header />

      <main className="px-5 pb-16 sm:px-8 lg:px-12">
        <section className="mx-auto max-w-3xl pt-8 pb-8">
          <p className="animate-rise text-2xl font-semibold text-navy sm:text-3xl">
            Informática
          </p>
          <p className="animate-rise stagger-1 mt-3 max-w-lg text-base leading-relaxed text-muted">
            Responda perguntas simples sobre o seu dia a dia. Suas ideias vão orientar Agentes de
            IA nos departamentos.
          </p>
          <Link
            to="/"
            className="btn-primary mt-6 inline-flex rounded-xl bg-orange px-5 py-2.5 text-sm font-semibold text-white no-underline"
          >
            Responder agora
          </Link>
        </section>
      </main>
    </div>
  )
}
