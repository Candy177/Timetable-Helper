import { useState } from 'react'
import { api, enc } from '../api'
import { Badge, Button, ConfirmModal, IconButton, Modal, PageHeader, Stat, Table, inputClass } from '../components/ui'
import { useApp } from '../context'
import { buildSessions, groupSizes } from '../data'

const labelClass = 'flex flex-col gap-1 text-xs font-semibold'

function legacyAssignments(editing, doctors, cohort, lectures, sections) {
  if (!editing || editing.assignmentMode) return Object.fromEntries(Object.entries(editing?.assignments ?? {}).map(([id, person]) => [id.slice(editing.code.length + 1), person.code]))
  const names = editing.staff.split('•').map((name) => name.trim()).filter((name) => name && name !== '—')
  const normalize = (name) => name.toLowerCase().replace(/\b(prof|professor|assoc|assist|dr|eng|mr|mrs|ms)\b\.?/g, ' ').replace(/[.\u2014]/g, ' ').replace(/\s+/g, ' ').trim()
  const find = (name) => doctors.find((doctor) => normalize(name) === normalize(doctor.en) || normalize(name) === normalize(doctor.ar))?.id
  const lecturer = find(names[0] ?? '')
  const assistants = names.slice(1).map(find).filter(Boolean)
  const result = {}
  for (let i = 1; i <= lectures; i++) if (lecturer) result[`L${i}`] = lecturer
  const groupCount = cohort?.groups ?? 0
  for (let i = 1; i <= sections; i++) {
    for (let group = 1; group <= groupCount; group++) {
      const assistant = assistants.length ? assistants[(group - 1) % assistants.length] : lecturer
      if (assistant) result[`S${i}-G${group}`] = assistant
    }
  }
  return result
}

