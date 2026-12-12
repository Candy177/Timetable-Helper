import { useEffect, useState } from 'react'
import { Badge, Button, Card, Icon, PageHeader, Progress } from '../components/ui'
import { useApp } from '../context'

const STEPS = [
  ['Setup', 'الإعداد'], ['Courses', 'المقررات'], ['Doctors', 'الدكاترة'], ['Groups', 'الفرق'], ['Rooms', 'القاعات'],
  ['Constraints', 'القيود'], ['Optimization', 'التحسين'], ['Review', 'المراجعة'], ['Solve', 'التوليد'],
]
const STRATEGIES = [
  ['balanced', 'Balanced', 'متوازن', 'Minimize conflicts and doctor gaps', 'تقليل التعارضات وفراغات الدكاترة'],
  ['compact', 'Compact', 'مضغوط', 'Minimize student idle hours', 'تقليل ساعات انتظار الطلاب'],
  ['faculty', 'Faculty priority', 'أولوية الدكاترة', 'Strict preferred times', 'التزام بأوقات الدكاترة المفضلة'],
]
const LOG = [
  'Model created with 5,040 boolean vars.',
  'Linear relaxation bound: 14.2 penalty.',
  'Feasible solution found (cost=21.0).',
  'Optimal solution verified (cost=18.4).',
]

export default function Scheduler() {
  const { t } = useApp()
  const [strategy, setStrategy] = useState('balanced')
  const [progress, setProgress] = useState(0)
  const [running, setRunning] = useState(false)
  const done = progress >= 100

  // Simulated run. Replace with POST /api/v1/schedules/optimize when the backend exists.
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setProgress((p) => Math.min(p + 4, 100)), 150)
    return () => clearInterval(timer)
  }, [running])

  const run = () => {
    setProgress(0)
    setRunning(true)
  }
  const step = done ? STEPS.length : 6

  return (
    <>
      <PageHeader title={t('Automatic Scheduling Wizard', 'معالج الجدولة التلقائية')} subtitle={t('Faculty of Science • Fall 2025 • simulation', 'كلية العلوم • خريف 2025 • محاكاة')}>
        <Button variant="ai" icon="auto_awesome" disabled={running && !done} onClick={run}>{t('Run Solver', 'ابدأ الجدولة')}</Button>
        <Button variant="soft" icon="calendar_month" disabled={!done} onClick={() => (window.location.hash = '#/timetable')}>{t('Preview Timetable', 'معاينة الجدول')}</Button>
      </PageHeader>

      <div className="flex gap-2 overflow-x-auto">
        {STEPS.map(([en, ar], i) => (
          <div key={en} className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold ${i < step ? 'bg-success-soft text-success' : i === step ? 'bg-secondary text-white' : 'bg-mid text-muted'}`}>
            {i < step ? <Icon name="check" className="text-[14px]!" /> : i + 1} {t(en, ar)}
          </div>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="m-0 text-lg font-bold text-primary">{t('Optimization Strategy', 'استراتيجية التحسين')}</h2>
          {STRATEGIES.map(([id, en, ar, descEn, descAr]) => (
            <label key={id} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${strategy === id ? 'border-ai bg-ai-soft' : 'border-line'}`}>
              <input type="radio" name="strategy" className="accent-ai" checked={strategy === id} onChange={() => setStrategy(id)} />
              <div><div className="font-semibold">{t(en, ar)}</div><div className="text-xs text-muted">{t(descEn, descAr)}</div></div>
            </label>
          ))}
        </Card>

        <Card className="space-y-4">
          <div className="flex justify-between gap-2">
            <h2 className="m-0 text-lg font-bold text-primary">{t('Solver State', 'حالة المحرك')}</h2>
            <div><Badge tone={done ? 'success' : running ? 'ai' : 'neutral'}>{done ? 'OPTIMAL' : running ? t('Searching', 'يبحث') : t('Idle', 'في الانتظار')}</Badge></div>
          </div>
          <Progress value={progress} color="bg-ai" />
          <div className="grid grid-cols-2 gap-2">
            {[
              [t('Total sessions', 'إجمالي المحاضرات'), '1,260'],
              [t('Placed', 'تم توزيعها'), Math.floor((1257 * progress) / 100).toLocaleString('en-US')],
              [t('Hard violations', 'مخالفات صارمة'), '0'],
              [t('Soft penalty', 'الجزاء المرن'), done ? '18.4' : '—'],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-low p-3"><div className="text-xs text-muted">{label}</div><div className="text-2xl font-bold">{value}</div></div>
            ))}
          </div>
          <div dir="ltr" className="min-h-28 rounded-xl bg-primary p-3 font-mono text-xs text-white">
            {LOG.slice(0, Math.floor(progress / 25)).map((line) => <div key={line}>{line}</div>)}
            {!progress && <div className="opacity-60">Waiting to start...</div>}
          </div>
          {done && (
            <div className="rounded-xl bg-warning-soft p-3 text-warning">
              {t('2 unplaced sessions: PHY-302 and BIO-410 exceed hall capacity on Wednesday.', 'محاضرتان لم تُوزعا: PHY-302 و BIO-410 أكبر من سعة القاعات يوم الأربعاء.')}
            </div>
          )}
        </Card>
      </div>
    </>
  )
}
