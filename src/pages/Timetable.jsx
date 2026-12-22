import { useEffect, useState } from 'react'
import { api } from '../api'
import { Badge, Button, Card, ConfirmModal, PageHeader, Stat, inputClass } from '../components/ui'
import { useApp } from '../context'
import { buildSessions } from '../data'
import { fits, normName, roomAllowed, solve } from '../solver'

const DAYS = [
  ['Saturday', 'السبت'], ['Sunday', 'الأحد'], ['Monday', 'الإثنين'],
  ['Tuesday', 'الثلاثاء'], ['Wednesday', 'الأربعاء'], ['Thursday', 'الخميس'],
]
const REASONS = {
  period: ['Invalid study period', 'فترة دراسية غير صالحة'],
  availability: ['Instructor unavailable', 'المحاضر غير متاح'],
  room: ['Room was deleted', 'القاعة محذوفة'],
  capacity: ['Room is too small', 'القاعة أصغر من العدد'],
  use: ['Room is not meant for this', 'القاعة غير مخصصة لهذا النوع'],
  restricted: ['Room is not assigned to this session', 'القاعة غير محددة لهذه الجلسة'],
  clash: ['Time clash', 'تعارض في الوقت'],
}
const UNPLACED_REASONS = {
  capacity: ['No suitable room for size, type or restrictions', 'لا توجد قاعة مناسبة للعدد أو النوع أو التخصيص'],
  availability: ['Instructor unavailable', 'إتاحة المحاضر لا تسمح'],
  clash: ['Students or instructor have a clash', 'تعارض مع الطلاب أو المحاضر'],
  room: ['No free suitable room', 'لا توجد قاعة مناسبة فاضية'],
  hours: ['Instructor weekly hours exceeded', 'الحد الأسبوعي لساعات المحاضر ممتلئ'],
}
// The source timetable lists two names for these lectures. The course editor
// currently assigns one instructor per session, so a choice needs confirmation.
const PDF_TEAM_NOTES = {
  'PDF-B745D4D6175D': 'د. شيماء يونس / أ.د. عمرو أبو هاني',
  'PDF-52EB9870FFE9': 'أ.د. عمرو أبو هاني / د. سعيد عشيبة',
  'PDF-586B74CAD4E3': 'أ.د. عماد فوزي / د. آلاء سميح',
}

// Two placed sessions collide when they share a day and a slot, and:
//  - the same room, or the same instructor, or
//  - the same cohort, where a lecture holds everyone. Sections of different groups can run together.
const clashes = (a, b) => {
  const sameCohort = a.cohortId === b.cohortId && (a.kind === 'lecture' || b.kind === 'lecture' || a.group === b.group)
  const sameStaff = a.staffCode && b.staffCode
    ? a.staffCode === b.staffCode
    : a.staff !== '—' && b.staff !== '—' && normName(a.staff) === normName(b.staff)
  return a.id !== b.id && a.day === b.day && a.slot === b.slot && (a.room === b.room || sameStaff || sameCohort)
}

