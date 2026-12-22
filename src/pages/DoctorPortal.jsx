import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { useApp } from '../context'
import { Badge, Button, Card, PageHeader, Table, inputClass } from '../components/ui'

const DAYS = [['Saturday', 'السبت'], ['Sunday', 'الأحد'], ['Monday', 'الإثنين'], ['Tuesday', 'الثلاثاء'], ['Wednesday', 'الأربعاء'], ['Thursday', 'الخميس']]
const MARKS = { P: ['Preferred', 'مفضل', 'bg-secondary text-white'], A: ['Available', 'متاح', 'bg-success-soft text-success'], V: ['Avoid', 'تجنب', 'bg-warning-soft text-warning'], U: ['Unavailable', 'غير متاح', 'bg-danger-soft text-danger'] }

function Schedule({ schedule, t }) {
  const { scheduleSettings } = useApp()
  const times = scheduleSettings.periods.map((p) => `${p.start}–${p.end}`)
  const byDay = DAYS.map((_, day) => schedule.filter((s) => s.day === day).sort((a, b) => a.slot - b.slot))
  return <>
    <PageHeader title={t('My timetable', 'جدولي الدراسي')} subtitle={t('Only your assigned sessions are shown here.', 'يعرض الجلسات المسندة إليك فقط.')} />
    {!schedule.length && <Card className="text-center text-muted">{t('No sessions have been placed for you yet.', 'لا توجد جلسات موزعة لك حتى الآن.')}</Card>}
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {byDay.map((sessions, day) => scheduleSettings.days.includes(day) && <Card key={day} className="space-y-3"><h2 className="m-0 font-bold">{t(...DAYS[day])}</h2>
        {sessions.map((s) => <div key={s.id} className="rounded-xl bg-low p-3">
          <div className="font-mono text-xs text-secondary">{times[s.slot]}</div>
          <div className="font-semibold">{s.code} • {t(s.title, s.titleAr)}</div>
          <div className="text-xs text-muted">{s.kind === 'lecture' ? t('Lecture', 'محاضرة') : t(`Section ${s.group}`, `سيكشن ${s.group}`)} • {s.roomInfo ? t(s.roomInfo.en, s.roomInfo.ar) : '—'}</div>
        </div>)}
        {!sessions.length && <p className="m-0 text-xs text-muted">{t('No sessions', 'لا توجد جلسات')}</p>}
      </Card>)}
    </div>
  </>
}

