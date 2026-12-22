import { useState } from 'react'
import { api } from '../api'
import { Badge, Button, Card, ConfirmModal, IconButton, Modal, PageHeader, Stat, inputClass } from '../components/ui'
import { useApp } from '../context'
import { groupSizes } from '../data'

const labelClass = 'flex flex-col gap-1 text-xs font-semibold'

// Shows how the students are split before saving: "6 groups of 30" or "4 groups of 27-28".
function sizeHint(students, groups, t) {
  if (!(students > 0) || !(groups > 0)) return ''
  if (groups > students) return t('Groups cannot be more than students.', 'عدد المجموعات أكبر من عدد الطلاب.')
  const sizes = groupSizes({ students, groups })
  const min = Math.min(...sizes)
  const max = Math.max(...sizes)
  const range = min === max ? `${min}` : `${min}-${max}`
  return t(`${groups} groups of ${range} students each`, `${groups} مجموعات، في كل مجموعة ${range} طالب`)
}

function CohortForm({ editing, departments, busy, onSubmit, onCancel, t }) {
  const [students, setStudents] = useState(editing?.students ?? '')
  const [groups, setGroups] = useState(editing?.groups ?? 1)

  return (
    <form className="grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={onSubmit}>
      <label className={labelClass}>
        {t('Level (فرقة)', 'الفرقة')}
        <input required name="level" type="number" inputMode="numeric" min="1" max="7" defaultValue={editing?.level ?? 1} className={inputClass} />
      </label>
      <label className={labelClass}>
        {t('Department', 'القسم')}
        <select required name="dept" defaultValue={editing?.dept ?? ''} className={inputClass}>
          <option value="">{t('Choose department', 'اختر القسم')}</option>
          {departments.map((d) => <option key={d.code} value={d.code}>{t(d.en, d.ar)} · {d.code}</option>)}
        </select>
      </label>
      <label className={labelClass}>
        {t('Students in this department', 'عدد طلاب القسم في الفرقة')}
        <input required name="students" type="number" inputMode="numeric" min="1" value={students} onChange={(e) => setStudents(e.target.value)} className={inputClass} />
      </label>
      <label className={labelClass}>
        {t('Section groups', 'عدد مجموعات السيكشن')}
        <input required name="groups" type="number" inputMode="numeric" min="1" max="30" value={groups} onChange={(e) => setGroups(e.target.value)} className={inputClass} />
      </label>
      <p className="m-0 min-h-5 text-xs text-secondary sm:col-span-2">{sizeHint(Number(students), Number(groups), t)}</p>
      <p className="m-0 text-xs text-muted sm:col-span-2">
        {t('Lectures gather all the students together. Each section is held once per group, with only that group.', 'المحاضرة بتجمع كل الطلاب، والسيكشن بيتعمل لكل مجموعة لوحدها بعدد طلابها بس.')}
      </p>
      <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end">
        <Button variant="soft" onClick={onCancel}>{t('Cancel', 'إلغاء')}</Button>
        <Button type="submit" disabled={busy}>{t('Save', 'حفظ')}</Button>
      </div>
    </form>
  )
}