function CourseForm({ editing, cohorts, doctors, rooms, academicTitles, busy, onSubmit, onCancel, t }) {
  const [hasSection, setHasSection] = useState(editing ? editing.sections > 0 : false)
  const [cohortId, setCohortId] = useState(String(editing?.cohortId ?? cohorts[0]?.id ?? ''))
  const [lectures, setLectures] = useState(editing?.lectures ?? 1)
  const [sections, setSections] = useState(editing?.sections || 1)
  const initialAssignments = legacyAssignments(editing, doctors, cohorts.find((c) => c.id === (editing?.cohortId ?? cohorts[0]?.id)), editing?.lectures ?? 1, editing?.sections || 1)
  const [assignments, setAssignments] = useState(initialAssignments)
  const [roomAssignments, setRoomAssignments] = useState(() => Object.fromEntries(Object.entries(editing?.roomAssignments ?? {}).map(([id, ids]) => [id.slice(editing.code.length + 1), ids])))
  const [selectedAssistants, setSelectedAssistants] = useState(() => [...new Set(Object.entries(initialAssignments).filter(([session]) => session.startsWith('S')).map(([, code]) => code))])
  const cohort = cohorts.find((item) => item.id === Number(cohortId))
  const putAssignment = (session, code) => setAssignments((old) => ({ ...old, [session]: code }))
  const staffOption = (doctor) => {
    const title = academicTitles.find((x) => x.code === doctor.title)
    return `${doctor.en} / ${doctor.ar} • ${title ? t(title.en, title.ar) : doctor.title} • ${doctor.id}`
  }
  const lecturerSessions = Array.from({ length: Number(lectures) || 0 }, (_, index) => `L${index + 1}`)
  const sectionSessions = hasSection && cohort
    ? Array.from({ length: Number(sections) || 0 }, (_, section) => Array.from({ length: cohort.groups }, (_, group) => `S${section + 1}-G${group + 1}`)).flat()
    : []
  const canTeach = (doctor, kind) => Boolean(academicTitles.find((x) => x.code === doctor.title)?.[kind])
  const lectureDoctors = doctors.filter((doctor) => canTeach(doctor, 'lecture'))
  const assistantOptions = doctors.filter((doctor) => canTeach(doctor, 'section'))
  const distributeAssistants = () => {
    if (!selectedAssistants.length) return
    setAssignments((old) => {
      const next = { ...old }
      sectionSessions.forEach((session, index) => { next[session] = selectedAssistants[index % selectedAssistants.length] })
      return next
    })
  }
  const toggleRoom = (session, roomId) => setRoomAssignments((old) => {
    const ids = old[session] ?? []
    return { ...old, [session]: ids.includes(roomId) ? ids.filter((id) => id !== roomId) : [...ids, roomId] }
  })
  const copyRooms = (session, targets) => setRoomAssignments((old) => ({ ...old, ...Object.fromEntries(targets.map((id) => [id, [...(old[session] ?? [])]])) }))
  const roomPicker = (session, kind, label, targets) => {
    const choices = rooms.filter((room) => room.use === 'both' || room.use === kind)
    const selected = roomAssignments[session] ?? []
    return <details key={session} className="rounded-lg bg-card p-3">
      <summary className="cursor-pointer text-sm font-semibold">{label} <span className="text-xs font-normal text-muted">· {selected.length ? t(`${selected.length} rooms`, `${selected.length} قاعات`) : t('Any suitable room', 'أي قاعة مناسبة')}</span></summary>
      <div className="mt-3 space-y-2">
        <div className="grid max-h-48 gap-1 overflow-y-auto sm:grid-cols-2">{choices.map((room) => <label key={room.id} className="flex min-w-0 items-start gap-2 rounded-lg bg-low p-2 text-xs">
          <input type="checkbox" className="mt-0.5 shrink-0" checked={selected.includes(room.id)} onChange={() => toggleRoom(session, room.id)} />
          <span className="min-w-0 break-words">{t(room.en, room.ar)} · {room.capacity} {t('seats', 'مقعد')}</span>
        </label>)}</div>
        {!choices.length && <p className="text-xs text-muted">{t('No rooms of this type are available.', 'لا توجد قاعات من هذا النوع.')}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="soft" onClick={() => setRoomAssignments((old) => ({ ...old, [session]: [] }))}>{t('Allow any room', 'السماح بأي قاعة')}</Button>
          {targets.length > 1 && <Button type="button" variant="soft" onClick={() => copyRooms(session, targets)}>{t('Copy to all of this type', 'نسخ لكل جلسات النوع')}</Button>}
        </div>
      </div>
    </details>
  }

  return (
    <form className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={(event) => onSubmit(event, assignments, roomAssignments)}>
      <label className={`${labelClass} min-w-0`}>{t('Course code', 'كود المقرر')}<input required name="code" defaultValue={editing?.code} className={`${inputClass} w-full min-w-0`} placeholder="CS101" /></label>
      <label className={`${labelClass} min-w-0`}>{t('Cohort (level • department)', 'الفرقة • القسم')}<select required name="cohortId" value={cohortId} onChange={(e) => setCohortId(e.target.value)} className={`${inputClass} w-full min-w-0`}>
        {cohorts.map((c) => <option key={c.id} value={c.id}>{t(`Level ${c.level}`, `الفرقة ${c.level}`)} • {c.dept} ({c.students})</option>)}
      </select></label>
      <label className={`${labelClass} min-w-0`}>{t('Name (English)', 'الاسم (إنجليزي)')}<input required name="en" defaultValue={editing?.en} className={`${inputClass} w-full min-w-0`} /></label>
      <label className={`${labelClass} min-w-0`}>{t('Name (Arabic)', 'الاسم (عربي)')}<input required name="ar" dir="rtl" defaultValue={editing?.ar} className={`${inputClass} w-full min-w-0`} /></label>
      <label className={`${labelClass} min-w-0`}>{t('Lectures per week (whole cohort)', 'محاضرات أسبوعياً (لكل الطلاب)')}<input required name="lectures" type="number" inputMode="numeric" min="0" max="6" value={lectures} onChange={(e) => setLectures(Number(e.target.value))} className={`${inputClass} w-full min-w-0`} /></label>
      <label className={`${labelClass} min-w-0`}>{t('Has sections?', 'هل للمقرر سكاشن؟')}<select name="hasSection" value={hasSection ? 'yes' : 'no'} onChange={(e) => setHasSection(e.target.value === 'yes')} className={`${inputClass} w-full min-w-0`}><option value="no">{t('No sections', 'بدون سكاشن')}</option><option value="yes">{t('Yes', 'نعم')}</option></select></label>
      {hasSection && <label className={`${labelClass} min-w-0`}>{t('Sections per week (for each group)', 'عدد السكاشن أسبوعياً (لكل مجموعة)')}<input required name="sections" type="number" inputMode="numeric" min="1" max="6" value={sections} onChange={(e) => setSections(Number(e.target.value))} className={`${inputClass} w-full min-w-0`} /></label>}

      <div className="min-w-0 space-y-2 rounded-xl bg-low p-3 sm:col-span-2">
        <h3 className="m-0 font-bold">{t('Assign a lecturer to each lecture', 'حدد دكتور كل محاضرة')}</h3>
        <p className="m-0 text-xs text-muted">{t('Different lectures can be assigned to different lecturers.', 'يمكن إسناد كل محاضرة لدكتور مختلف.')}</p>
        {lecturerSessions.map((session) => <label key={session} className="grid min-w-0 grid-cols-1 items-start gap-1 text-xs font-semibold sm:grid-cols-[minmax(5rem,0.4fr)_minmax(0,1fr)] sm:items-center sm:gap-2"><span>{t(`Lecture ${session.slice(1)}`, `محاضرة ${session.slice(1)}`)}</span><select className={`${inputClass} w-full min-w-0`} value={assignments[session] ?? ''} onChange={(e) => putAssignment(session, e.target.value)}><option value="">{t('Unassigned', 'غير مسندة')}</option>{lectureDoctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{staffOption(doctor)}</option>)}</select></label>)}
      </div>

      {hasSection && <div className="min-w-0 space-y-2 rounded-xl bg-low p-3 sm:col-span-2">
        <h3 className="m-0 font-bold">{t('Assign a teaching assistant to every section group', 'حدد معيد كل سيكشن لكل مجموعة')}</h3>
        <p className="m-0 text-xs text-muted">{t('Each group section is listed separately, so several assistants can share the teaching load.', 'كل سيكشن لكل مجموعة ظاهر لوحده، لتوزيعها على أكثر من معيد.')}</p>
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-card p-3">
          <span className="text-xs font-semibold">{t('Assistants to distribute across sections', 'المعيدون لتوزيع السكاشن عليهم')}:</span>
          {assistantOptions.map((doctor) => <label key={doctor.id} className="flex min-w-0 max-w-full items-start gap-1 rounded-lg bg-low px-2 py-1 text-xs"><input className="mt-0.5 shrink-0" type="checkbox" checked={selectedAssistants.includes(doctor.id)} onChange={(e) => setSelectedAssistants((old) => e.target.checked ? [...old, doctor.id] : old.filter((id) => id !== doctor.id))} /><span className="min-w-0 break-words">{staffOption(doctor)}</span></label>)}
          <Button type="button" variant="soft" icon="auto_fix_high" disabled={!selectedAssistants.length || !sectionSessions.length} onClick={distributeAssistants}>{t('Distribute evenly', 'توزيع بالتساوي')}</Button>
        </div>
        {sectionSessions.map((session) => {
          const [, sectionNumber, groupNumber] = /^S(\d+)-G(\d+)$/.exec(session) ?? []
          return <label key={session} className="grid min-w-0 grid-cols-1 items-start gap-1 text-xs font-semibold sm:grid-cols-[minmax(8rem,0.6fr)_minmax(0,1fr)] sm:items-center sm:gap-2"><span>{t(`Section ${sectionNumber} • Group ${groupNumber}`, `سيكشن ${sectionNumber} • مجموعة ${groupNumber}`)}</span><select className={`${inputClass} w-full min-w-0`} value={assignments[session] ?? ''} onChange={(e) => putAssignment(session, e.target.value)}><option value="">{t('Unassigned', 'غير مسندة')}</option>{assistantOptions.map((doctor) => <option key={doctor.id} value={doctor.id}>{staffOption(doctor)}</option>)}</select></label>
        })}
      </div>}
      <div className="min-w-0 space-y-2 rounded-xl bg-low p-3 sm:col-span-2">
        <h3 className="m-0 font-bold">{t('Required rooms', 'القاعات المخصصة')}</h3>
        <p className="m-0 text-xs text-muted">{t('Select one or more allowed rooms for each session. Leave empty to allow any suitable room.', 'اختر قاعة أو أكثر لكل جلسة. اتركها فارغة للسماح بأي قاعة مناسبة.')}</p>
        {lecturerSessions.map((session) => roomPicker(session, 'lecture', t(`Lecture ${session.slice(1)}`, `محاضرة ${session.slice(1)}`), lecturerSessions))}
        {sectionSessions.map((session) => {
          const [, section, group] = /^S(\d+)-G(\d+)$/.exec(session) ?? []
          return roomPicker(session, 'section', t(`Section ${section} · Group ${group}`, `سيكشن ${section} · مجموعة ${group}`), sectionSessions)
        })}
      </div>
      <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end"><Button variant="soft" onClick={onCancel}>{t('Cancel', 'إلغاء')}</Button><Button type="submit" disabled={busy}>{t('Save', 'حفظ')}</Button></div>
    </form>
  )
}