function Availability({ data, t, toast }) {
  const { scheduleSettings } = useApp()
  const PERIODS = scheduleSettings.periods.map((p) => p.start)
  const saved = data?.availability
  const [grid, setGrid] = useState(() => saved?.grid?.map((row) => row.split('')) ?? DAYS.map(() => Array(12).fill('A')))
  const [maxConsecutive, setMaxConsecutive] = useState(saved?.maxConsecutive ?? 2)
  const [rest, setRest] = useState(saved?.rest ?? 'none')
  const [notes, setNotes] = useState(saved?.notes ?? '')
  const [brush, setBrush] = useState('P')
  const [busy, setBusy] = useState(false)
  const paint = (day, period) => setGrid((old) => old.map((row, d) => row.map((value, p) => d === day && p === period ? brush : value)))
  const save = async () => {
    setBusy(true)
    try {
      const result = await api.put('/doctor/availability', { semesterId: data.semesterId, grid: grid.map((row) => row.join('')), maxConsecutive: Number(maxConsecutive), rest, notes })
      setGrid(result.grid.map((row) => row.split('')))
      toast(t('Priorities saved', 'تم حفظ الأولويات'), t('The scheduler will use your availability.', 'سيستخدم المجدول أوقات إتاحَتك.'))
    } catch (err) { toast(t('Could not save priorities', 'تعذر حفظ الأولويات'), err.message) }
    finally { setBusy(false) }
  }
  return <>
    <PageHeader title={t('My availability and priorities', 'إتاحتي وأولوياتي')} subtitle={t('Set the times you prefer, can attend, want to avoid, or cannot attend.', 'حدد الأوقات المفضلة والمتاحة والتي تريد تجنبها أو لا تستطيع الحضور فيها.')}>
      <Button icon="save" disabled={busy || !data.semesterId} onClick={save}>{busy ? t('Saving...', 'جاري الحفظ...') : t('Save priorities', 'حفظ الأولويات')}</Button>
    </PageHeader>
    <Card className="space-y-4">
      <div className="flex flex-wrap gap-2">{Object.entries(MARKS).map(([key, [en, ar, style]]) => <button key={key} type="button" onClick={() => setBrush(key)} className={`rounded-lg px-3 py-2 text-xs font-semibold ${style} ${brush === key ? 'ring-2 ring-primary ring-offset-2' : ''}`}>{t(en, ar)}</button>)}</div>
      <p className="m-0 text-xs text-muted">{t('Choose a status above, then click cells in the grid.', 'اختر الحالة بالأعلى ثم اضغط الخانات في الجدول.')}</p>
      <div className="space-y-3 md:hidden">{DAYS.map(([en, ar], d) => scheduleSettings.days.includes(d) && <div key={en} className="rounded-xl bg-low p-3">
        <h3 className="mb-2 font-bold">{t(en, ar)}</h3>
        <div className="grid grid-cols-2 gap-2">{PERIODS.map((p, i) => <button key={p} type="button" onClick={() => paint(d, i)} className={`min-h-12 rounded-lg p-2 text-xs font-semibold ${MARKS[grid[d][i]][2]}`}><span dir="ltr">{p}</span><br />{t(...MARKS[grid[d][i]].slice(0, 2))}</button>)}</div>
      </div>)}</div>
      <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[680px] text-center text-xs"><thead><tr><th className="p-2 text-start">{t('Day', 'اليوم')}</th>{PERIODS.map((p) => <th key={p} className="p-2">{p}</th>)}</tr></thead><tbody>
        {DAYS.map(([en, ar], d) => scheduleSettings.days.includes(d) && <tr key={en}><th className="p-2 text-start">{t(en, ar)}</th>{grid[d].slice(0, PERIODS.length).map((value, p) => <td key={p} className="p-1"><button type="button" aria-label={`${t(en, ar)} ${PERIODS[p]}: ${t(MARKS[value][0], MARKS[value][1])}`} onClick={() => paint(d, p)} className={`h-9 w-full rounded-lg font-semibold ${MARKS[value][2]}`}>{value}</button></td>)}</tr>)}
      </tbody></table></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs font-semibold">{t('Maximum consecutive periods', 'أقصى فترات متتالية')}<select className={inputClass} value={maxConsecutive} onChange={(e) => setMaxConsecutive(Number(e.target.value))}>{[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label className="flex flex-col gap-1 text-xs font-semibold">{t('Preferred break', 'الراحة المفضلة')}<select className={inputClass} value={rest} onChange={(e) => setRest(e.target.value)}><option value="none">{t('No gap', 'بدون راحة')}</option><option value="30_minutes">{t('30 minutes', 'نصف ساعة')}</option><option value="one_period">{t('One period', 'فترة واحدة')}</option></select></label>
      </div>
      <label className="flex flex-col gap-1 text-xs font-semibold">{t('Notes for the administrator', 'ملاحظات للأدمن')}<textarea className={`${inputClass} h-24 py-2`} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
    </Card>
  </>
}

