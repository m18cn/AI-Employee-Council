import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info, Loader2 } from 'lucide-react'
import Sidebar from './components/layout/Sidebar.jsx'
import RoundtableList from './components/layout/RoundtableList.jsx'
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
  const [listOpen, setListOpen] = useState(false)

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
  }, [page, activeTaskId])

  useEffect(() => {
    if (!listOpen) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setListOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [listOpen])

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
        <TopBar onOpenRoundtableList={() => setListOpen(true)} />
        <div className="flex min-h-0 min-w-0 flex-1">
          <aside className="hidden w-[248px] shrink-0 overflow-hidden border-r border-line lg:block" aria-label="圆桌导航">
            <RoundtableList />
          </aside>
          <main ref={mainRef} className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-canvas" aria-label="工作区">
            {page === 'dashboard' ? <DashboardPage /> : null}
            {page === 'roundtable' ? <RoundtablePage /> : null}
            {page === 'proposals' ? <ProposalsPage /> : null}
            {page === 'decision-map' ? <DecisionMapPage /> : null}
            {page === 'execution' ? <ExecutionPage /> : null}
            {page === 'employees' ? <EmployeesPage /> : null}
          </main>
        </div>
      </div>
      {listOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="圆桌列表">
          <button
            type="button"
            aria-label="关闭圆桌列表"
            className="absolute inset-0 bg-slate-900/30"
            onClick={() => setListOpen(false)}
          />
          <div className="relative z-10 flex h-full w-[300px] max-w-[85vw] flex-col bg-white shadow-soft">
            <RoundtableList onSelect={() => setListOpen(false)} onClose={() => setListOpen(false)} />
          </div>
        </div>
      ) : null}
      <Toast />
    </div>
  )
}
