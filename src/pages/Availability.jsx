import { useEffect, useState } from 'react'
import { api, enc } from '../api'
import { Button, Card, PageHeader, inputClass } from '../components/ui'
import { useApp } from '../context'

const DAYS = [
  ['Saturday', 'السبت'], ['Sunday', 'الأحد'], ['Monday', 'الإثنين'],
  ['Tuesday', 'الثلاثاء'], ['Wednesday', 'الأربعاء'], ['Thursday', 'الخميس'],
]
const STATUS = {
  P: { en: 'Preferred', ar: 'مفضل', style: 'bg-secondary text-white' },
  A: { en: 'Available', ar: 'متاح', style: 'bg-success-soft text-success' },
  V: { en: 'Avoid', ar: 'تجنب', style: 'bg-warning-soft text-warning' },
  U: { en: 'Unavailable', ar: 'غير متاح', style: 'bg-danger-soft text-danger' },
}
// values the database accepts (doctor_preferences.rest)
const RESTS = [
  ['none', 'No gap', 'بدون راحة'],
  ['30_minutes', '30 minutes', 'نصف ساعة'],
  ['one_period', 'One period', 'محاضرة كاملة'],
]

// Edits one doctor. The page remounts it (key) for every doctor, so the state always belongs to one doctor.
function Editor({ doctor, onPick }) {
  const { t, toast, doctors, setDoctors, semester, scheduleSettings } = useApp()
  const PERIODS = scheduleSettings.periods.map((p) => p.start)
  // null until the saved availability arrives from the database
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [brush, setBrush] = useState('P')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    api
      .get(`/availability/${enc(doctor.id)}`)
      .then((data) => {
        if (cancelled) return
        setForm({
          semesterId: data.semesterId,
          saved: data.saved,
          grid: data.grid.map((row) => row.split('')),
          maxConsecutive: data.maxConsecutive,
          rest: data.rest,
          notes: data.notes,
        })
      })
      .catch((err) => {
        if (!cancelled) setError(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [doctor.id])

  const patch = (changes) => setForm((f) => ({ ...f, ...changes }))
  const paint = (d, p) => setForm((f) => ({ ...f, grid: f.grid.map((row, i) => (i === d ? row.map((v, j) => (j === p ? brush : v)) : row)) }))
  const count = (key) => (form ? form.grid.flat().filter((v) => v === key).length : 0)

  const save = async () => {
    setBusy(true)
    try {
      await api.put(`/availability/${enc(doctor.id)}`, {
        semesterId: form.semesterId,
        grid: form.grid.map((row) => row.join('')),
        maxConsecutive: Number(form.maxConsecutive),
        rest: form.rest,
        notes: form.notes,
      })
      setDoctors(doctors.map((d) => (d.id === doctor.id ? { ...d, filed: true } : d)))
      patch({ saved: true })
      toast(t('Preferences saved', 'تم حفظ التفضيلات'), t(doctor.en, doctor.ar))
    } catch (err) {
      toast(t('Could not save', 'تعذر الحفظ'), err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title={t('Doctor Availability', 'إتاحة أعضاء هيئة التدريس')}
        subtitle={`${t(doctor.en, doctor.ar)} • ${doctor.dept} • ${doctor.load} / ${doctor.max} ${t('hrs', 'ساعة')}${semester ? ` • ${semester.name}` : ''}`}
      >
        <select className={inputClass} value={doctor.id} onChange={(e) => onPick(e.target.value)} aria-label={t('Doctor', 'الدكتور')}>
          {doctors.map((d) => <option key={d.id} value={d.id}>{t(d.en, d.ar)} • {d.id}</option>)}
        </select>
        <Button variant="soft" icon="done_all" disabled={!form} onClick={() => patch({ grid: DAYS.map(() => Array(12).fill('A')) })}>{t('Mark all available', 'تحديد الكل متاح')}</Button>
        <Button icon="send" disabled={!form || busy} onClick={save}>{t('Submit', 'إرسال التفضيلات')}</Button>
      </PageHeader>

      {error && <Card className="bg-danger-soft! text-danger">{error}</Card>}
      {!form && !error && <Card className="py-10! text-center text-muted">{t('Loading from the database...', 'جاري التحميل من قاعدة البيانات...')}</Card>}

      {form && (
        <>
          {!form.saved && <p className="rounded-xl bg-warning-soft p-3 text-warning">{t('Nothing saved for this doctor yet. Every box is Available until you submit.', 'لم يتم حفظ إتاحة لهذا الدكتور بعد. كل الخانات متاحة لحين الإرسال.')}</p>}
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold">{t('Paint with:', 'أداة التحديد:')}</span>
              {Object.entries(STATUS).map(([key, s]) => (
                <button key={key} type="button" aria-pressed={brush === key} onClick={() => setBrush(key)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${s.style} ${brush === key ? 'ring-2 ring-primary ring-offset-1' : ''}`}>
                  {t(s.en, s.ar)} ({count(key)})
                </button>
              ))}
            </div>
            <div className="space-y-3 md:hidden">
              {DAYS.map(([en, ar], d) => scheduleSettings.days.includes(d) && <div key={en} className="rounded-xl bg-low p-3">
                <h3 className="mb-2 font-bold">{t(en, ar)}</h3>
                <div className="grid grid-cols-2 gap-2">{PERIODS.map((p, j) => {
                  const s = STATUS[form.grid[d][j]]
                  return <button key={p} type="button" onClick={() => paint(d, j)} className={`min-h-12 rounded-lg px-2 py-2 text-xs font-semibold ${s.style}`}><span dir="ltr">{p}</span><br />{t(s.en, s.ar)}</button>
                })}</div>
              </div>)}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[640px] border-separate border-spacing-1 text-xs">
                <thead>
                  <tr>
                    <th />
                    {PERIODS.map((p, i) => <th key={p}>P{i + 1}<div className="font-mono text-muted">{p}</div></th>)}
                  </tr>
                </thead>
                <tbody>
                  {DAYS.map(([en, ar], d) => (
                    <tr key={en}>
                      <th className="text-start">{t(en, ar)}</th>
                      {PERIODS.map((p, j) => {
                        const s = STATUS[form.grid[d][j]]
                        return (
                          <td key={p}>
                            <button type="button" onClick={() => paint(d, j)} className={`h-12 w-full rounded-lg font-semibold ${s.style}`}>{t(s.en, s.ar)}</button>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="grid gap-4 md:grid-cols-2">
            <label className="flex flex-col gap-1 font-semibold">
              {t('Max consecutive sessions', 'أقصى محاضرات متتالية')}
              <select className={inputClass} value={form.maxConsecutive} onChange={(e) => patch({ maxConsecutive: Number(e.target.value) })}>
                <option value={1}>1</option>
                <option value={2}>2</option>
                <option value={3}>3</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              {t('Rest between lectures', 'فترة الراحة')}
              <select className={inputClass} value={form.rest} onChange={(e) => patch({ rest: e.target.value })}>
                {RESTS.map(([value, en, ar]) => <option key={value} value={value}>{t(en, ar)}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 font-semibold md:col-span-2">
              {t('Notes & exceptions', 'ملاحظات وقيود خاصة')}
              <textarea
                className="w-full rounded-xl border border-line p-3 text-base font-normal md:text-[13px]"
                rows="3"
                maxLength={4000}
                value={form.notes}
                onChange={(e) => patch({ notes: e.target.value })}
              />
            </label>
          </Card>
        </>
      )}
    </>
  )
}

export default function Availability() {
  const { t, doctors } = useApp()
  const [code, setCode] = useState('')
  const doctor = doctors.find((d) => d.id === code) ?? doctors[0]

  if (!doctor) {
    return (
      <>
        <PageHeader title={t('Doctor Availability', 'إتاحة أعضاء هيئة التدريس')} />
        <Card className="py-10! text-center text-muted">
          {t('Add a doctor first.', 'أضف دكتور الأول.')} <a className="font-semibold text-secondary underline" href="#/doctors">{t('Doctors', 'الدكاترة')}</a>
        </Card>
      </>
    )
  }

  return <Editor key={doctor.id} doctor={doctor} onPick={setCode} />
}
