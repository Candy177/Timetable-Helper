import { useEffect, useState } from 'react'
import { api } from '../api'
import { DEFAULT_WEIGHTS, SOFT_RULES } from '../data'
import { Badge, Button, Card, Icon, PageHeader } from '../components/ui'
import { useApp } from '../context'

const HARD = [
  ['H-01', 'Doctor non-overlap', 'عدم تكرار الدكتور في نفس التوقيت'],
  ['H-02', 'Room double-booking prevention', 'منع حجز القاعة لأكثر من محاضرة'],
  ['H-03', 'Student cohort exclusivity', 'عدم تعارض مقررات الفرقة'],
  ['H-04', 'Room capacity & type', 'مطابقة سعة ونوع القاعة'],
  ['H-05', 'Holidays & blackout dates', 'حظر الجدولة في العطلات'],
]

export default function Constraints() {
  const { t, toast, semester } = useApp()
  const [weights, setWeights] = useState(DEFAULT_WEIGHTS)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    api.get(`/constraints${semester ? `?semesterId=${semester.id}` : ''}`)
      .then((saved) => { if (!cancelled) setWeights({ ...DEFAULT_WEIGHTS, ...saved }) })
      .catch((err) => { if (!cancelled) toast(t('Could not load constraints', 'تعذر تحميل القيود'), err.message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [semester?.id, toast])

  const save = async () => {
    setBusy(true)
    try {
      const saved = await api.put('/constraints', { semesterId: semester?.id, weights })
      setWeights(saved)
      toast(t('Constraints saved', 'تم حفظ القيود'), semester?.name ?? '')
    } catch (err) {
      toast(t('Could not save constraints', 'تعذر حفظ القيود'), err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title={t('Scheduling Constraints & Weights', 'قيود الجدولة وأوزان التحسين')} subtitle={semester?.name ?? t('No semester selected', 'لم يتم اختيار فصل')}>
        <Button variant="soft" icon="restart_alt" disabled={loading || busy} onClick={() => setWeights(DEFAULT_WEIGHTS)}>{t('Restore defaults', 'استعادة الافتراضي')}</Button>
        <Button icon="save" disabled={loading || busy} onClick={save}>{busy ? t('Saving...', 'جاري الحفظ...') : t('Save', 'حفظ')}</Button>
      </PageHeader>

      {loading && <Card className="py-5! text-center text-muted">{t('Loading saved constraints...', 'جاري تحميل القيود المحفوظة...')}</Card>}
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
          {SOFT_RULES.map(([key, en, ar]) => (
            <label key={key} className="block">
              <div className="flex justify-between gap-2 font-semibold"><span>{t(en, ar)}</span><span className="text-secondary">{weights[key] ?? 0}%</span></div>
              <input type="range" min="0" max="100" value={weights[key] ?? 0} className="w-full accent-secondary" disabled={loading || busy} onChange={(e) => setWeights((old) => ({ ...old, [key]: Number(e.target.value) }))} />
              <div className="font-mono text-[11px] text-muted">{key}</div>
            </label>
          ))}
        </Card>
      </div>
    </>
  )
}