export default function Courses() {
  const { t, toast, courses, setCourses, cohorts, doctors, rooms, placements, setPlacements, academicTitles } = useApp()
  const [query, setQuery] = useState('')
  const [dept, setDept] = useState('')
  const [level, setLevel] = useState('')
  const [section, setSection] = useState('')
  // form: null (closed) | 'new' | a course being edited
  const [form, setForm] = useState(() => {
    const code = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('edit')
    return courses.find((course) => course.code === code) ?? null
  })
  const closeForm = () => {
    setForm(null)
    if (window.location.hash.includes('?')) window.history.replaceState(null, '', '#/courses')
  }
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)

  const cohortOf = (c) => cohorts.find((x) => x.id === c.cohortId)
  const depts = [...new Set(cohorts.map((c) => c.dept))]
  const levels = [...new Set(cohorts.map((c) => c.level))].sort((a, b) => a - b)

  const list = courses.filter((c) => {
    const co = cohortOf(c)
    return (
      (!dept || co?.dept === dept) &&
      (!level || co?.level === Number(level)) &&
      (!section || (section === 'yes') === c.sections > 0) &&
      `${c.code} ${c.en} ${c.ar} ${c.staff} ${Object.values(c.assignments ?? {}).map((person) => `${person.en} ${person.ar}`).join(' ')}`.toLowerCase().includes(query.toLowerCase())
    )
  })

  const allSessions = buildSessions(courses, cohorts)
  const progress = (c) => {
    const mine = allSessions.filter((s) => s.code === c.code)
    return [mine.filter((s) => placements[s.id]).length, mine.length]
  }
  const noStaff = courses.filter((c) => buildSessions([c], cohorts).some((session) => session.staff === '—'))

  const editing = form && form !== 'new' ? form : null

  const saveCourse = async (e, assignmentsBySuffix, roomsBySuffix) => {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.target))
    const code = data.code.trim().toUpperCase()
    if (courses.some((c) => c.code === code && c.code !== editing?.code)) {
      toast(t('Code already exists', 'الكود موجود بالفعل'), code)
      return
    }
    const lectures = Number(data.lectures)
    const sections = data.hasSection === 'yes' ? Number(data.sections) : 0
    if (lectures + sections < 1) {
      toast(t('Add at least one session', 'أضف جلسة واحدة على الأقل'), code)
      return
    }
    const selectedCohort = cohorts.find((cohort) => cohort.id === Number(data.cohortId))
    const validSuffixes = new Set([
      ...Array.from({ length: lectures }, (_, i) => `L${i + 1}`),
      ...Array.from({ length: sections }, (_, i) => Array.from({ length: selectedCohort?.groups ?? 0 }, (_, g) => `S${i + 1}-G${g + 1}`)).flat(),
    ])
    const assignments = Object.fromEntries(Object.entries(assignmentsBySuffix).filter(([suffix]) => validSuffixes.has(suffix)).map(([suffix, staffCode]) => [`${code}-${suffix}`, staffCode]))
    const fields = {
      code,
      en: data.en.trim(),
      ar: data.ar.trim(),
      cohortId: Number(data.cohortId),
      staff: '—',
      assignments,
      roomAssignments: Object.fromEntries(Object.entries(roomsBySuffix).filter(([suffix, ids]) => validSuffixes.has(suffix) && ids.length).map(([suffix, ids]) => [`${code}-${suffix}`, ids])),
      lectures,
      sections,
    }
    setBusy(true)
    try {
      if (editing) {
        const saved = await api.put(`/courses/${enc(editing.code)}`, fields)
        // Session ids start with the course code, so a renamed course keeps its place on the timetable.
        if (saved.code !== editing.code) {
          const prefix = `${editing.code}-`
          setPlacements(
            Object.fromEntries(
              Object.entries(placements).map(([id, p]) => [id.startsWith(prefix) ? `${saved.code}-${id.slice(prefix.length)}` : id, p]),
            ),
          )
        }
        setCourses(courses.map((c) => (c.code === editing.code ? saved : c)))
        toast(t('Course updated', 'تم تعديل المقرر'), saved.code)
      } else {
        const saved = await api.post('/courses', fields)
        setCourses([...courses, saved])
        toast(t('Course added', 'تمت إضافة المقرر'), saved.code)
      }
      closeForm()
    } catch (err) {
      toast(t('Could not save', 'تعذر الحفظ'), err.message)
    } finally {
      setBusy(false)
    }
  }

  const deleteCourse = async () => {
    const course = deleting
    try {
      await api.delete(`/courses/${enc(course.code)}`)
      setCourses(courses.filter((c) => c.code !== course.code))
      toast(t('Course deleted', 'تم حذف المقرر'), course.code)
    } catch (err) {
      toast(t('Could not delete', 'تعذر الحذف'), err.message)
    }
    setDeleting(null)
  }

  const sizeText = (co) => {
    const sizes = groupSizes(co)
    const min = Math.min(...sizes)
    const max = Math.max(...sizes)
    return min === max ? `${min}` : `${min}-${max}`
  }

  return (
    <>
      <PageHeader title={t('Courses', 'المقررات')} subtitle={t('Lectures for the whole cohort, sections for each group', 'المحاضرات لكل طلاب الفرقة، والسيكشن لكل مجموعة')}>
        <Button icon="add" disabled={cohorts.length === 0} onClick={() => setForm('new')}>{t('Create Course', 'إضافة مقرر')}</Button>
      </PageHeader>

      {cohorts.length === 0 && (
        <p className="rounded-xl bg-warning-soft p-3 text-warning">
          {t('Add a cohort first, then create its courses.', 'أضف فرقة وقسم الأول، وبعدين أضف مقرراتها.')} <a className="font-semibold underline" href="#/cohorts">{t('Cohorts', 'الفرق والأقسام')}</a>
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t('Registered Courses', 'إجمالي المواد')} value={courses.length} note={t(`In ${cohorts.length} cohorts`, `في ${cohorts.length} فرقة / قسم`)} />
        <Stat label={t('With Sections', 'مواد لها سيكشن')} value={courses.filter((c) => c.sections > 0).length} note={t(`of ${courses.length} courses`, `من ${courses.length} مادة`)} />
        <Stat
          danger={noStaff.length > 0}
          label={t('Unassigned', 'بدون دكتور')}
          value={String(noStaff.length).padStart(2, '0')}
          note={noStaff.length ? noStaff.slice(0, 3).map((c) => c.code).join(' • ') : t('All courses have staff', 'كل المواد لها دكتور')}
        />
        <Stat label={t('Weekly Sessions', 'الجلسات أسبوعياً')} value={allSessions.length} note={t(`${Object.keys(placements).length} scheduled`, `${Object.keys(placements).length} موزعة`)} />
      </div>

      <div className="flex flex-wrap gap-2">
        <input className={`${inputClass} min-w-52 flex-1`} placeholder={t('Code, name or doctor...', 'بالكود أو الاسم أو الدكتور...')} value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className={inputClass} value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">{t('All departments', 'كل الأقسام')}</option>
          {depts.map((d) => <option key={d}>{d}</option>)}
        </select>
        <select className={inputClass} value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="">{t('All levels', 'كل الفرق')}</option>
          {levels.map((l) => <option key={l} value={l}>{t(`Level ${l}`, `الفرقة ${l}`)}</option>)}
        </select>
        <select className={inputClass} value={section} onChange={(e) => setSection(e.target.value)}>
          <option value="">{t('Sections: any', 'السيكشن: الكل')}</option>
          <option value="yes">{t('With section', 'لها سيكشن')}</option>
          <option value="no">{t('No section', 'بدون سيكشن')}</option>
        </select>
      </div>

      <Table head={[t('Course', 'المقرر'), t('Cohort', 'الفرقة'), t('Staff', 'هيئة التدريس'), t('Sessions', 'الجلسات'), t('Scheduled', 'الجدولة'), '']}>
        {list.map((c) => {
          const co = cohortOf(c)
          const [done, total] = progress(c)
          return (
            <tr key={c.code}>
              <td>
                <div className="font-semibold">{c.code}</div>
                <div className="text-xs text-muted">{t(c.en, c.ar)}</div>
              </td>
              <td>
                {co ? <>{co.dept} • L{co.level}<div className="text-xs text-muted">{co.students} {t('students', 'طالب')}</div></> : <Badge tone="danger">{t('No cohort', 'بدون فرقة')}</Badge>}
              </td>
              <td>{c.assignmentMode ? <div className="space-y-1">{['lecture', 'section'].map((kind) => {
                const people = [...new Map(Object.values(c.assignments ?? {}).filter((person) => person.role === kind).map((person) => [person.code, person])).values()]
                return <div key={kind}><span className="text-[11px] text-muted">{kind === 'lecture' ? t('Lecturers', 'المحاضرون') : t('Teaching assistants', 'المعيدون')}: </span>{people.length ? people.map((person) => t(person.en, person.ar)).join(' • ') : '—'}</div>
              })}</div> : c.staff}</td>
              <td>
                {c.lectures > 0 && <div>{t(`${c.lectures}x Lecture`, `${c.lectures} محاضرة`)}{co && <span className="text-xs text-muted"> • {t(`all ${co.students}`, `كل ${co.students}`)}</span>}</div>}
                {c.sections > 0 && co && (
                  <div>
                    {t(`${c.sections}x Section`, `${c.sections} سيكشن`)}
                    <span className="text-xs text-muted"> • {t(`${co.groups} groups of ${sizeText(co)}`, `${co.groups} مجموعات × ${sizeText(co)} طالب`)}</span>
                  </div>
                )}
                {c.sections === 0 && <div className="mt-1"><Badge>{t('No section', 'بدون سيكشن')}</Badge></div>}
              </td>
              <td><Badge tone={total > 0 && done === total ? 'success' : 'warning'}>{done}/{total}</Badge></td>
              <td>
                <div className="flex gap-0.5">
                  <IconButton icon="edit" label={t('Edit', 'تعديل')} onClick={() => setForm(c)} />
                  <IconButton icon="delete" label={t('Delete', 'حذف')} tone="text-danger" onClick={() => setDeleting(c)} />
                </div>
              </td>
            </tr>
          )
        })}
      </Table>
      {courses.length === 0 && <p className="text-xs text-muted">{t('No courses in the database yet.', 'لا توجد مقررات في قاعدة البيانات بعد.')}</p>}

      {form && (
        <Modal title={editing ? t('Edit Course', 'تعديل المقرر') : t('Create Course', 'إضافة مقرر')} onClose={closeForm}>
          <CourseForm editing={editing} cohorts={cohorts} doctors={doctors} rooms={rooms} academicTitles={academicTitles} busy={busy} onSubmit={saveCourse} onCancel={closeForm} t={t} />
        </Modal>
      )}

      {deleting && (
        <ConfirmModal
          title={t('Delete course?', 'حذف المقرر؟')}
          message={t(`${deleting.code} • ${deleting.en} will be removed from the list.`, `سيتم حذف ${deleting.code} • ${deleting.ar} من القائمة.`)}
          confirmLabel={t('Delete', 'حذف')}
          cancelLabel={t('Cancel', 'إلغاء')}
          onConfirm={deleteCourse}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  )
}
