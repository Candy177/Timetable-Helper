import { useState } from 'react'
import { Badge, Button, Card, Icon, PageHeader } from '../components/ui'
import { useApp } from '../context'

const HARD = [
  ['H-01', 'Doctor non-overlap', 'عدم تكرار الدكتور في نفس التوقيت'],
  ['H-02', 'Room double-booking prevention', 'منع حجز القاعة لأكثر من محاضرة'],
  ['H-03', 'Student cohort exclusivity', 'عدم تعارض مقررات الفرقة'],
  ['H-04', 'Room capacity & type', 'مطابقة سعة ونوع القاعة'],
  ['H-05', 'Holidays & blackout dates', 'حظر الجدولة في العطلات'],
]
const SOFT = [
  ['w_prof_pref', 'Faculty preferred time slots', 'تفضيلات أوقات الدكاترة', 85],
  ['w_gap_penalty', 'Minimize student gaps', 'تقليل فراغات الطلاب', 95],
  ['w_dist_penalty', 'Campus proximity & transit', 'تقليل التنقل بين المباني', 70],
  ['w_load_spread', 'Balanced daily faculty load', 'توازن العبء اليومي', 80],
  ['w_morning_pack', 'Early schedule packing', 'تركيز المحاضرات صباحاً', 60],
]
const DEFAULTS = SOFT.map((s) => s[3])

export default function Constraints() {
  const { t, toast } = useApp()
  const [weights, setWeights] = useState(DEFAULTS)

  return (
    <>
      <PageHeader title={t('Scheduling Constraints & Weights', 'قيود الجدولة وأوزان التحسين')} subtitle="CP-SAT Solver v9.8.3">
        <Button variant="soft" icon="restart_alt" onClick={() => setWeights(DEFAULTS)}>{t('Restore defaults', 'استعادة الافتراضي')}</Button>
        <Button icon="save" onClick={() => toast(t('Constraints saved', 'تم حفظ القيود'), t('Demo only: kept until you leave the page.', 'تجريبي: محفوظة حتى مغادرة الصفحة.'))}>{t('Save', 'حفظ')}</Button>
      </PageHeader>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="m-0 text-lg font-bold text-primary">{t('Hard Constraints', 'القيود الصارمة')}</h2>
          {HARD.map(([id, en, ar]) => (
            <div key={id} className="flex items-center gap-3 rounded-xl bg-low p-3">
              <Icon name="lock" className="text-secondary" />
              <div className="flex-1 font-semibold">{t(en, ar)}<div className="font-mono text-xs text-muted">#{id}</div></div>
              <Badge tone="success">{t('Locked', 'مقفل')}</Badge>
            </div>
          ))}
        </Card>

        <Card className="space-y-4">
          <h2 className="m-0 text-lg font-bold text-primary">{t('Soft Constraints', 'القيود المرنة')}</h2>
          {SOFT.map(([id, en, ar], i) => (
            <label key={id} className="block">
              <div className="flex justify-between gap-2 font-semibold"><span>{t(en, ar)}</span><span className="text-secondary">{weights[i]}%</span></div>
              <input type="range" min="0" max="100" value={weights[i]} className="w-full accent-secondary" onChange={(e) => setWeights(weights.map((w, j) => (j === i ? Number(e.target.value) : w)))} />
              <div className="font-mono text-[11px] text-muted">{id}</div>
            </label>
          ))}
        </Card>
      </div>
    </>
  )
}
