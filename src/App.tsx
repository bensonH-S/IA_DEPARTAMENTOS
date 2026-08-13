import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { ConfirmProvider } from './components/ConfirmProvider'
import { StripFormTrailingSlash } from './components/StripFormTrailingSlash'
import { FormPage } from './pages/FormPage'
import { AdminLayout } from './pages/admin/AdminLayout'
import { AdminFormularioPage } from './pages/admin/AdminFormularioPage'
import { AdminRespostasPage } from './pages/admin/AdminRespostasPage'
import { AdminContatosPage } from './pages/admin/AdminContatosPage'
import { AdminWhatsAppPage } from './pages/admin/AdminWhatsAppPage'
import { AdminLogsPage } from './pages/admin/AdminLogsPage'
import { appBasename } from './lib/basePath'

export default function App() {
  const basename = appBasename()

  return (
    <BrowserRouter basename={basename === '/' ? undefined : basename}>
      <StripFormTrailingSlash />
      <ConfirmProvider>
        <Routes>
          {/* Formulário público: /formulario */}
          <Route path="/" element={<FormPage />} />
          <Route path="/mobile" element={<FormPage />} />

          {/* Admin: /formulario/whatsapp, /formulario/admin, … */}
          <Route element={<AdminLayout />}>
            <Route path="admin" element={<AdminFormularioPage />} />
            <Route path="contatos" element={<AdminContatosPage />} />
            <Route path="respostas" element={<AdminRespostasPage />} />
            <Route path="whatsapp" element={<AdminWhatsAppPage />} />
            <Route path="logs" element={<AdminLogsPage />} />
          </Route>

          {/* Compatibilidade com URLs antigas dentro do basename */}
          <Route path="formulario-admin" element={<Navigate to="/admin" replace />} />
          <Route path="portal" element={<Navigate to="/admin" replace />} />
          <Route path="portal/*" element={<Navigate to="/admin" replace />} />
          <Route path="perguntas" element={<Navigate to="/admin" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 3500,
            style: {
              fontFamily: 'Figtree, sans-serif',
              fontSize: '14px',
              borderRadius: '12px',
              padding: '12px 16px',
            },
            success: {
              style: {
                background: '#ecfdf5',
                color: '#065f46',
                border: '1px solid #a7f3d0',
              },
              iconTheme: { primary: '#059669', secondary: '#fff' },
            },
            error: {
              style: {
                background: '#fef2f2',
                color: '#991b1b',
                border: '1px solid #fecaca',
              },
              iconTheme: { primary: '#dc2626', secondary: '#fff' },
            },
          }}
        />
      </ConfirmProvider>
    </BrowserRouter>
  )
}
