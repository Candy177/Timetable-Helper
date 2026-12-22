import { useState } from 'react'
import { api } from '../api'
import { Badge, Button, Card, ConfirmModal, PageHeader, Stat, inputClass } from '../components/ui'
import { useApp } from '../context'
import { buildSessions } from '../data'
import { fits, normName, roomAllowed } from '../solver'

const DAYS = [
  ['Saturday', 'السبت'], ['Sunday', 'الأحد'], ['Monday', 'الإثنين'],
  ['Tuesday', 'الثلاثاء'], ['Wednesday', 'الأربعاء'], ['Thursday', 'الخميس'],
]
const SLOTS = ['08:30 - 10:00', '10:00 - 11:30', '11:30 - 13:00', '13:00 - 14:30', '14:30 - 16:00']

const REASONS = {
  room: ['Room was deleted', 'القاعة محذوفة'],
  capacity: ['Room is too small', 'القاعة أصغر من العدد'],
  use: ['Room is not meant for this', 'القاعة غير مخصصة لهذا النوع'],
  restricted: ['Room is not assigned to this session', 'القاعة غير محددة لهذه الجلسة'],
  clash: ['Time clash', 'تعارض في الوقت'],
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

  const roomById = new Map(rooms.map((r) => [r.id, r]))
  const cohortById = new Map(cohorts.map((c) => [c.id, c]))
  const sessions = buildSessions(courses, cohorts).map((s) => ({ day: null, slot: null, room: null, ...s, ...placements[s.id] }))
  const placed = sessions.filter((s) => s.day !== null)
  const pending = sessions.filter((s) => s.day === null)
  const selected = sessions.find((s) => s.id === selectedId)

  const kindLabel = (s) => (s.kind === 'lecture' ? t('Lecture', 'محاضرة') : t(`Section ${s.group}`, `سيكشن ${s.group}`))

  const problems = (s) => {
    const out = []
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
    if (res.error === 'period') {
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

  // Greedy: lectures first (they need the big halls), largest first, earliest slot that works.
  const autoPlace = () => {
    const next = { ...placements }
    const others = [...placed]
    const order = [...pending].sort((a, b) => (a.kind === 'lecture' ? 0 : 1) - (b.kind === 'lecture' ? 0 : 1) || b.students - a.students)
    let done = 0
    for (const s of order) {
      let ok = false
      for (let slot = 0; slot < SLOTS.length && !ok; slot++) {
        for (let day = 0; day < DAYS.length && !ok; day++) {
          const res = tryPlace(s, day, slot, others)
          if (res.room) {
            others.push({ ...s, day, slot, room: res.room })
            next[s.id] = { day, slot, room: res.room }
            done++
            ok = true
          }
        }
      }
    }
    setPlacements(next)
    toast(t('Auto-placed', 'توزيع تلقائي'), t(`${done} of ${order.length} sessions placed`, `تم توزيع ${done} من ${order.length} جلسة`))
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
        className={`w-full rounded-lg border border-s-4 p-2 text-start ${
          issueMap.has(s.id) ? 'border-danger bg-danger-soft' : s.kind === 'section' ? 'border-line border-s-ai bg-ai-soft' : 'border-line border-s-secondary bg-card'
        } ${selectedId === s.id ? 'ring-2 ring-primary' : ''}`}
      >
        <div className="flex justify-between gap-1 text-[13px] font-semibold">
          <span>{s.code} • {kindLabel(s)}</span>
          <span className="shrink-0 text-[11px] text-muted">{room ? t(room.en, room.ar) : ''}</span>
        </div>
        <div className="text-xs">{t(s.title, s.titleAr)}</div>
        <div className="text-[11px] text-muted">
          {t(s.staff, s.staffAr)} • {s.students} {t('students', 'طالب')}{!single && co ? ` • L${co.level} ${co.dept}` : ''}
        </div>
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
        <Button variant="ai" icon="auto_fix_high" disabled={pending.length === 0} onClick={autoPlace}>{t('Auto-place all', 'توزيع تلقائي')}</Button>
        <Button variant="soft" icon="delete_sweep" disabled={placed.length === 0} onClick={() => setClearing(true)}>{t('Clear', 'مسح')}</Button>
        <Button variant="soft" icon="print" onClick={() => window.print()}>{t('Print', 'طباعة')}</Button>
        <Button icon="publish" disabled={publishing || issueMap.size > 0 || placed.length === 0} onClick={publish}>{publishing ? t('Publishing...', 'جاري النشر...') : t('Commit & Publish', 'اعتماد ونشر')}</Button>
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

      <div className="grid gap-5 xl:grid-cols-4">
        <div className="min-w-0 xl:col-span-3">
          <div className="hidden overflow-x-auto rounded-xl border border-line bg-card md:block">
            <table className="w-full min-w-[860px] table-fixed border-collapse">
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
