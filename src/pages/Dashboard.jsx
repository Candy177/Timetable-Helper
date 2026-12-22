import { Badge, Button, Card, Icon, PageHeader, Progress, Stat } from '../components/ui'
import { useApp } from '../context'
import { buildSessions } from '../data'
import { normName } from '../solver'

const DAYS = [
  ['Sat', 'سبت'], ['Sun', 'أحد'], ['Mon', 'اثنين'], ['Tue', 'ثلاثاء'], ['Wed', 'أربعاء'], ['Thu', 'خميس'],
]
const SLOTS = [['08:30', '10:00'], ['10:00', '11:30'], ['11:30', '13:00'], ['13:00', '14:30'], ['14:30', '16:00']]

const REASONS = {
  room: ['Room was deleted', 'القاعة محذوفة'],
  capacity: ['Room is too small', 'القاعة أصغر من العدد'],
  use: ['Room is not meant for this', 'القاعة غير مخصصة لهذا النوع'],
  clash: ['Time clash', 'تعارض في الوقت'],
}

// Same rules as the timetable page: two sessions collide when they share a day and a slot and
// use the same room, the same instructor, or the same students (a lecture holds the whole cohort).
const sameCohort = (a, b) => a.cohortId === b.cohortId && (a.kind === 'lecture' || b.kind === 'lecture' || a.group === b.group)
const sameStaff = (a, b) => a.staffCode && b.staffCode
  ? a.staffCode === b.staffCode
  : a.staff !== '—' && b.staff !== '—' && normName(a.staff) === normName(b.staff)

function analyse(placed, roomById) {
  const problems = new Map() // session id -> list of problem keys
  const flag = (id, key) => problems.set(id, [...new Set([...(problems.get(id) ?? []), key])])
  const rules = { staff: 0, room: 0, cohort: 0, fit: 0 }

  for (const s of placed) {
    const room = roomById.get(s.room)
    if (!room) flag(s.id, 'room')
    else {
      if (room.capacity < s.students) { flag(s.id, 'capacity'); rules.fit++ }
      if (!(room.use === 'both' || room.use === s.kind)) { flag(s.id, 'use'); rules.fit++ }
    }
  }

  const bySlot = new Map()
  for (const s of placed) {
    const key = `${s.day}-${s.slot}`
    bySlot.set(key, [...(bySlot.get(key) ?? []), s])
  }
  for (const group of bySlot.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i]
        const b = group[j]
        const room = a.room === b.room
        const staff = sameStaff(a, b)
        const cohort = sameCohort(a, b)
        if (!room && !staff && !cohort) continue
        if (room) rules.room++
        if (staff) rules.staff++
        if (cohort) rules.cohort++
        flag(a.id, 'clash')
        flag(b.id, 'clash')
      }
    }
  }
  return { problems, rules }
}

