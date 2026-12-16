import { useMemo, useState } from 'react'
import { Search, UserPlus } from 'lucide-react'
import AttendanceModal from '../components/employees/AttendanceModal.jsx'
import EmployeeCard from '../components/employees/EmployeeCard.jsx'
import EmployeeDrawer from '../components/employees/EmployeeDrawer.jsx'
import Button from '../components/ui/Button.jsx'
import Modal from '../components/ui/Modal.jsx'
import { ROLE_CATEGORIES, SKILL_LABEL } from '../data/constants.js'
import { cn } from '../lib/cn.js'
import { useApp } from '../state/AppContext.jsx'

export default function EmployeesPage() {
  const { employees, saveEmployee, deleteEmployee, toggleEmployee } = useApp()
  const [roleFilter, setRoleFilter] = useState('全部')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState(null)
  const [historyEmployee, setHistoryEmployee] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)

  const categories = useMemo(
    () => ['全部', ...ROLE_CATEGORIES.filter((category) => employees.some((employee) => employee.roleCategory === category))],
    [employees],
  )
  const counts = useMemo(
    () => Object.fromEntries(categories.map((category) => [category, category === '全部' ? employees.length : employees.filter((employee) => employee.roleCategory === category).length])),
    [categories, employees],
  )

  const visible = employees.filter((employee) => {
    if (roleFilter !== '全部' && employee.roleCategory !== roleFilter) return false
    const keyword = search.trim().toLowerCase()
    if (!keyword) return true
    const haystack = [
      employee.name,
      employee.role,
      employee.model,
      employee.persona,
      employee.expertise,
      ...(employee.skills || []).map((id) => SKILL_LABEL[id] || id),
    ].join(' ').toLowerCase()
    return haystack.includes(keyword)
  })

  const handleSave = async (payload) => {
    const saved = await saveEmployee(payload)
    if (saved) setEditing(null)
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    await deleteEmployee(deleteTarget.id)
    setDeleteTarget(null)
  }

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-5 px-6 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-ink">AI 员工档案</h1>
          <p className="mt-1 text-xs leading-5 text-ink-muted">
            长期角色库 · 独立人设与思考规则 · 公司规范 / 岗位模板 / 个人规范三层组合
          </p>
        </div>
        <Button variant="primary" size="md" onClick={() => setEditing({})}>
          <UserPlus size={14} />
          招聘新 AI 员工
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="按岗位筛选">
          {categories.map((category) => (
            <button
              key={category}
              type="button"
              role="tab"
              aria-selected={roleFilter === category}
              onClick={() => setRoleFilter(category)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
                roleFilter === category
                  ? 'border-brand/35 bg-brand-soft text-brand'
                  : 'border-line bg-white text-ink-muted hover:border-line-strong hover:text-ink',
              )}
            >
              {category}
              <span className="font-mono text-[10px] tabular-nums opacity-70">{counts[category]}</span>
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="搜索员工"
            placeholder="搜索姓名、岗位、模型或技能…"
            className="h-9 w-full rounded-lg border border-line bg-white pl-8 pr-3 text-xs text-ink outline-none transition placeholder:text-ink-subtle/70 focus:border-brand focus:ring-2 focus:ring-brand/15"
          />
        </div>
      </div>

      {visible.length ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((employee) => (
            <EmployeeCard
              key={employee.id}
              employee={employee}
              onEdit={(item) => setEditing({ ...item, skills: [...(item.skills || [])], history: [...(item.history || [])] })}
              onHistory={setHistoryEmployee}
              onDelete={setDeleteTarget}
              onToggle={toggleEmployee}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line bg-white/70 px-6 py-14 text-center">
          <div className="text-xs font-medium text-ink">没有符合条件的 AI 员工</div>
          <p className="text-[11px] text-ink-subtle">尝试调整岗位筛选、清空搜索关键词，或招聘一名新员工。</p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setRoleFilter('全部')
              setSearch('')
            }}
          >
            清除筛选
          </Button>
        </div>
      )}

      {editing !== null ? (
        <EmployeeDrawer
          key={editing.id || 'new-employee'}
          employee={editing.id ? editing : null}
          onClose={() => setEditing(null)}
          onSave={handleSave}
        />
      ) : null}

      {historyEmployee ? (
        <AttendanceModal employee={historyEmployee} onClose={() => setHistoryEmployee(null)} />
      ) : null}

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="删除 AI 员工"
        description="删除后该员工不再出现在新任务的参与列表中；历史任务中的员工快照与会议记录不会受影响。"
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDeleteTarget(null)}>取消</Button>
            <Button variant="danger" size="sm" onClick={handleDelete}>确认删除</Button>
          </>
        }
      >
        <p className="text-xs leading-6 text-ink-muted">
          确认删除员工 <span className="font-semibold text-ink">{deleteTarget?.name}</span>（{deleteTarget?.role}）吗？此操作不可撤销。
        </p>
      </Modal>
    </div>
  )
}
