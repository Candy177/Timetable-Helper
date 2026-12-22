import { useState } from 'react'
import { api } from '../api'
import { useApp } from '../context'
import { Button, Card, PageHeader, inputClass } from '../components/ui'
import { WEEK_DAYS } from '../scheduleConfig'

export default function ScheduleSettings() {
  const { t, toast, scheduleSettings, setScheduleSettings } = useApp()
  const [draft, setDraft] = useState(scheduleSettings)
  const [busy, setBusy] = useState(false)
  const minutes = (value) => /^\d{2}:\d{2}$/.test(value) ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : NaN
  const periodError = draft.periods.findIndex((p, i) => !Number.isFinite(minutes(p.start)) || !Number.isFinite(minutes(p.end)) || minutes(p.end) <= minutes(p.start) || (i > 0 && minutes(p.start) < minutes(draft.periods[i - 1].end)))
  const update = (index, field, value) => setDraft((old) => ({ ...old, periods: old.periods.map((p, i) => i === index ? { ...p, [field]: value } : p) }))
  const addPeriod = () => setDraft((old) => {
    const start = old.periods.at(-1)?.end || '08:30'
    const minutes = Number(start.slice(0, 2)) * 60 + Number(start.slice(3))
    const endMinutes = Math.min(1439, minutes + 90)
    const end = `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}`
    return { ...old, periods: [...old.periods, { start, end, kind: 'both' }] }
  })
  const save = async () => {
    if (periodError >= 0) {
      toast(t('Invalid period time', 'وقت الفترة غير صحيح'), t(`Check period ${periodError + 1}. Times must increase without overlap.`, `راجع الفترة ${periodError + 1}. يجب أن تكون النهاية بعد البداية وألا تتداخل الفترات.`))
      return
    }
    setBusy(true)
    try {
      const saved = await api.put('/schedule-settings', draft)
      setScheduleSettings(saved); setDraft(saved)
      toast(t('Settings saved', 'تم حفظ الإعدادات'), '')
    } catch (err) { toast(t('Could not save settings', 'تعذر الحفظ'), err.message) }
    finally { setBusy(false) }
  }
  return <>
    <PageHeader title={t('Schedule settings', 'إعدادات الجدول')} subtitle={t('Choose teaching days and period times.', 'حدد أيام الدراسة وأوقات الفترات.')}>
      <Button icon="save" disabled={busy || !draft.days.length} onClick={save}>{t('Save', 'حفظ')}</Button>
    </PageHeader>
    <Card className="space-y-3">
      <h2 className="m-0 text-lg font-bold">{t('Teaching days', 'أيام الدراسة')}</h2>
      <div className="flex flex-wrap gap-2">{WEEK_DAYS.map(([en, ar], day) => <label key={en} className="flex items-center gap-2 rounded-lg bg-low p-3">
        <input type="checkbox" checked={draft.days.includes(day)} onChange={() => setDraft((old) => ({ ...old, days: old.days.includes(day) ? old.days.filter((d) => d !== day) : [...old.days, day] }))} />{t(en, ar)}
      </label>)}</div>
    </Card>
    <Card className="space-y-3">
      <h2 className="m-0 text-lg font-bold">{t('Period times', 'مواعيد الفترات')}</h2>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{t('Daily periods', 'عدد الفترات يوميًا')} · {draft.periods.length}</span>
        <Button type="button" variant="soft" disabled={draft.periods.length >= 12} onClick={addPeriod}>{t('Add period', 'إضافة فترة')}</Button>
        <Button type="button" variant="soft" disabled={draft.periods.length <= 1} onClick={() => setDraft((old) => ({ ...old, periods: old.periods.slice(0, -1) }))}>{t('Remove last period', 'حذف آخر فترة')}</Button>
      </div>
      <p className="text-sm text-muted">{t('Set nonoverlapping times and choose which sessions can use each period.', 'حدد أوقاتًا غير متداخلة ونوع الجلسات المسموح بها في كل فترة.')}</p>
      {draft.periods.map((p, i) => <div key={i} className="grid min-w-0 gap-2 rounded-xl bg-low p-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-xs">{t(`Period ${i+1} start`, `بداية الفترة ${i+1}`)}<input type="time" className={inputClass} value={p.start} onChange={(e) => update(i, 'start', e.target.value)} /></label>
        <label className="flex flex-col gap-1 text-xs">{t('End', 'النهاية')}<input type="time" className={inputClass} value={p.end} onChange={(e) => update(i, 'end', e.target.value)} /></label>
        <label className="flex flex-col gap-1 text-xs">{t('Session type', 'نوع الجلسة')}<select className={inputClass} value={p.kind} onChange={(e) => update(i, 'kind', e.target.value)}><option value="both">{t('Both', 'الاثنان')}</option><option value="lecture">{t('Lecture', 'محاضرة')}</option><option value="section">{t('Section', 'سيكشن')}</option></select></label>
        {periodError === i && <p role="alert" className="m-0 text-sm text-danger sm:col-span-3">{t('Check the start and end times. Use PM for afternoon times and avoid overlap.', 'راجع البداية والنهاية واختر مساءً لأوقات بعد الظهر. يجب ألا تتداخل الفترات.')}</p>}
      </div>)}
      <p className="text-xs text-muted">{t('Clear existing placements before changing these settings. Availability is stored by period number.', 'امسح توزيعات الجدول الحالية قبل تغيير الإعدادات. تُحفظ الإتاحة حسب رقم الفترة.')}</p>
    </Card>
  </>
}