export default function Timetable() {
  const { t, toast, cohorts, courses, rooms, placements, setPlacements, scheduleSettings } = useApp()
  const [selectedId, setSelectedId] = useState(null)
  const [mobileDay, setMobileDay] = useState(scheduleSettings.days[0])
  const slots = scheduleSettings.periods.map((p) => `${p.start} - ${p.end}`)
  const [level, setLevel] = useState(0) // 0 = all levels
  const [dept, setDept] = useState('')
  const [group, setGroup] = useState(0) // 0 = all groups
  const [clearing, setClearing] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [autoRunning, setAutoRunning] = useState(false)
  const [unplacedReasons, setUnplacedReasons] = useState({})
  const [availability, setAvailability] = useState(null)
  const { doctors, semester } = useApp()
  const instructorOf = (s) => s.staffCode
    ? doctors.find((d) => d.id === s.staffCode)
    : doctors.find((d) => s.staff && s.staff !== '—' && [d.en, d.ar].some((name) => normName(name) === normName(s.staff)))

  useEffect(() => {
    if (!semester) return
    let active = true
    api.get(`/availability?semesterId=${semester.id}`).then((data) => {
      if (active) setAvailability(data)
    }).catch(() => { if (active) setAvailability(null) })
    return () => { active = false }
  }, [semester])

  const roomById = new Map(rooms.map((r) => [r.id, r]))
  const cohortById = new Map(cohorts.map((c) => [c.id, c]))
  const sessions = buildSessions(courses, cohorts).map((s) => ({ day: null, slot: null, room: null, ...s, ...placements[s.id] }))
  const placed = sessions.filter((s) => s.day !== null)
  const pending = sessions.filter((s) => s.day === null)
  const selected = sessions.find((s) => s.id === selectedId)

  const kindLabel = (s) => (s.kind === 'lecture' ? t('Lecture', 'محاضرة') : t(`Section ${s.group}`, `سيكشن ${s.group}`))

  const problems = (s) => {
    const out = []
    const period = scheduleSettings.periods[s.slot]
    if (!scheduleSettings.days.includes(s.day) || !period || (period.kind !== 'both' && period.kind !== s.kind)) out.push('period')
    const doc = instructorOf(s)
    if (doc && (doc.off === DAYS[s.day]?.[0] || availability?.[doc.id]?.[s.day]?.[s.slot] === 'U')) out.push('availability')
    const room = roomById.get(s.room)
    if (!room) out.push('room')
    else {
      if (room.capacity < s.students) out.push('capacity')
      if (!(room.use === 'both' || room.use === s.kind)) out.push('use')
      if (!roomAllowed(room, s)) out.push('restricted')
    }
    if (placed.some((b) => clashes(s, b))) out.push('clash')
    return out
  }
  const issueMap = new Map(placed.map((s) => [s.id, problems(s)]).filter(([, list]) => list.length))
  const issueSessions = placed.filter((s) => issueMap.has(s.id))
  const missingCourses = courses.filter((c) => !cohortById.has(c.cohortId))
  const missingStaff = sessions.filter((s) => !s.staffCode && (!s.staff || s.staff === '—'))
  const missingStaffCourses = [...new Set(missingStaff.map((s) => s.code))]
  const smallCohorts = cohorts.filter((c) => c.students <= c.groups)
  const smallRooms = rooms.filter((r) => r.capacity <= 1)

  // ---- which cohort's timetable is on screen ----
  const levels = [...new Set(cohorts.map((c) => c.level))].sort((a, b) => a - b)
  const deptOptions = [...new Set(cohorts.filter((c) => !level || c.level === level).map((c) => c.dept))]
  const activeDept = deptOptions.includes(dept) ? dept : ''
  const matching = cohorts.filter((c) => (!level || c.level === level) && (!activeDept || c.dept === activeDept))
  const single = activeDept && matching.length === 1 ? matching[0] : null
  const activeGroup = single && group <= single.groups ? group : 0
  const matchIds = new Set(matching.map((c) => c.id))
  const inView = (s) => matchIds.has(s.cohortId) && (!activeGroup || s.kind === 'lecture' || s.group === activeGroup)

  const visiblePending = pending.filter(inView)
  const count = (lv) => sessions.filter((s) => cohortById.get(s.cohortId)?.level === lv).length

  const title = single
    ? `${t(`Level ${single.level}`, `الفرقة ${single.level}`)} • ${single.dept}${activeGroup ? ` • ${t(`Group ${activeGroup}`, `مجموعة ${activeGroup}`)}` : ''} — ${t('Timetable', 'الجدول')}`
    : level
      ? t(`Level ${level} Timetable`, `جدول الفرقة ${level}`)
      : t('Interactive Master Timetable', 'الجدول الدراسي التفاعلي')

  // ---- placing sessions ----
  // Checks the time first (instructor and students), then looks for the smallest free room that fits.
  const tryPlace = (s, day, slot, others) => {
    const period = scheduleSettings.periods[slot]
    if (!scheduleSettings.days.includes(day) || !period || (period.kind !== 'both' && period.kind !== s.kind)) return { error: 'period' }
    const doc = instructorOf(s)
    if (!doc || availability === null) return { error: 'availability' }
    if (doc && (doc.off === DAYS[day]?.[0] || availability?.[doc.id]?.[day]?.[slot] === 'U')) return { error: 'availability' }
    if (others.some((b) => clashes({ ...s, day, slot, room: null }, b))) return { error: 'clash' }
    const busy = new Set(others.filter((b) => b.day === day && b.slot === slot).map((b) => b.room))
    const free = rooms.filter((r) => fits(r, s) && !busy.has(r.id))
    const room = free.find((r) => r.id === s.room) ?? free.sort((a, b) => a.capacity - b.capacity)[0]
    return room ? { room: room.id } : { error: 'room' }
  }

  // Click a session, then click a slot to place or move it.
  const moveTo = (day, slot) => {
    if (!selected) {
      toast(t('Select a session first', 'اختار جلسة الأول'), t('Tap a session, then tap a slot.', 'اضغط على جلسة ثم على خانة.'))
      return
    }
    const res = tryPlace(selected, day, slot, placed.filter((b) => b.id !== selected.id))
    if (res.error === 'availability') {
      toast(t('Instructor unavailable', 'المحاضر غير متاح'), t('Choose another time.', 'اختر وقتاً آخر.'))
    } else if (res.error === 'period') {
      toast(t('Period unavailable', 'الفترة غير متاحة'), t('Choose a period for this session type.', 'اختر فترة مناسبة لنوع الجلسة.'))
    } else if (res.error === 'clash') {
      toast(t('Cannot place here', 'لا يمكن وضعها هنا'), t('The instructor or the students are busy then.', 'الدكتور أو الطلاب مشغولين في الوقت ده.'))
    } else if (res.error === 'room') {
      toast(t('No room available', 'لا توجد قاعة'), t(`No free ${selected.kind} room fits ${selected.students} students then.`, `لا توجد قاعة فاضية تتسع لـ ${selected.students} طالب في الوقت ده.`))
    } else {
      setPlacements({ ...placements, [selected.id]: { day, slot, room: res.room } })
    }
  }

  const changeRoom = (roomId) => {
    if (placed.some((b) => clashes({ ...selected, room: roomId }, b))) {
      toast(t('Room is busy', 'القاعة مشغولة'), t('Another session uses it at this time.', 'جلسة تانية بتستخدمها في نفس الوقت.'))
      return
    }
    setPlacements({ ...placements, [selected.id]: { ...placements[selected.id], room: roomId } })
  }

  const unassign = () => setPlacements(Object.fromEntries(Object.entries(placements).filter(([id]) => id !== selected.id)))

  const autoPlace = async () => {
    if (!semester) return
    setAutoRunning(true)
    try {
      const [available, weights] = await Promise.all([
        api.get(`/availability?semesterId=${semester.id}`),
        api.get(`/constraints?semesterId=${semester.id}`),
      ])
      const result = solve({ sessions, placements, rooms, doctors, availability: available, weights, schedule: scheduleSettings })
      setAvailability(available)
      setUnplacedReasons(Object.fromEntries(result.unplaced.map(({ session, reason }) => [session.id, reason])))
      setPlacements(result.placements)
      toast(t('Auto-placed', 'توزيع تلقائي'), t(`${result.placedNow} placed, ${result.unplaced.length} need review.`, `تم توزيع ${result.placedNow}، وتحتاج ${result.unplaced.length} للمراجعة.`))
    } catch (err) {
      toast(t('Scheduling failed', 'تعذرت الجدولة'), err.message)
    } finally {
      setAutoRunning(false)
    }
  }

  const publish = async () => {
    setPublishing(true)
    try {
      const semester = await api.post('/publish', {})
      toast(t('Timetable published', 'تم نشر الجدول'), `${semester.name}${semester.publishedAt ? ` • ${new Date(semester.publishedAt).toLocaleString()}` : ''}`)
    } catch (err) {
      toast(t('Could not publish timetable', 'تعذر نشر الجدول'), err.message)
    } finally {
      setPublishing(false)
    }
  }

  const chip = (s) => {
    const room = roomById.get(s.room)
    const co = cohortById.get(s.cohortId)
    return (
      <button
        key={s.id}
        type="button"
        onClick={() => setSelectedId(s.id)}
        className={`min-w-0 w-full overflow-hidden rounded-lg border border-s-4 p-2 text-start break-words ${
          issueMap.has(s.id) ? 'border-danger bg-danger-soft' : s.kind === 'section' ? 'border-line border-s-ai bg-ai-soft' : 'border-line border-s-secondary bg-card'
        } ${selectedId === s.id ? 'ring-2 ring-primary' : ''}`}
      >
        <div className="text-[11px] font-semibold text-muted">{co ? `${t('Level', 'الفرقة')} ${co.level} • ${co.dept}` : '—'} • {kindLabel(s)}</div>
        <div className="text-sm font-bold">{t(s.title, s.titleAr)}</div>
        <div className="text-[11px] text-muted">{t('Room', 'القاعة')}: {room ? t(room.en, room.ar) : '—'}</div>
        <div className="text-xs">{t('Instructor', 'المحاضر')}: {t(s.staff, s.staffAr)}</div>
        <div className="text-[11px] text-muted">
          {s.students} {t('students', 'طالب')}
        </div>
        {s.day === null && UNPLACED_REASONS[unplacedReasons[s.id]] && <div className="mt-1 text-xs text-danger">{t(...UNPLACED_REASONS[unplacedReasons[s.id]])}</div>}
      </button>
    )
  }

  const cell = (day, slot) => {
    const items = placed.filter((s) => inView(s) && s.day === day && s.slot === slot)
    const canDrop = selected && !items.some((s) => s.id === selected.id)
    return (
      <div className="space-y-1">
        {items.map(chip)}
        {(items.length === 0 || canDrop) && (
          <button
            type="button"
            onClick={() => moveTo(day, slot)}
            className={`w-full rounded-lg border border-dashed border-line text-[11px] text-outline hover:bg-low ${items.length ? 'h-7' : 'h-16'}`}
          >
            {items.length ? t('+ Place here', '+ ضع هنا') : t('Available', 'متاح')}
          </button>
        )}
      </div>
    )
  }

  if (sessions.length === 0) {
    return (
      <>
        <PageHeader title={t('Interactive Master Timetable', 'الجدول الدراسي التفاعلي')} />
        <Card className="py-10! text-center text-muted">
          {t('No sessions yet. Add cohorts and courses first.', 'لا توجد جلسات بعد. أضف الفرق والمقررات الأول.')}
          <div className="mt-3 flex justify-center gap-2">
            <a className="font-semibold text-secondary underline" href="#/cohorts">{t('Cohorts', 'الفرق والأقسام')}</a>
            <a className="font-semibold text-secondary underline" href="#/courses">{t('Courses', 'المقررات')}</a>
          </div>
        </Card>
      </>
    )
  }

  const roomOptions = selected ? rooms.filter((r) => fits(r, selected) || r.id === selected.room) : []

  return (
    <>
      <PageHeader title={title} subtitle={t('Select a session, then tap a slot. The room is picked for you.', 'اختار جلسة ثم اضغط على خانة. القاعة بتتختار تلقائياً.')}>
        <Button variant="ai" icon="auto_fix_high" disabled={pending.length === 0 || autoRunning || !semester} onClick={autoPlace}>{autoRunning ? t('Scheduling...', 'جاري الجدولة...') : t('Auto-place all', 'توزيع تلقائي')}</Button>
        <Button variant="soft" icon="delete_sweep" disabled={placed.length === 0} onClick={() => setClearing(true)}>{t('Clear', 'مسح')}</Button>
        <Button variant="soft" icon="print" onClick={() => window.print()}>{t('Print', 'طباعة')}</Button>
        <Button icon="publish" disabled={publishing || availability === null || issueMap.size > 0 || pending.length > 0 || missingCourses.length > 0 || missingStaff.length > 0 || placed.length === 0} onClick={publish}>{publishing ? t('Publishing...', 'جاري النشر...') : t('Commit & Publish', 'اعتماد ونشر')}</Button>
      </PageHeader>

      <div className="space-y-2 print:hidden">
        <div className="flex gap-2 overflow-x-auto" role="tablist" aria-label={t('Level', 'الفرقة')}>
          {[0, ...levels].map((lv) => (
            <button
              key={lv}
              type="button"
              role="tab"
              aria-selected={level === lv}
              onClick={() => { setLevel(lv); setGroup(0) }}
              className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold ${level === lv ? 'bg-navy text-white' : 'bg-mid'}`}
            >
              {lv ? t(`Level ${lv}`, `الفرقة ${lv}`) : t('All levels', 'كل الفرق')}
              <span className="ms-1.5 opacity-70">{lv ? count(lv) : sessions.length}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <select className={inputClass} value={activeDept} onChange={(e) => { setDept(e.target.value); setGroup(0) }} aria-label={t('Department', 'القسم')}>
            <option value="">{t('All departments', 'كل الأقسام')}</option>
            {deptOptions.map((d) => <option key={d}>{d}</option>)}
          </select>
          {single && (
            <select className={inputClass} value={activeGroup} onChange={(e) => setGroup(Number(e.target.value))} aria-label={t('Group', 'المجموعة')}>
              <option value={0}>{t('All groups (lectures + every section)', 'كل المجموعات')}</option>
              {Array.from({ length: single.groups }, (_, i) => <option key={i + 1} value={i + 1}>{t(`Group ${i + 1} (lectures + its sections)`, `مجموعة ${i + 1} (المحاضرات + سكاشنها)`)}</option>)}
            </select>
          )}
        </div>
      </div>

      {(missingCourses.length > 0 || missingStaff.length > 0 || smallCohorts.length > 0 || smallRooms.length > 0 || pending.length > 0 || availability === null) && (
        <div role="status" className="space-y-2 rounded-xl border border-warning/30 bg-warning-soft p-4 text-sm">
          <div className="font-bold">{t('Before publishing, review', 'راجع قبل النشر')}</div>
          {missingCourses.length > 0 && <div>{t(`${missingCourses.length} courses have no cohort.`, `${missingCourses.length} مقرر بدون فرقة.`)} <a className="underline" href="#/courses">{t('Courses', 'المقررات')}</a></div>}
          {missingStaff.length > 0 && <details>
            <summary className="cursor-pointer">{t(`${missingStaff.length} sessions have no instructor. Review courses`, `${missingStaff.length} جلسة بدون محاضر أو معيد. راجع المقررات`)}</summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">{missingStaffCourses.map((code) => <div key={code} className="rounded-lg bg-card p-2">
              <a className="font-semibold underline" href={`#/courses?edit=${encodeURIComponent(code)}`}>{t(courses.find((c) => c.code === code)?.en ?? code, courses.find((c) => c.code === code)?.ar ?? code)}</a>
              {PDF_TEAM_NOTES[code] && <div className="mt-1 text-xs text-muted">{t('Two names in the source. Confirm the instructor', 'الجدول الأصلي فيه اسمين. أكد المحاضر')}: <span dir="rtl">{PDF_TEAM_NOTES[code]}</span></div>}
            </div>)}</div>
          </details>}
          {smallCohorts.length > 0 && <details>
            <summary className="cursor-pointer">{t('Verify potentially temporary student counts', 'راجع أعداد الطلاب التي قد تكون مؤقتة')}</summary>
            <div className="mt-2 flex flex-wrap gap-2">{smallCohorts.map((c) => <a key={c.id} className="rounded-lg bg-card p-2 underline" href={`#/cohorts?edit=${c.id}`}>{t('Level', 'الفرقة')} {c.level} • {c.dept} ({c.students})</a>)}</div>
          </details>}
          {smallRooms.length > 0 && <div>{t(`${smallRooms.length} rooms have a capacity of one seat or less. Verify their capacities.`, `عدد القاعات بسعة مقعد واحد أو أقل هو ${smallRooms.length}. راجع السعات الفعلية.`)} <a className="underline" href="#/rooms">{t('Rooms', 'القاعات')}</a></div>}
          {pending.length > 0 && <div className="flex flex-wrap items-center gap-2">{t(`${pending.length} sessions remain unassigned.`, `باقي ${pending.length} جلسة لم توزع.`)} <Button variant="soft" disabled={autoRunning || !semester} onClick={autoPlace}>{t('Auto-place remaining', 'وزّع الجلسات المتبقية')}</Button></div>}
          {availability === null && <div>{t('Instructor availability has not been loaded.', 'لم يتم تحميل إتاحة المحاضرين.')}</div>}
        </div>
      )}
      {issueMap.size > 0 && (
        <div className="space-y-1 rounded-xl border border-danger/30 bg-danger-soft p-4">
          <div className="font-bold text-danger">{t(`${issueMap.size} placed session(s) need attention`, `${issueMap.size} جلسة موزعة تحتاج مراجعة`)}</div>
          {issueSessions.slice(0, 4).map((s) => (
            <button key={s.id} type="button" className="block text-start text-xs underline" onClick={() => setSelectedId(s.id)}>
              {s.code} • {kindLabel(s)} — {issueMap.get(s.id).map((k) => t(...REASONS[k])).join('، ')}
            </button>
          ))}
          {issueSessions.length > 4 && <div className="text-xs">{t(`+${issueSessions.length - 4} more`, `+${issueSessions.length - 4} أخرى`)}</div>}
        </div>
      )}

      <div className="grid min-w-0 gap-5 2xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          <div className="hidden overflow-x-auto rounded-xl border border-line bg-card md:block">
            <table className="w-full min-w-[920px] table-fixed border-collapse">
              <thead>
                <tr>
                  <th className="w-24 bg-low p-2 text-[11px]">{t('Time', 'الوقت')}</th>
                  {DAYS.map(([en, ar], day) => scheduleSettings.days.includes(day) && <th key={en} className="bg-low p-2 text-xs">{t(en, ar)}</th>)}
                </tr>
              </thead>
              <tbody>
                {slots.map((time, slot) => (
                  <tr key={time}>
                    <th className="border-t border-line p-2 font-mono text-[11px]" dir="ltr">{time}</th>
                    {DAYS.map(([en], day) => scheduleSettings.days.includes(day) && <td key={en} className="border border-line p-1 align-top">{cell(day, slot)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 md:hidden">
            <div className="flex gap-2 overflow-x-auto">
              {DAYS.map(([en, ar], i) => scheduleSettings.days.includes(i) && (
                <button key={en} type="button" onClick={() => setMobileDay(i)} className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${mobileDay === i ? 'bg-navy text-white' : 'bg-mid'}`}>
                  {t(en, ar)}
                </button>
              ))}
            </div>
            {slots.map((time, slot) => (
              <div key={time}>
                <div className="mb-1 font-mono text-xs text-muted" dir="ltr">{time}</div>
                {cell(mobileDay, slot)}
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4 print:hidden">
          {selected && (
            <Card className="space-y-2">
              <div className="flex flex-wrap gap-1">
                {issueMap.has(selected.id) ? <Badge tone="danger">{t('Needs attention', 'تحتاج مراجعة')}</Badge> : selected.day !== null && <Badge tone="success">{t('No conflict', 'بدون تعارض')}</Badge>}
                <Badge tone={selected.kind === 'section' ? 'ai' : 'info'}>{kindLabel(selected)}</Badge>
                {cohortById.get(selected.cohortId) && <Badge>L{cohortById.get(selected.cohortId).level} {cohortById.get(selected.cohortId).dept}</Badge>}
              </div>
              <h3 className="m-0 font-bold text-primary">{selected.code} • {t(selected.title, selected.titleAr)}</h3>
              <div>{t(selected.staff, selected.staffAr)}</div>
              <div className="text-xs text-muted">
                {selected.kind === 'lecture'
                  ? t(`Whole cohort • ${selected.students} students`, `كل طلاب الفرقة • ${selected.students} طالب`)
                  : t(`Group ${selected.group} only • ${selected.students} students`, `مجموعة ${selected.group} فقط • ${selected.students} طالب`)}
              </div>
              {selected.day !== null && <div className="text-xs text-muted">{t(...DAYS[selected.day])} • {slots[selected.slot]}</div>}
              {issueMap.has(selected.id) && <div className="text-xs text-danger">{issueMap.get(selected.id).map((k) => t(...REASONS[k])).join('، ')}</div>}
              {selected.day !== null && (
                <>
                  <label className="flex flex-col gap-1 text-xs font-semibold">
                    {t('Room', 'القاعة')}
                    <select className={inputClass} value={selected.room ?? ''} onChange={(e) => changeRoom(Number(e.target.value))}>
                      {!roomById.has(selected.room) && <option value="">—</option>}
                      {roomOptions.map((r) => <option key={r.id} value={r.id}>{t(r.en, r.ar)} • {r.capacity}</option>)}
                    </select>
                  </label>
                  <Button variant="outline" icon="event_busy" onClick={unassign}>{t('Unassign', 'إلغاء التوزيع')}</Button>
                </>
              )}
            </Card>
          )}
          <Card className="space-y-2">
            <h3 className="m-0 font-bold text-primary">{t('Unassigned', 'جلسات لم توزع')} ({visiblePending.length})</h3>
            <div className="max-h-96 space-y-2 overflow-y-auto">
              {visiblePending.map(chip)}
              {visiblePending.length === 0 && <p className="m-0 text-xs text-muted">{t('Everything here is placed.', 'كل الجلسات هنا موزعة.')}</p>}
            </div>
          </Card>
          <Stat label={t('Placed', 'تم توزيعها')} value={`${placed.length}/${sessions.length}`} note={t('Sessions this week', 'جلسة أسبوعياً')} />
        </div>
      </div>

      {clearing && (
        <ConfirmModal
          title={t('Clear the timetable?', 'مسح الجدول؟')}
          message={t('All sessions go back to the unassigned list.', 'كل الجلسات هترجع لقائمة الجلسات اللي لم توزع.')}
          confirmLabel={t('Clear', 'مسح')}
          cancelLabel={t('Cancel', 'إلغاء')}
          onConfirm={() => { setPlacements({}); setClearing(false) }}
          onClose={() => setClearing(false)}
        />
      )}
    </>
  )
}
