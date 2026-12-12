import { useState } from 'react'
import { Button, Card, PageHeader, inputClass } from '../components/ui'
import { useApp } from '../context'

const DAYS = [
  ['Saturday', 'السبت'], ['Sunday', 'الأحد'], ['Monday', 'الإثنين'],
  ['Tuesday', 'الثلاثاء'], ['Wednesday', 'الأربعاء'], ['Thursday', 'الخميس'],
]
const PERIODS = ['08:30', '10:00', '11:30', '13:00', '14:30', '16:00']
const STATUS = {
  P: { en: 'Preferred', ar: 'مفضل', style: 'bg-secondary text-white' },
  A: { en: 'Available', ar: 'متاح', style: 'bg-success-soft text-success' },
  V: { en: 'Avoid', ar: 'تجنب', style: 'bg-warning-soft text-warning' },
  U: { en: 'Unavailable', ar: 'غير متاح', style: 'bg-danger-soft text-danger' },
}
// one string per day, one letter per period
const INITIAL = ['AAAVVU', 'PPPAAV', 'AAAAVU', 'PPAAUU', 'AAVUUU', 'UUUUUU']

export default function Availability() {
  const { t, toast } = useApp()
  const [grid, setGrid] = useState(() => INITIAL.map((row) => row.split('')))
  const [brush, setBrush] = useState('P')

  const paint = (d, p) => setGrid((g) => g.map((row, i) => (i === d ? row.map((v, j) => (j === p ? brush : v)) : row)))
  const count = (key) => grid.flat().filter((v) => v === key).length

  return (
    <>
      <PageHeader title={t('Doctor Availability', 'إتاحة أعضاء هيئة التدريس')} subtitle={t('Dr. Ahmed Hassan • Computer Science • 12 of 16 hrs', 'د. أحمد حسن • علوم الحاسب • 12 من 16 ساعة')}>
        <Button variant="soft" icon="done_all" onClick={() => setGrid(DAYS.map(() => PERIODS.map(() => 'A')))}>{t('Mark all available', 'تحديد الكل متاح')}</Button>
        <Button icon="send" onClick={() => toast(t('Preferences saved', 'تم حفظ التفضيلات'), t('Demo only: kept until reload.', 'تجريبي: محفوظة حتى إعادة التحميل.'))}>{t('Submit', 'إرسال التفضيلات')}</Button>
      </PageHeader>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold">{t('Paint with:', 'أداة التحديد:')}</span>
          {Object.entries(STATUS).map(([key, s]) => (
            <button key={key} type="button" aria-pressed={brush === key} onClick={() => setBrush(key)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${s.style} ${brush === key ? 'ring-2 ring-primary ring-offset-1' : ''}`}>
              {t(s.en, s.ar)} ({count(key)})
            </button>
          ))}
        </div>
        <div className="overflow-x-auto">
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
                    const s = STATUS[grid[d][j]]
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
          <select className={inputClass} defaultValue="2"><option>1</option><option>2</option><option>3</option></select>
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          {t('Rest between lectures', 'فترة الراحة')}
          <select className={inputClass}>
            <option>{t('No gap', 'بدون راحة')}</option>
            <option>{t('30 minutes', 'نصف ساعة')}</option>
            <option>{t('One period', 'محاضرة كاملة')}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 font-semibold md:col-span-2">
          {t('Notes & exceptions', 'ملاحظات وقيود خاصة')}
          <textarea className="w-full rounded-xl border border-line p-3 text-base font-normal md:text-[13px]" rows="3" defaultValue="Please avoid lectures past 3:00 PM on Tuesdays (Master thesis committee)." />
        </label>
      </Card>
    </>
  )
}