function Requests({ data, t, toast }) {
  const { scheduleSettings } = useApp()
  const TIMETABLE_PERIODS = scheduleSettings.periods.map((p) => `${p.start}–${p.end}`)
  const [rows, setRows] = useState([])
  const [sessionId, setSessionId] = useState('')
  const [day, setDay] = useState(String(scheduleSettings.days[0]))
  const [slot, setSlot] = useState('0')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const reload = useCallback(() => api.get('/doctor/change-requests').then(setRows).catch((err) => toast('Could not load requests / تعذر تحميل الطلبات', err.message)), [toast])
  useEffect(() => { reload() }, [reload])
  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    try {
      await api.post('/doctor/change-requests', { sessionId, day: Number(day), slot: Number(slot), reason })
      setReason('')
      await reload()
      toast(t('Request sent', 'تم إرسال الطلب'), t('The administrator will review it.', 'سيراجعه الأدمن.'))
    } catch (err) { toast(t('Could not send request', 'تعذر إرسال الطلب'), err.message) }
    finally { setBusy(false) }
  }
  const statusLabel = (status) => status === 'approved' ? t('Approved', 'مقبول') : status === 'rejected' ? t('Rejected', 'مرفوض') : t('Pending', 'قيد المراجعة')
  return <>
    <PageHeader title={t('Schedule change requests', 'طلبات تغيير الجدول')} subtitle={t('Requests are reviewed by the administrator before the timetable changes.', 'يراجع الأدمن الطلب قبل تغيير الجدول.')} />
    {data.schedule.length ? <Card><h2 className="mt-0 text-lg font-bold">{t('Request a new time', 'اطلب وقتاً جديداً')}</h2><form className="grid gap-3 sm:grid-cols-2" onSubmit={submit}>
      <label className="flex flex-col gap-1 text-xs font-semibold">{t('Session', 'الجلسة')}<select required className={inputClass} value={sessionId} onChange={(e) => setSessionId(e.target.value)}><option value="">{t('Choose a session', 'اختر جلسة')}</option>{data.schedule.map((s) => <option key={s.id} value={s.id}>{s.code} • {t(s.title, s.titleAr)} • {t(...DAYS[s.day])} {TIMETABLE_PERIODS[s.slot]}</option>)}</select></label>
      <label className="flex flex-col gap-1 text-xs font-semibold">{t('Requested day', 'اليوم المطلوب')}<select className={inputClass} value={day} onChange={(e) => setDay(e.target.value)}>{DAYS.map(([en, ar], i) => scheduleSettings.days.includes(i) && <option key={en} value={i}>{t(en, ar)}</option>)}</select></label>
      <label className="flex flex-col gap-1 text-xs font-semibold">{t('Requested time', 'الوقت المطلوب')}<select className={inputClass} value={slot} onChange={(e) => setSlot(e.target.value)}>{TIMETABLE_PERIODS.map((p, i) => <option key={p} value={i}>{p}</option>)}</select></label>
      <label className="flex flex-col gap-1 text-xs font-semibold sm:col-span-2">{t('Reason', 'السبب')}<textarea required maxLength={1000} className={`${inputClass} h-24 py-2`} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <div className="sm:col-span-2"><Button type="submit" disabled={busy || !sessionId}>{busy ? t('Sending...', 'جاري الإرسال...') : t('Send request', 'إرسال الطلب')}</Button></div>
    </form></Card> : <Card className="text-muted">{t('You have no placed sessions to request changes for.', 'لا توجد جلسات موزعة لك لطلب تغييرها.')}</Card>}
    <Card className="space-y-3"><h2 className="m-0 text-lg font-bold">{t('My requests', 'طلباتي')}</h2>{rows.length ? <Table head={[t('Session', 'الجلسة'), t('Requested', 'الموعد المطلوب'), t('Reason', 'السبب'), t('Status', 'الحالة'), t('Admin note', 'رد الأدمن')]}>{rows.map((r) => <tr key={r.id}><td>{r.session_id}</td><td>{t(...DAYS[r.requested_day])} • {TIMETABLE_PERIODS[r.requested_slot]}</td><td>{r.reason}</td><td><Badge tone={r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'danger' : 'warning'}>{statusLabel(r.status)}</Badge></td><td>{r.admin_note || '—'}</td></tr>)}</Table> : <p className="m-0 text-sm text-muted">{t('No requests yet.', 'لا توجد طلبات بعد.')}</p>}</Card>
  </>
}

export default function DoctorPortal({ page }) {
  const { t, toast, portalData, user } = useApp()
  if (page === 'timetable') return <Schedule schedule={portalData?.schedule ?? []} t={t} />
  if (page === 'availability') return <Availability data={portalData ?? {}} t={t} toast={toast} />
  if (page === 'requests') return <Requests data={portalData ?? { schedule: [] }} t={t} toast={toast} />
  return <>
    <PageHeader title={t(`Welcome, ${portalData?.doctor?.name ?? user.name}`, `أهلاً، ${portalData?.doctor?.nameAr ?? user.name}`)} subtitle={`${portalData?.doctor?.title ?? ''} • ${portalData?.doctor?.department ?? ''}`} />
    <div className="grid gap-4 md:grid-cols-3">
      {[
        ['calendar_month', t('My timetable', 'جدولي الدراسي'), t(`${portalData?.schedule?.length ?? 0} assigned sessions`, `${portalData?.schedule?.length ?? 0} جلسة مسندة`), 'timetable'],
        ['event_available', t('My availability', 'إتاحتي'), t('Set your preferred times', 'حدد أوقاتك المفضلة'), 'availability'],
        ['swap_horiz', t('Change requests', 'طلبات التغيير'), t('Ask for a schedule change', 'اطلب تغيير موعد'), 'requests'],
      ].map(([icon, title, detail, href]) => <a key={href} href={`#/${href}`}><Card className="h-full"><span className="material-symbols-outlined text-secondary">{icon}</span><h2 className="mb-1 text-lg font-bold">{title}</h2><p className="m-0 text-sm text-muted">{detail}</p></Card></a>)}
    </div>
  </>
}
