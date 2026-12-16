import { useEffect, useRef } from 'react'
import { AlertTriangle, CheckCircle2, Info, Loader2 } from 'lucide-react'
import Sidebar from './components/layout/Sidebar.jsx'
import TopBar from './components/layout/TopBar.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import DecisionMapPage from './pages/DecisionMapPage.jsx'
import EmployeesPage from './pages/EmployeesPage.jsx'
import ExecutionPage from './pages/ExecutionPage.jsx'
import ProposalsPage from './pages/ProposalsPage.jsx'
import RoundtablePage from './pages/RoundtablePage.jsx'
import { useApp } from './state/AppContext.jsx'

function Toast() {
  const { toast } = useApp()
  if (!toast) return null
  const Icon = toast.tone === 'success' ? CheckCircle2 : toast.tone === 'error' ? AlertTriangle : Info
  const iconClass = toast.tone === 'success' ? 'text-emerald-300' : toast.tone === 'error' ? 'text-rose-300' : 'text-sky-300'
  return (
    <div
      key={toast.id}
      role={toast.tone === 'error' ? 'alert' : 'status'}
      className="toast-in fixed bottom-24 right-5 z-[60] flex max-w-md items-start gap-2.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs leading-5 text-white shadow-soft"
    >
      <Icon size={15} className={`mt-0.5 shrink-0 ${iconClass}`} />
      <span>{toast.message}</span>
    </div>
  )
}

export default function App() {
  const { page, activeTaskId, remote, remoteLoading } = useApp()
  const mainRef = useRef(null)

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
  }, [page, activeTaskId])

  if (remote && remoteLoading) {
    return (
      <div className="aec-app flex h-full w-full items-center justify-center bg-canvas text-ink">
        <div className="flex items-center gap-2 rounded-xl border border-line bg-white px-4 py-3 text-xs text-ink-muted shadow-card">
          <Loader2 size={14} className="animate-spin text-brand" />
          正在加载 AI Employee Council…
        </div>
      </div>
    )
  }

  return (
    <div className="aec-app flex h-full w-full overflow-hidden bg-canvas text-ink">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main ref={mainRef} className="min-h-0 flex-1 overflow-y-auto bg-canvas" aria-label="工作区">
          {page === 'dashboard' ? <DashboardPage /> : null}
          {page === 'roundtable' ? <RoundtablePage /> : null}
          {page === 'proposals' ? <ProposalsPage /> : null}
          {page === 'decision-map' ? <DecisionMapPage /> : null}
          {page === 'execution' ? <ExecutionPage /> : null}
          {page === 'employees' ? <EmployeesPage /> : null}
        </main>
      </div>
      <Toast />
    </div>
  )
}
