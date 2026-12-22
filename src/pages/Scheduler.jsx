import { useState } from 'react'
import { api } from '../api'
import { useApp } from '../context'
import { buildSessions } from '../data'
import { groupDayStats, solve } from '../solver'
import { Badge, Button, Card, PageHeader, Progress } from '../components/ui'

const STRATEGIES = [
  ['balanced', 'Balanced', 'متوازن', 'Use the saved weights across all preferences', 'استخدم الأوزان المحفوظة لكل التفضيلات'],
  ['compact', 'Compact', 'مضغوط', 'Reduce student gaps and pack earlier slots', 'قلل فراغات الطلاب وركز الجدول في الفترات المبكرة'],
  ['days', 'Fewer group days', 'أيام أقل للمجموعات', 'Rebuild a draft to concentrate each group’s sessions on fewer days', 'أنشئ مسودة لتجميع جلسات كل مجموعة في أيام أقل'],
  ['faculty', 'Faculty priority', 'أولوية الدكاترة', 'Prioritize preferred availability and avoid marked slots', 'قدم الأوقات المفضلة وتجنب الفترات المحددة'],
]
const DAYS = [['Saturday', 'السبت'], ['Sunday', 'الأحد'], ['Monday', 'الإثنين'], ['Tuesday', 'الثلاثاء'], ['Wednesday', 'الأربعاء'], ['Thursday', 'الخميس']]

