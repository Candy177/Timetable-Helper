import { useState } from 'react'
import { Badge, Button, ConfirmModal, IconButton, Modal, PageHeader, Stat, Table, inputClass } from '../components/ui'
import { useApp } from '../context'
import { buildSessions, groupSizes } from '../data'

const labelClass = 'flex flex-col gap-1 text-xs font-semibold'

function CourseForm({ editing, cohorts, onSubmit, onCancel, t }) {
  const [hasSection, setHasSection] = useState(editing ? editing.sections > 0 : false)

  return (
    <form className="grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={onSubmit}>
      <label className={labelClass}>
        {t('Course code', 'كود المقرر')}
        <input required name="code" defaultValue={editing?.code} className={inputClass} placeholder="CS101" />
      </label>
      <label className={labelClass}>
        {t('Cohort (level • department)', 'الفرقة • القسم')}
        <select required name="cohortId" defaultValue={editing?.cohortId ?? cohorts[0]?.id} className={inputClass}>
          {cohorts.map((c) => (
            <option key={c.id} value={c.id}>{t(`Level ${c.level}`, `الفرقة ${c.level}`)} • {c.dept} ({c.students})</option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        {t('Name (English)', 'الاسم (إنجليزي)')}
        <input required name="en" defaultValue={editing?.en} className={inputClass} />
      </label>
      <label className={labelClass}>
        {t('Name (Arabic)', 'الاسم (عربي)')}
        <input name="ar" dir="rtl" defaultValue={editing?.ar} className={inputClass} />
      </label>

      <label className={labelClass}>
        {t('Lectures per week (whole cohort)', 'محاضرات أسبوعياً (لكل الطلاب)')}
        <input required name="lectures" type="number" inputMode="numeric" min="0" max="6" defaultValue={editing?.lectures ?? 1} className={inputClass} />
      </label>
      <label className={labelClass}>
        {t('Has a section?', 'هل للمادة سيكشن؟')}
        <select name="hasSection" value={hasSection ? 'yes' : 'no'} onChange={(e) => setHasSection(e.target.value === 'yes')} className={inputClass}>
          <option value="no">{t('No section', 'بدون سيكشن')}</option>
          <option value="yes">{t('Yes, has a section', 'نعم، لها سيكشن')}</option>
        </select>
      </label>
      {hasSection && (
        <label className={`${labelClass} sm:col-span-2`}>
          {t('Sections per week (for each group)', 'سيكشن أسبوعياً (لكل مجموعة)')}
          <input required name="sections" type="number" inputMode="numeric" min="1" max="6" defaultValue={editing?.sections || 1} className={inputClass} />
        </label>
      )}

      <label className={`${labelClass} sm:col-span-2`}>
        {t('Staff: lecturer first, then teaching assistants, separated by •', 'هيئة التدريس: المحاضر أولاً ثم المعيدين، يفصل بينهم •')}
        <input name="staff" defaultValue={editing && editing.staff !== '—' ? editing.staff : ''} className={inputClass} placeholder="Dr. Ahmed Hassan • Eng. Dina Fathy" />
      </label>
      <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end">
        <Button variant="soft" onClick={onCancel}>{t('Cancel', 'إلغاء')}</Button>
        <Button type="submit">{t('Save', 'حفظ')}</Button>
      </div>
    </form>
  )
}

export default function Courses() {
  const { t, toast, courses, setCourses, cohorts, placements } = useApp()
  const [query, setQuery] = useState('')
  const [dept, setDept] = useState('')
  const [level, setLevel] = useState('')
  const [section, setSection] = useState('')
  // form: null (closed) | 'new' | a course being edited
  const [form, setForm] = useState(null)
  const [deleting, setDeleting] = useState(null)

  const cohortOf = (c) => cohorts.find((x) => x.id === c.cohortId)
  const depts = [...new Set(cohorts.map((c) => c.dept))]
  const levels = [...new Set(cohorts.map((c) => c.level))].sort((a, b) => a - b)

  const list = courses.filter((c) => {
    const co = cohortOf(c)
    return (
      (!dept || co?.dept === dept) &&
      (!level || co?.level === Number(level)) &&
      (!section || (section === 'yes') === c.sections > 0) &&
      `${c.code} ${c.en} ${c.ar} ${c.staff}`.toLowerCase().includes(query.toLowerCase())
    )
  })

  const allSessions = buildSessions(courses, cohorts)
  const progress = (c) => {
    const mine = allSessions.filter((s) => s.code === c.code)
    return [mine.filter((s) => placements[s.id]).length, mine.length]
  }

  const editing = form && form !== 'new' ? form : null

  const saveCourse = (e) => {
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
    const en = data.en.trim()
    const fields = { code, en, ar: data.ar.trim() || en, cohortId: data.cohortId, staff: data.staff.trim() || '—', lectures, sections }
    if (editing) {
      setCourses(courses.map((c) => (c.code === editing.code ? { ...c, ...fields } : c)))
      toast(t('Course updated', 'تم تعديل المقرر'), code)
    } else {
      setCourses([...courses, fields])
      toast(t('Course added', 'تمت إضافة المقرر'), code)
    }
    setForm(null)
  }

  const deleteCourse = () => {
    setCourses(courses.filter((c) => c.code !== deleting.code))
    toast(t('Course deleted', 'تم حذف المقرر'), deleting.code)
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
        <Stat label={t('Registered Courses', 'إجمالي المواد')} value={381 + courses.length} note={t('344 core • 42 electives', '344 إجباري • 42 اختياري')} />
        <Stat label={t('With Sections', 'مواد لها سيكشن')} value={courses.filter((c) => c.sections > 0).length} note={t(`of ${courses.length} listed`, `من ${courses.length} مادة معروضة`)} />
        <Stat danger label={t('Unassigned', 'بدون دكتور')} value="02" note="IS402 & AI309" />
        <Stat label={t('Credit Load', 'الساعات المعتمدة')} value="1,140" note={t('Hours per week', 'ساعة أسبوعياً')} />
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
              <td>{c.staff}</td>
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

      {form && (
        <Modal title={editing ? t('Edit Course', 'تعديل المقرر') : t('Create Course', 'إضافة مقرر')} onClose={() => setForm(null)}>
          <CourseForm editing={editing} cohorts={cohorts} onSubmit={saveCourse} onCancel={() => setForm(null)} t={t} />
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
