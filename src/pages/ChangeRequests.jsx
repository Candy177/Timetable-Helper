import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { useApp } from '../context'
import { Badge, Button, Card, PageHeader, Table, inputClass } from '../components/ui'

const DAYS = [['Saturday', 'السبت'], ['Sunday', 'الأحد'], ['Monday', 'الإثنين'], ['Tuesday', 'الثلاثاء'], ['Wednesday', 'الأربعاء'], ['Thursday', 'الخميس']]

export default function ChangeRequests() {
  const { t, toast, scheduleSettings } = useApp()
  const TIMES = scheduleSettings.periods.map((p) => `${p.start}–${p.end}`)
  const [requests, setRequests] = useState([])
  const [notes, setNotes] = useState({})
  const [busy, setBusy] = useState(null)
  const load = useCallback(() => api.get('/change-requests').then(setRequests).catch((err) => toast('Could not load change requests / تعذر تحميل طلبات التغيير', err.message)), [toast])
  useEffect(() => { load() }, [load])

  const review = async (request, status) => {
    setBusy(request.id)
    try {
      await api.put(`/change-requests/${request.id}`, { status, adminNote: notes[request.id] ?? '' })
      await load()
      toast(status === 'approved' ? t('Request approved', 'تم قبول الطلب') : t('Request rejected', 'تم رفض الطلب'), request.session_id)
    } catch (err) { toast(t('Could not review request', 'تعذر مراجعة الطلب'), err.message) }
    finally { setBusy(null) }
  }
  const statusLabel = (status) => status === 'approved' ? t('Approved', 'مقبول') : status === 'rejected' ? t('Rejected', 'مرفوض') : t('Pending', 'قيد المراجعة')

  return <>
    <PageHeader title={t('Schedule change requests', 'طلبات تغيير الجدول')} subtitle={t('Approvals are checked against room capacity and timetable conflicts.', 'يتم فحص القاعة والتعارضات قبل اعتماد أي طلب.')} />
    <Card>
      {requests.length ? <Table head={[t('Doctor', 'الدكتور'), t('Session', 'الجلسة'), t('Current time', 'الموعد الحالي'), t('Requested time', 'الموعد المطلوب'), t('Reason', 'السبب'), t('Status and review', 'الحالة والرد')]}>
        {requests.map((r) => <tr key={r.id}>
          <td>{r.name_en}<div className="text-xs text-muted">{r.staff_code}</div></td>
          <td>{r.session_id}</td>
          <td>{r.current_day == null ? '—' : `${t(...DAYS[r.current_day])} • ${TIMES[r.current_slot]}`}</td>
          <td>{t(...DAYS[r.requested_day])} • {TIMES[r.requested_slot]}</td>
          <td className="max-w-56 whitespace-normal">{r.reason}</td>
          <td><div className="min-w-64 space-y-2"><Badge tone={r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'danger' : 'warning'}>{statusLabel(r.status)}</Badge>{r.admin_note && <p className="m-0 text-xs">{r.admin_note}</p>}{r.status === 'pending' && <><input className={inputClass} maxLength={1000} placeholder={t('Optional note to doctor', 'ملاحظة اختيارية للدكتور')} value={notes[r.id] ?? ''} onChange={(e) => setNotes((old) => ({ ...old, [r.id]: e.target.value }))} /><div className="flex gap-2"><Button disabled={busy === r.id} onClick={() => review(r, 'approved')}>{t('Approve', 'قبول')}</Button><Button variant="danger" disabled={busy === r.id} onClick={() => review(r, 'rejected')}>{t('Reject', 'رفض')}</Button></div></>}</div></td>
        </tr>)}
      </Table> : <p className="m-0 text-sm text-muted">{t('No change requests have been submitted.', 'لا توجد طلبات تغيير حالياً.')}</p>}
    </Card>
  </>
}