export default function Scheduler() {
  const { t, toast, semester, doctors, cohorts, courses, rooms, placements, setPlacements, scheduleSettings } = useApp()
  const [strategy, setStrategy] = useState('balanced')
  const [result, setResult] = useState(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState(false)
  const [beforeDays, setBeforeDays] = useState(null)
  const sessions = buildSessions(courses, cohorts)

  const run = async () => {
    if (!semester) {
      toast(t('No semester available', 'لا يوجد فصل دراسي'), t('Create a semester before scheduling.', 'أنشئ فصلاً دراسياً قبل الجدولة.'))
      return
    }
    setRunning(true)
    setError('')
    setResult(null)
    setPreview(false)
    try {
      const [availability, weights] = await Promise.all([
        api.get(`/availability?semesterId=${semester.id}`),
        api.get(`/constraints?semesterId=${semester.id}`),
      ])
      const draft = strategy === 'days'
      const solved = solve({ sessions, placements, rooms, doctors, availability, weights, strategy, fresh: draft, schedule: scheduleSettings })
      setBeforeDays(groupDayStats(sessions, placements))
      setPreview(draft)
      if (!draft) setPlacements(solved.placements)
      setResult(solved)
      toast(draft ? t('Draft ready', 'المسودة جاهزة') : t('Schedule generated', 'تم إنشاء الجدول'), t(`${Object.keys(solved.placements).length} sessions placed`, `تم توزيع ${Object.keys(solved.placements).length} جلسة`))
    } catch (err) {
      setError(err.message)
      toast(t('Could not run scheduler', 'تعذر تشغيل المجدول'), err.message)
    } finally {
      setRunning(false)
    }
  }

  const sessionCount = sessions.length
  const afterDays = result ? groupDayStats(sessions, result.placements) : null
  const applyDraft = () => {
    if (!result) return
    setPlacements(result.placements)
    setPreview(false)
    toast(t('Draft applied', 'تم تطبيق المسودة'), t('The timetable is being saved.', 'جاري حفظ الجدول.'))
  }
  const placedCount = result ? Object.keys(result.placements).length : Object.keys(placements).length
  const step = result ? 9 : running ? 7 : 6

  return (
    <>
      <PageHeader title={t('Automatic Scheduling Wizard', 'معالج الجدولة التلقائية')} subtitle={`${t('Faculty of Computer Science & AI', 'كلية الحاسبات والذكاء الاصطناعي')} • ${semester?.name ?? t('No semester', 'لا يوجد فصل')}`}>
        <Button variant="ai" icon="auto_awesome" disabled={running || sessionCount === 0} onClick={run}>{running ? t('Scheduling...', 'جاري الجدولة...') : t('Run Solver', 'ابدأ الجدولة')}</Button>
        <Button variant="soft" icon="calendar_month" disabled={!result || preview} onClick={() => (window.location.hash = '#/timetable')}>{t('Review Timetable', 'مراجعة الجدول')}</Button>
      </PageHeader>

      <div className="flex gap-2 overflow-x-auto">
        {['Setup', 'Courses', 'Doctors', 'Groups', 'Rooms', 'Constraints', 'Optimization', 'Review', 'Solve'].map((en, i) => (
          <div key={en} className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold ${i < step ? 'bg-success-soft text-success' : i === step ? 'bg-secondary text-white' : 'bg-mid text-muted'}`}>
            {i < step ? '✓' : i + 1} {t(en, ['الإعداد', 'المقررات', 'الدكاترة', 'الفرق', 'القاعات', 'القيود', 'التحسين', 'المراجعة', 'التوليد'][i])}
          </div>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="m-0 text-lg font-bold text-primary">{t('Optimization Strategy', 'استراتيجية التحسين')}</h2>
          {STRATEGIES.map(([id, en, ar, descEn, descAr]) => (
            <label key={id} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${strategy === id ? 'border-ai bg-ai-soft' : 'border-line'}`}>
              <input type="radio" name="strategy" className="accent-ai" checked={strategy === id} disabled={running} onChange={() => setStrategy(id)} />
              <div><div className="font-semibold">{t(en, ar)}</div><div className="text-xs text-muted">{t(descEn, descAr)}</div></div>
            </label>
          ))}
          <p className="m-0 text-xs text-muted">{t('Most strategies keep existing placements and save automatically. Fewer group days creates a draft for approval.', 'تحتفظ معظم الاستراتيجيات بالتوزيعات الحالية وتحفظ تلقائياً. استراتيجية أيام أقل تنشئ مسودة للمراجعة قبل التطبيق.')}</p>
        </Card>

        <Card className="space-y-4">
          <div className="flex justify-between gap-2"><h2 className="m-0 text-lg font-bold text-primary">{t('Solver Results', 'نتائج المجدول')}</h2><Badge tone={running ? 'ai' : result ? 'success' : 'neutral'}>{running ? t('Loading data', 'تحميل البيانات') : result ? t('Complete', 'مكتمل') : t('Ready', 'جاهز')}</Badge></div>
          <Progress value={result ? 100 : running ? 30 : 0} color="bg-ai" />
          <div className="grid grid-cols-2 gap-2">
            {[[t('Total sessions', 'إجمالي الجلسات'), sessionCount], [t('Placed', 'تم توزيعها'), result ? placedCount : '—'], [t('Unplaced', 'لم توزع'), result ? result.unplaced.length : '—'], [t('Soft penalty', 'جزاء التفضيلات'), result ? result.penalty : '—']].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-low p-3"><div className="text-xs text-muted">{label}</div><div className="text-2xl font-bold">{value}</div></div>
            ))}
          </div>
          {result && beforeDays && afterDays && <div className="rounded-xl bg-low p-3 text-sm">
            <div className="font-semibold">{t('Average days per group', 'متوسط أيام الحضور لكل مجموعة')}</div>
            <div className="text-muted">{t('Before', 'قبل')} {beforeDays.average.toFixed(1)} · {t('After', 'بعد')} {afterDays.average.toFixed(1)}</div>
            <div className="mt-2 font-semibold">{t('Average days per cohort', 'متوسط أيام الفرقة')}</div>
            <div className="text-muted">{t('Before', 'قبل')} {beforeDays.cohortAverage.toFixed(1)} · {t('After', 'بعد')} {afterDays.cohortAverage.toFixed(1)}</div>
            <p className="mb-0 text-xs text-muted">{t('Based on placed sessions. Unplaced sessions can lower the average.', 'الحساب للجلسات الموزعة فقط. الجلسات غير الموزعة قد تخفض المتوسط.')}</p>
            {preview && <details className="mt-3">
              <summary className="cursor-pointer font-semibold text-secondary">{t('Compare days by group', 'قارن الأيام لكل مجموعة')}</summary>
              <div className="mt-2 space-y-2">{Object.entries(afterDays.byGroup).map(([group, days]) => {
                const [cohortId, number] = group.split(':')
                const cohort = cohorts.find((item) => item.id === Number(cohortId))
                const old = beforeDays.byGroup[group] ?? []
                const dayNames = (values) => values.map((day) => t(...DAYS[day])).join('، ') || '—'
                return <div key={group} className="rounded-lg bg-card p-2">
                  <div className="font-semibold">{cohort ? `${t('Level', 'الفرقة')} ${cohort.level} · ${cohort.dept}` : cohortId} · {t('Group', 'مجموعة')} {number}</div>
                  <div className="text-xs text-muted">{t('Before', 'قبل')} ({old.length}) {dayNames(old)}</div>
                  <div className="text-xs text-muted">{t('After', 'بعد')} ({days.length}) {dayNames(days)}</div>
                </div>
              })}</div>
            </details>}
          </div>}
          {preview && <Button icon="save" onClick={applyDraft}>{t('Apply and save draft', 'تطبيق المسودة وحفظها')}</Button>}
          {error && <div role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</div>}
          <div dir="ltr" className="min-h-28 rounded-xl bg-primary p-3 font-mono text-xs text-white">
            {(result?.log ?? [t('Choose a strategy and run the scheduler to calculate placements from saved data.', 'اختر استراتيجية وشغل المجدول لحساب التوزيعات من البيانات المحفوظة.')]).map((line) => <div key={line}>{line}</div>)}
          </div>
          {result?.unplaced.length > 0 && <div className="rounded-xl bg-warning-soft p-3 text-warning">{t(`${result.unplaced.length} session(s) could not be placed. Review the timetable and resolve them manually.`, `تعذر توزيع ${result.unplaced.length} جلسة. راجع الجدول ووزعها يدوياً.`)}</div>}
        </Card>
      </div>
    </>
  )
}
