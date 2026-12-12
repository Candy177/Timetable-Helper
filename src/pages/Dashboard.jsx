import { useState } from 'react'
import { Badge, Button, Card, Icon, PageHeader, Progress, Stat } from '../components/ui'
import { useApp } from '../context'

const STATS = [
  ['Faculty & Doctors', 'أعضاء هيئة التدريس', '142', '98% availability filed', '98% سجلوا الإتاحة'],
  ['Courses', 'المقررات', '386', 'Across 6 departments', 'في 6 أقسام'],
  ['Student Cohorts', 'الفرق', '64', '4,850 enrolled', '4,850 طالب'],
  ['Rooms & Labs', 'القاعات والمعامل', '58', '36 halls / 22 labs', '36 قاعة / 22 معمل'],
  ['Sessions', 'المحاضرات المجدولة', '1,248', '99% of 1,260', '99% من 1,260'],
]

const LIVE = [
  { time: '10:00', end: '11:30', title: 'CS301 Database Systems', doctor: ['Dr. Ahmed Hassan', 'د. أحمد حسن'], room: ['Lecture Hall A', 'مدرج أ'], tone: 'success', state: ['In progress', 'جارية الآن'] },
  { time: '10:30', end: '12:30', title: 'AI402 Neural Networks Lab', doctor: ['Dr. Sara Mohamed', 'د. سارة محمد'], room: ['Computer Lab 2', 'معمل 2'], tone: 'info', state: ['Lab session', 'عملي'] },
  { time: '12:00', end: '13:30', title: 'SE201 Object-Oriented Design', doctor: ['Dr. Mahmoud Khaled', 'د. محمود خالد'], room: ['Auditorium B', 'قاعة ب'], tone: 'warning', state: ['Starts in 20m', 'تبدأ بعد 20 د'] },
]

const LOAD = [
  ['Sun', 'أحد', 65],
  ['Mon', 'اثنين', 75],
  ['Tue', 'ثلاثاء', 95],
  ['Wed', 'أربعاء', 70],
  ['Thu', 'خميس', 45],
]

const USAGE = [
  ['Lecture Hall A', 'مدرج أ', 92, 'bg-danger'],
  ['Computer Lab 1', 'معمل 1', 88, 'bg-secondary'],
  ['Lecture Hall 204', 'قاعة 204', 74, 'bg-secondary-light'],
  ['Classroom 101', 'قاعة 101', 62, 'bg-navy'],
]

