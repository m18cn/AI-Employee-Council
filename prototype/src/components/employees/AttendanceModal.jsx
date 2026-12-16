import { History } from 'lucide-react'
import { STATUS_META } from '../ui/StatusBadge.jsx'
import { useApp } from '../../state/AppContext.jsx'
import Button from '../ui/Button.jsx'
import Modal from '../ui/Modal.jsx'
import Pill from '../ui/Pill.jsx'

export default function AttendanceModal({ employee, onClose }) {
  const { tasks } = useApp()
  if (!employee) return null
  const liveRecords = tasks
    .filter((task) => (task.employeeIds || []).includes(employee.id))
    .map((task) => ({
      key: `live-${task.id}`,
      taskTitle: task.title,
      period: task.createdAt,
      contribution: task.seatStatus?.[employee.id]?.stance || '参与独立分析与圆桌讨论',
      status: task.status,
      live: true,
    }))
  const pastRecords = (employee.history || []).map((item, index) => ({
    key: `past-${index}`,
    taskTitle: item.taskTitle,
    period: item.period,
    contribution: item.contribution,
    status: item.outcome === '已批准' ? 'APPROVED' : item.outcome === '投票中' ? 'VOTING' : 'DISCUSSING',
    outcome: item.outcome,
    live: false,
  }))
  const records = [...liveRecords, ...pastRecords]

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={`历史参会记录 · ${employee.name}`}
      description={`${employee.role} · 合计 ${records.length} 场圆桌会议（含当前进行中的任务）`}
      footer={<Button variant="secondary" size="sm" onClick={onClose}>关闭</Button>}
    >
      {records.length ? (
        <div className="space-y-2.5">
          {records.map((record) => (
            <div key={record.key} className="rounded-lg border border-line bg-slate-50/50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                  <History size={13} className="text-brand" />
                  {record.taskTitle}
                </div>
                <Pill tone={STATUS_META[record.status]?.tone || 'neutral'}>
                  {record.outcome || STATUS_META[record.status]?.label || record.status}
                </Pill>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-ink-subtle">
                <span className="font-mono">{record.period}</span>
                {record.live ? <span className="text-brand">当前任务</span> : <span>历史会议</span>}
              </div>
              <p className="mt-1.5 text-xs leading-5 text-ink-muted">{record.contribution}</p>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-xs text-ink-subtle">
          该员工尚未参加过圆桌会议。
        </div>
      )}
    </Modal>
  )
}