export default function Dashboard() {
  const { t, semester, doctors, cohorts, courses, rooms, placements, scheduleSettings } = useApp()
  const SLOTS = scheduleSettings.periods.map((p) => [p.start, p.end])
  const WEEK_SLOTS = scheduleSettings.days.length * SLOTS.length

  const roomById = new Map(rooms.map((r) => [r.id, r]))
  const sessions = buildSessions(courses, cohorts).map((s) => ({ ...s, ...placements[s.id] }))
  const placed = sessions.filter((s) => s.day !== undefined)
  const { problems, rules } = analyse(placed, roomById)
  const issueSessions = placed.filter((s) => problems.has(s.id))

  const filed = doctors.filter((d) => d.filed).length
  const students = cohorts.reduce((sum, c) => sum + c.students, 0)
  const deptCount = new Set(cohorts.map((c) => c.dept)).size
  const count = (kind) => rooms.filter((r) => r.type === kind).length

  const perDay = DAYS.map((_, d) => placed.filter((s) => s.day === d).length)
  const busiestDay = Math.max(1, ...perDay)

  const roomLoad = rooms
    .map((r) => ({ room: r, n: placed.filter((s) => s.room === r.id).length }))
    .sort((a, b) => b.n - a.n)
    .slice(0, 4)

  // Today on the timetable board (the week starts on Saturday, Friday has no sessions).
  const todayIndex = (new Date().getDay() + 1) % 7
  const today = placed.filter((s) => s.day === todayIndex).sort((a, b) => a.slot - b.slot)

  const hardRules = [
    [t('Instructor double booking', 'تداخل الدكاترة'), rules.staff],
    [t('Room double booking', 'حجز القاعة مرتين'), rules.room],
    [t('Cohort overlaps', 'تصادم الدفعات'), rules.cohort],
    [t('Room capacity & type', 'سعة ونوع القاعة'), rules.fit],
  ]
  const progress = sessions.length ? Math.round((placed.length / sessions.length) * 100) : 0

  const stats = [
    [t('Faculty & Doctors', 'أعضاء هيئة التدريس'), doctors.length, t(`${filed} filed availability`, `${filed} سجلوا الإتاحة`)],
    [t('Courses', 'المقررات'), courses.length, t(`Across ${deptCount} departments`, `في ${deptCount} أقسام`)],
    [t('Student Cohorts', 'الفرق'), cohorts.length, t(`${students.toLocaleString('en-US')} enrolled`, `${students.toLocaleString('en-US')} طالب`)],
    [t('Rooms & Labs', 'القاعات والمعامل'), rooms.length, t(`${count('hall')} halls / ${count('lab')} labs`, `${count('hall')} مدرج / ${count('lab')} معمل`)],
    [t('Sessions', 'الجلسات المجدولة'), `${placed.length}/${sessions.length}`, t(`${progress}% placed`, `${progress}% موزعة`)],
  ]

  return (
    <>
      <PageHeader
        title={t('Academic Overview & Schedule Health', 'نظرة عامة وصحة الجداول')}
        subtitle={`${semester ? semester.name : t('No semester', 'لا يوجد فصل')} • ${t('Faculty of Computer Science & AI', 'كلية الحاسبات والذكاء الاصطناعي')}`}
      >
        <Button icon="smart_toy" onClick={() => (window.location.hash = '#/scheduler')}>{t('Run Auto Scheduler', 'تشغيل المجدول الذكي')}</Button>
        <Button variant="soft" icon="ios_share" onClick={() => window.print()}>{t('Export', 'تصدير')}</Button>
        <Button variant="danger" icon="warning" onClick={() => (window.location.hash = '#/timetable')}>{t('Open timetable', 'فتح الجدول')}</Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
        {stats.map(([label, value, note]) => (
          <Stat key={label} label={label} value={value} note={note} />
        ))}
        <Stat danger={issueSessions.length > 0} label={t('Conflicts', 'التعارضات')} value={issueSessions.length} note={issueSessions.length ? t('Needs review', 'تحتاج مراجعة') : t('No conflicts', 'لا توجد تعارضات')} />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card className="space-y-4">
            <h2 className="m-0 text-lg font-bold text-primary">{t('Constraint Compliance', 'الامتثال للقيود')}</h2>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl bg-low p-4">
                <div className="mb-3 flex justify-between gap-2 font-semibold">
                  {t('Hard constraints', 'القيود الصارمة')}
                  <Badge tone={issueSessions.length ? 'danger' : 'success'}>{issueSessions.length ? t('Violations', 'مخالفات') : '100%'}</Badge>
                </div>
                {hardRules.map(([rule, n]) => (
                  <div key={rule} className="flex items-center gap-2 py-1">
                    <Icon name={n ? 'error' : 'check_circle'} className={`text-[18px]! ${n ? 'text-danger' : 'text-secondary'}`} />
                    <span className="flex-1">{rule}</span>
                    {n > 0 && <Badge tone="danger">{n}</Badge>}
                  </div>
                ))}
              </div>
              <div className="space-y-3 rounded-xl bg-low p-4">
                <div className="flex justify-between gap-2 font-semibold">
                  {t('Scheduling progress', 'تقدم الجدولة')} <Badge tone={progress === 100 ? 'success' : 'info'}>{progress}%</Badge>
                </div>
                <Progress value={progress} />
                <div className="text-xs text-muted">{t(`${placed.length} of ${sessions.length} sessions are on the timetable`, `${placed.length} من ${sessions.length} جلسة على الجدول`)}</div>
                <div>
                  <div className="mb-1 flex justify-between text-xs"><span>{t('Availability filed', 'الإتاحة المسجلة')}</span><b>{doctors.length ? Math.round((filed / doctors.length) * 100) : 0}%</b></div>
                  <Progress value={doctors.length ? (filed / doctors.length) * 100 : 0} />
                </div>
              </div>
            </div>
          </Card>

          <Card className="space-y-3">
            <h2 className="m-0 text-lg font-bold text-primary">{t("Today's Schedule", 'محاضرات اليوم')}</h2>
            {today.map((s) => {
              const room = roomById.get(s.room)
              const [start, end] = SLOTS[s.slot] ?? ['', '']
              return (
                <div key={s.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-low p-3">
                  <div className="min-w-18 rounded-lg bg-mid p-2 text-center font-mono text-xs">
                    <b>{start}</b>
                    <div className="text-muted">{end}</div>
                  </div>
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2 font-semibold text-primary">
                      {s.code} {t(s.title, s.titleAr)}
                      <Badge tone={s.kind === 'section' ? 'ai' : 'info'}>{s.kind === 'lecture' ? t('Lecture', 'محاضرة') : t(`Section ${s.group}`, `سيكشن ${s.group}`)}</Badge>
                    </div>
                    <div className="text-xs text-muted">{t(s.staff, s.staffAr)} • {room ? t(room.en, room.ar) : '—'}</div>
                  </div>
                </div>
              )
            })}
            {today.length === 0 && <p className="m-0 text-xs text-muted">{t('No sessions are placed for today.', 'لا توجد جلسات موزعة لليوم.')}</p>}
          </Card>

          <Card>
            <h2 className="m-0 text-lg font-bold text-primary">{t('Weekly Session Load', 'توزيع العبء الأسبوعي')}</h2>
            <div className="mt-4 flex h-44 items-end gap-3">
              {DAYS.map(([en, ar], d) => (
                <div key={en} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                  <span className="text-[11px] text-muted">{perDay[d]}</span>
                  <div className={`w-full max-w-16 rounded-t-lg ${perDay[d] === busiestDay && perDay[d] > 0 ? 'bg-secondary' : 'bg-secondary-soft'}`} style={{ height: `${(perDay[d] / busiestDay) * 80}%` }} />
                  <span className="text-[11px] font-semibold">{t(en, ar)}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="space-y-3">
            <h2 className="m-0 text-lg font-bold text-primary">{t('Action Required', 'إجراءات مطلوبة')}</h2>
            {issueSessions.length === 0 && sessions.length > placed.length && (
              <div className="space-y-2 rounded-xl bg-low p-3">
                <Badge tone="info">{t('Unplaced sessions', 'جلسات لم توزع')}</Badge>
                <p>{t(`${sessions.length - placed.length} session(s) still need a day, time and room.`, `${sessions.length - placed.length} جلسة لسه محتاجة يوم ووقت وقاعة.`)}</p>
                <Button icon="auto_fix_high" onClick={() => (window.location.hash = '#/timetable')}>{t('Place them', 'وزعها')}</Button>
              </div>
            )}
            {issueSessions.length === 0 && sessions.length === placed.length && (
              <p className="m-0 rounded-xl bg-success-soft p-3 font-semibold text-success">{t('Nothing needs attention.', 'لا يوجد شيء يحتاج مراجعة.')}</p>
            )}
            {issueSessions.slice(0, 4).map((s) => (
              <div key={s.id} className="space-y-1 rounded-xl bg-danger-soft/40 p-3">
                <Badge tone="danger">{t(...DAYS[s.day])} {SLOTS[s.slot]?.[0]}</Badge>
                <p className="m-0 font-semibold">{s.code} • {s.kind === 'lecture' ? t('Lecture', 'محاضرة') : t(`Section ${s.group}`, `سيكشن ${s.group}`)}</p>
                <p className="m-0 text-xs">{problems.get(s.id).map((k) => t(...REASONS[k])).join('، ')}</p>
              </div>
            ))}
            {issueSessions.length > 4 && <p className="m-0 text-xs text-muted">{t(`+${issueSessions.length - 4} more`, `+${issueSessions.length - 4} أخرى`)}</p>}
            {issueSessions.length > 0 && <Button variant="danger" icon="warning" onClick={() => (window.location.hash = '#/timetable')}>{t('Resolve conflicts', 'حل التعارضات')}</Button>}
          </Card>

          <Card className="space-y-4">
            <h2 className="m-0 text-lg font-bold text-primary">{t('Room Utilization', 'إشغال القاعات')}</h2>
            {roomLoad.map(({ room, n }) => {
              const value = Math.min(100, Math.round((n / WEEK_SLOTS) * 100))
              return (
                <div key={room.id}>
                  <div className="mb-1 flex justify-between text-[13px] font-semibold"><span>{t(room.en, room.ar)}</span><span>{value}%</span></div>
                  <Progress value={value} color={value > 90 ? 'bg-danger' : 'bg-secondary'} />
                </div>
              )
            })}
            {roomLoad.length === 0 && <p className="m-0 text-xs text-muted">{t('No rooms yet.', 'لا توجد قاعات بعد.')}</p>}
          </Card>
        </div>
      </div>
    </>
  )
}