export default function Cohorts() {
  const { t, toast, cohorts, setCohorts, courses, departments } = useApp()
  // form: null (closed) | 'new' | a cohort being edited
  const [form, setForm] = useState(() => {
    const id = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('edit')
    return cohorts.find((cohort) => String(cohort.id) === id) ?? null
  })
  const closeForm = () => {
    setForm(null)
    if (window.location.hash.includes('?')) window.history.replaceState(null, '', '#/cohorts')
  }
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)

  const editing = form && form !== 'new' ? form : null
  const levels = [...new Set(cohorts.map((c) => c.level))].sort((a, b) => a - b)
  const totalStudents = cohorts.reduce((sum, c) => sum + c.students, 0)
  const totalGroups = cohorts.reduce((sum, c) => sum + c.groups, 0)
  const coursesOf = (c) => courses.filter((x) => x.cohortId === c.id).length
  const label = (c) => `${t('Level', 'الفرقة')} ${c.level} • ${c.dept}`

  const saveCohort = async (e) => {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.target))
    const fields = { level: Number(data.level), dept: data.dept.trim(), students: Number(data.students), groups: Number(data.groups) }
    if (fields.groups > fields.students) {
      toast(t('Too many groups', 'عدد المجموعات كبير'), sizeHint(fields.students, fields.groups, t))
      return
    }
    if (cohorts.some((c) => c.id !== editing?.id && c.level === fields.level && c.dept.toLowerCase() === fields.dept.toLowerCase())) {
      toast(t('Already exists', 'موجودة بالفعل'), label(fields))
      return
    }
    setBusy(true)
    try {
      if (editing) {
        const saved = await api.put(`/cohorts/${editing.id}`, fields)
        setCohorts(cohorts.map((c) => (c.id === saved.id ? saved : c)))
        toast(t('Cohort updated', 'تم التعديل'), label(saved))
      } else {
        const saved = await api.post('/cohorts', fields)
        setCohorts([...cohorts, saved])
        toast(t('Cohort added', 'تمت الإضافة'), label(saved))
      }
      closeForm()
    } catch (err) {
      toast(t('Could not save', 'تعذر الحفظ'), err.message)
    } finally {
      setBusy(false)
    }
  }

  const askDelete = (c) => {
    const n = coursesOf(c)
    if (n > 0) {
      toast(t('Cannot delete yet', 'لا يمكن الحذف الآن'), t(`${n} course(s) belong to it. Delete or move them first.`, `يوجد ${n} مقرر تابع لها. احذفها أو انقلها أولاً.`))
      return
    }
    setDeleting(c)
  }

  const deleteCohort = async () => {
    const cohort = deleting
    try {
      await api.delete(`/cohorts/${cohort.id}`)
      setCohorts(cohorts.filter((c) => c.id !== cohort.id))
      toast(t('Cohort deleted', 'تم الحذف'), label(cohort))
    } catch (err) {
      toast(t('Could not delete', 'تعذر الحذف'), err.message)
    }
    setDeleting(null)
  }

  return (
    <>
      <PageHeader
        title={t('Cohorts & Sections', 'الفرق والسكاشن')}
        subtitle={t('A lecture gathers the whole department cohort. A section splits it into groups.', 'المحاضرة بتجمع كل طلاب القسم في الفرقة، والسيكشن بيقسمهم مجموعات.')}
      >
        <Button icon="add" onClick={() => setForm('new')}>{t('Add Cohort / Department', 'إضافة فرقة / قسم')}</Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t('Levels', 'الفرق')} value={levels.length} note={t('Active levels', 'فرق مفعلة')} />
        <Stat label={t('Department cohorts', 'الفرق حسب القسم')} value={cohorts.length} note={t('Department and level pairs', 'كل قسم داخل فرقة')} />
        <Stat label={t('Students', 'الطلاب')} value={totalStudents.toLocaleString('en-US')} note={t('Across all cohorts', 'في كل الفرق')} />
        <Stat label={t('Section groups', 'مجموعات السيكشن')} value={totalGroups} note={t('Total groups', 'إجمالي المجموعات')} />
      </div>

      {levels.length === 0 && <Card className="py-10! text-center text-muted">{t('No cohorts yet. Add the first one.', 'لا توجد فرق بعد. أضف أول فرقة.')}</Card>}

      {levels.map((level) => (
        <section key={level} className="space-y-3">
          <h2 className="m-0 text-lg font-bold text-primary">
            {t(`Level ${level}`, `الفرقة ${level}`)}
            <span className="ms-2 text-xs font-normal text-muted">{cohorts.filter((c) => c.level === level).reduce((s, c) => s + c.students, 0)} {t('students', 'طالب')}</span>
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
            {cohorts.filter((c) => c.level === level).map((c) => (
              <Card key={c.id} className="min-w-0 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="m-0 font-bold text-primary">{c.dept}</h3>
                    <div className="text-xs text-muted">{t(`Level ${c.level}`, `الفرقة ${c.level}`)}</div>
                  </div>
                  <Badge tone="info">{coursesOf(c)} {t('courses', 'مقرر')}</Badge>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-low p-3">
                    <div className="text-xs text-muted">{t('Lecture (everyone)', 'المحاضرة (الكل)')}</div>
                    <div className="text-xl font-bold">{c.students}</div>
                  </div>
                  <div className="rounded-xl bg-ai-soft p-3">
                    <div className="text-xs text-muted">{t('Section groups', 'مجموعات السيكشن')}</div>
                    <div className="text-xl font-bold">{c.groups}</div>
                  </div>
                </div>
                <div className="text-xs text-muted">{sizeHint(c.students, c.groups, t)}</div>
                <div className="-mb-1 flex justify-end gap-1 border-t border-line pt-2">
                  <IconButton icon="edit" label={t('Edit', 'تعديل')} onClick={() => setForm(c)} />
                  <IconButton icon="delete" label={t('Delete', 'حذف')} tone="text-danger" onClick={() => askDelete(c)} />
                </div>
              </Card>
            ))}
          </div>
        </section>
      ))}

      {form && (
        <Modal title={editing ? t('Edit Cohort', 'تعديل الفرقة / القسم') : t('Add Cohort / Department', 'إضافة فرقة / قسم')} onClose={closeForm}>
          <CohortForm editing={editing} departments={departments} busy={busy} onSubmit={saveCohort} onCancel={closeForm} t={t} />
        </Modal>
      )}

      {deleting && (
        <ConfirmModal
          title={t('Delete cohort?', 'حذف الفرقة / القسم؟')}
          message={t(`Level ${deleting.level} • ${deleting.dept} (${deleting.students} students) will be removed.`, `سيتم حذف الفرقة ${deleting.level} • ${deleting.dept} (${deleting.students} طالب).`)}
          confirmLabel={t('Delete', 'حذف')}
          cancelLabel={t('Cancel', 'إلغاء')}
          onConfirm={deleteCohort}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  )
}