export default function Dashboard() {
  const { t, toast } = useApp()
  const [resolved, setResolved] = useState(false)
  const [approved, setApproved] = useState(false)

  return (
    <>
      <PageHeader title={t('Academic Overview & Schedule Health', 'نظرة عامة وصحة الجداول')} subtitle={t('Semester Fall 2025 • Faculty of Computer Science & AI', 'الفصل الدراسي الأول • كلية الحاسبات والذكاء الاصطناعي')}>
        <Button icon="smart_toy" onClick={() => (window.location.hash = '#/scheduler')}>{t('Run Auto Scheduler', 'تشغيل المجدول الذكي')}</Button>
        <Button variant="soft" icon="ios_share" onClick={() => window.print()}>{t('Export', 'تصدير')}</Button>
        <Button variant="danger" icon="warning" onClick={() => (window.location.hash = '#/timetable')}>{t('Resolve conflicts', 'حل التعارضات')}</Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
        {STATS.map(([en, ar, value, noteEn, noteAr]) => (
          <Stat key={en} label={t(en, ar)} value={value} note={t(noteEn, noteAr)} />
        ))}
        <Stat danger label={t('Conflicts', 'التعارضات')} value={resolved ? 2 : 3} note={t('Needs review', 'تحتاج مراجعة')} />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card className="space-y-4">
            <h2 className="m-0 text-lg font-bold text-primary">{t('Constraint Compliance', 'الامتثال للقيود')}</h2>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl bg-low p-4">
                <div className="mb-3 flex justify-between gap-2 font-semibold">
                  {t('Hard constraints', 'القيود الصارمة')} <Badge tone="success">100%</Badge>
                </div>
                {[
                  t('Instructor double booking', 'تداخل الدكاترة'),
                  t('Room capacity', 'سعة القاعات'),
                  t('Cohort overlaps', 'تصادم الدفعات'),
                ].map((rule) => (
                  <div key={rule} className="flex items-center gap-2 py-1">
                    <Icon name="check_circle" className="text-[18px]! text-secondary" />
                    {rule}
                  </div>
                ))}
              </div>
              <div className="space-y-3 rounded-xl bg-low p-4">
                <div className="flex justify-between gap-2 font-semibold">
                  {t('Soft constraints', 'القيود المرنة')} <Badge tone="info">92%</Badge>
                </div>
                {[
                  [t('Preferred time slots', 'تفضيل التوقيت'), 94],
                  [t('Building proximity', 'التنقل بين المباني'), 88],
                  [t('Balanced daily load', 'توازن العبء'), 93],
                ].map(([label, value]) => (
                  <div key={label}>
                    <div className="mb-1 flex justify-between text-xs"><span>{label}</span><b>{value}%</b></div>
                    <Progress value={value} />
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <Card className="space-y-3">
            <h2 className="m-0 text-lg font-bold text-primary">{t("Today's Live Schedule", 'محاضرات اليوم')}</h2>
            {LIVE.map((s) => (
              <div key={s.title} className="flex flex-wrap items-center gap-3 rounded-xl bg-low p-3">
                <div className="min-w-18 rounded-lg bg-mid p-2 text-center font-mono text-xs">
                  <b>{s.time}</b>
                  <div className="text-muted">{s.end}</div>
                </div>
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-semibold text-primary">
                    {s.title} <Badge tone={s.tone}>{t(...s.state)}</Badge>
                  </div>
                  <div className="text-xs text-muted">{t(...s.doctor)} • {t(...s.room)}</div>
                </div>
              </div>
            ))}
          </Card>

          <Card>
            <h2 className="m-0 text-lg font-bold text-primary">{t('Weekly Session Load', 'توزيع العبء الأسبوعي')}</h2>
            <div className="mt-4 flex h-44 items-end gap-3">
              {LOAD.map(([en, ar, h]) => (
                <div key={en} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                  <div className={`w-full max-w-16 rounded-t-lg ${h > 85 ? 'bg-secondary' : 'bg-secondary-soft'}`} style={{ height: `${h}%` }} />
                  <span className="text-[11px] font-semibold">{t(en, ar)}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="space-y-3">
            <h2 className="m-0 text-lg font-bold text-primary">{t('Action Required', 'إجراءات مطلوبة')}</h2>
            <div className={`space-y-2 rounded-xl p-3 ${resolved ? 'bg-success-soft' : 'bg-danger-soft/40'}`}>
              {resolved ? (
                <p className="font-semibold text-success">{t('Resolved: CS304 moved to Lab 3.', 'تم الحل: نقل CS304 إلى معمل 3.')}</p>
              ) : (
                <>
                  <Badge tone="danger">{t('Lab collision • Tue 12:00', 'تعارض معمل • الثلاثاء 12:00')}</Badge>
                  <p>{t('Dr. Mohamed Ali and Dr. Sara Mohamed are both in Computer Lab 1.', 'د. محمد علي و د. سارة محمد على نفس المعمل (معمل 1).')}</p>
                  <Button icon="auto_fix_high" onClick={() => setResolved(true)}>{t('Reassign to Lab 3', 'نقل إلى معمل 3')}</Button>
                </>
              )}
            </div>
            <div className="space-y-2 rounded-xl bg-low p-3">
              {approved ? (
                <p className="font-semibold text-success">{t('Approved: CS204 moved to Thursday 10:00.', 'تمت الموافقة: نقل CS204 إلى الخميس 10:00.')}</p>
              ) : (
                <>
                  <Badge tone="info">{t('Change request', 'طلب نقل')}</Badge>
                  <p>{t('Dr. Tarek Omar: move CS204 from Sunday 08:30 to Thursday 10:00.', 'د. طارق عمر: نقل CS204 من الأحد 08:30 إلى الخميس 10:00.')}</p>
                  <Button variant="navy" icon="check" onClick={() => setApproved(true)}>{t('Approve', 'اعتماد')}</Button>
                </>
              )}
            </div>
          </Card>

          <Card className="space-y-4">
            <h2 className="m-0 text-lg font-bold text-primary">{t('Room Utilization', 'إشغال القاعات')}</h2>
            {USAGE.map(([en, ar, value, color]) => (
              <div key={en}>
                <div className="mb-1 flex justify-between text-[13px] font-semibold"><span>{t(en, ar)}</span><span>{value}%</span></div>
                <Progress value={value} color={color} />
              </div>
            ))}
          </Card>
        </div>
      </div>

      <div className="flex flex-col items-center justify-between gap-4 rounded-xl bg-primary p-5 text-white md:flex-row">
        <div>
          <h3 className="m-0 text-lg font-bold">{t('Ready to publish revision 3.2?', 'جاهز لنشر النسخة 3.2؟')}</h3>
          <p className="opacity-70">{t('Published timetables sync with student and doctor portals.', 'الجداول المنشورة تظهر للطلاب والدكاترة.')}</p>
        </div>
        <Button onClick={() => toast(t('Schedule published', 'تم نشر الجدول'), t('Demo only: nothing was sent.', 'تجريبي: لم يتم إرسال شيء.'))}>
          {t('Publish', 'نشر الجدول')}
        </Button>
      </div>
    </>
  )
}
