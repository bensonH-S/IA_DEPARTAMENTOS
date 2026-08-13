import type { ReactNode } from 'react'
import logoMark from '../../assets/Logo_Alvim_Icone_transparent.png'
import '../../styles/ck-visitas.css'
import '../../styles/ck-form.css'

export type FormMobileMetric = {
  value: ReactNode
  label: string
  accent?: boolean
}

type Props = {
  /** Linha 1 do título (Fraunces), ex.: Informática */
  titleLine1: string
  /** Linha 2 opcional, ex.: Formulário */
  titleLine2?: string
  /** Sub curto (~30ch), branco 72% */
  sub: string
  metrics?: FormMobileMetric[]
  children: ReactNode
  brand?: string
}

/**
 * Shell mobile ck-visitas (padrão Meridian atual):
 * stage navy (glow + mesh) → sheet paper com radius 22px.
 */
export function FormMobileShell({
  titleLine1,
  titleLine2,
  sub,
  metrics,
  children,
  brand = 'Grupo Alvim',
}: Props) {
  return (
    <div className="ck-visitas ck-form">
      <div className="ck-visitas__scroll">
        <header className="ck-visitas__stage">
          <div className="ck-visitas__glow ck-visitas__glow--a" aria-hidden />
          <div className="ck-visitas__glow ck-visitas__glow--b" aria-hidden />
          <div className="ck-visitas__mesh" aria-hidden />

          <div className="ck-visitas__stage-inner">
            <div className="ck-visitas__hero-row ck-visitas__anim ck-visitas__anim--2">
              <div className="ck-form__hero-text">
                <p className="ck-visitas__mark-text">{brand}</p>
                <h1 className="ck-visitas__title">
                  {titleLine1}
                  {titleLine2 ? (
                    <>
                      <br />
                      {titleLine2}
                    </>
                  ) : null}
                </h1>
              </div>
              <img
                src={logoMark}
                alt=""
                className="ck-visitas__mark-icon"
                width={72}
                height={72}
                decoding="async"
              />
            </div>

            <p className="ck-visitas__sub ck-visitas__anim ck-visitas__anim--3">{sub}</p>

            {metrics && metrics.length > 0 ? (
              <div
                className="ck-visitas__metrics ck-visitas__anim ck-visitas__anim--3"
                aria-live="polite"
              >
                {metrics.map((m) => (
                  <div
                    key={m.label}
                    className={`ck-visitas__metric${m.accent ? ' ck-visitas__metric--accent' : ''}`}
                  >
                    <strong>{m.value}</strong>
                    <span>{m.label}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </header>

        <div className="ck-visitas__sheet ck-visitas__anim ck-visitas__anim--4">{children}</div>
      </div>
    </div>
  )
}
