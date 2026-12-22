import { useState } from 'react'
import { api, enc } from '../api'
import { Badge, Button, ConfirmModal, IconButton, Modal, PageHeader, Progress, Stat, Table, inputClass } from '../components/ui'
import { useApp } from '../context'

const BASE_DEPTS = ['CS', 'AI', 'Networks', 'Math', 'SE']
const DAYS_OFF = [
  ['—', '—', '—'],
  ['Saturday', 'Saturday', 'السبت'],
  ['Sunday', 'Sunday', 'الأحد'],
  ['Monday', 'Monday', 'الإثنين'],
  ['Tuesday', 'Tuesday', 'الثلاثاء'],
  ['Wednesday', 'Wednesday', 'الأربعاء'],
  ['Thursday', 'Thursday', 'الخميس'],
]

const labelClass = 'flex flex-col gap-1 text-xs font-semibold'

// A doctor is near the cap when the weekly load reaches 90% of the maximum.
const nearCap = (d) => d.max > 0 && d.load / d.max >= 0.9

export default function Doctors() {
  const { t, toast, doctors, setDoctors, academicTitles } = useApp()
  const titleName = (code) => { const title = academicTitles.find((x) => x.code === code); return title ? t(title.en, title.ar) : code }
  const [query, setQuery] = useState('')
  const [dept, setDept] = useState('')
  const [selected, setSelected] = useState(null)
  // form: null (closed) | 'new' | a doctor being edited
  const [form, setForm] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)

  // the fixed departments plus any department that already exists in the database
  const depts = [...new Set([...BASE_DEPTS, ...doctors.map((d) => d.dept)])]

  const list = doctors.filter(
    (d) => (!dept || d.dept === dept) && `${d.en} ${d.ar} ${d.id} ${d.courses}`.toLowerCase().includes(query.toLowerCase()),
  )

  const editing = form && form !== 'new' ? form : null

  const filedCount = doctors.filter((d) => d.filed).length
  const avgLoad = doctors.length ? doctors.reduce((sum, d) => sum + d.load, 0) / doctors.length : 0
  const overloaded = doctors.filter(nearCap).length

  const saveDoctor = async (e) => {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.target))
    const fields = {
      en: data.en.trim(),
      ar: data.ar.trim(),
      email: data.email.trim(),
      title: data.title,
      dept: data.dept,
      courses: data.courses.trim(),
      max: Number(data.max),
      off: data.off,
    }
    setBusy(true)
    try {
      if (editing) {
        const saved = await api.put(`/doctors/${enc(editing.id)}`, fields)
        setDoctors(doctors.map((d) => (d.id === saved.id ? saved : d)))
        toast(t('Doctor updated', 'تم تعديل البيانات'), saved.en)
      } else {
        const saved = await api.post('/doctors', fields)
        setDoctors([...doctors, saved])
        toast(t('Doctor added', 'تمت الإضافة'), saved.en)
      }
      setForm(null)
    } catch (err) {
      toast(t('Could not save', 'تعذر الحفظ'), err.message)
    } finally {
      setBusy(false)
    }
  }

  const deleteDoctor = async () => {
    const doctor = deleting
    try {
      await api.delete(`/doctors/${enc(doctor.id)}`)
      setDoctors(doctors.filter((d) => d.id !== doctor.id))
      toast(t('Doctor deleted', 'تم الحذف'), doctor.en)
    } catch (err) {
      toast(t('Could not delete', 'تعذر الحذف'), err.message)
    }
    setDeleting(null)
  }

  const exportCsv = () => {
    const rows = [['ID', 'Name', 'Department', 'Courses', 'Load'], ...list.map((d) => [d.id, d.en, d.dept, d.courses, d.load])]
    const csv = rows.map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'doctors.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <PageHeader title={t('Doctors & Faculty Management', 'إدارة أعضاء هيئة التدريس')} subtitle={t('Teaching loads and availability status', 'الأنصبة الأكاديمية وحالة الإتاحة')}>
        <Button variant="soft" icon="download" onClick={exportCsv}>{t('Export CSV', 'تصدير CSV')}</Button>
        <Button icon="person_add" onClick={() => setForm('new')}>{t('Add New Doctor', 'إضافة دكتور')}</Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t('Total Faculty', 'الكادر الكلي')} value={doctors.length} note={t('Doctors and assistants', 'دكاترة ومعيدين')} />
        <Stat label={t('Avg Teaching Load', 'متوسط النصاب')} value={avgLoad.toFixed(1)} note={t('Hours per week', 'ساعة أسبوعياً')} />
        <Stat
          label={t('Availability Filed', 'الإتاحة المسجلة')}
          value={doctors.length ? `${Math.round((filedCount / doctors.length) * 100)}%` : '—'}
          note={t(`${doctors.length - filedCount} forms pending`, `${doctors.length - filedCount} نماذج في الانتظار`)}
        />
        <Stat label={t('Overload Risks', 'خطر تجاوز النصاب')} value={overloaded} note={t('Over 90% of their cap', 'أكثر من 90% من الحد الأقصى')} />
      </div>

      <div className="flex flex-wrap gap-2">
        <input className={`${inputClass} min-w-52 flex-1`} placeholder={t('Search name, ID or course...', 'ابحث بالاسم أو الكود أو المادة...')} value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className={inputClass} value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">{t('All departments', 'كل الأقسام')}</option>
          {depts.map((d) => <option key={d}>{d}</option>)}
        </select>
      </div>

      <Table head={[t('Doctor', 'الاسم'), t('Courses', 'المقررات'), t('Weekly load', 'النصاب'), t('Day off', 'يوم الراحة'), t('Status', 'الحالة'), '']}>
        {list.map((d) => (
          <tr key={d.id}>
            <td>
              <div className="font-semibold">{t(d.en, d.ar)}</div>
              <div className="text-[11px] text-muted">{titleName(d.title)} • {d.dept} • #{d.id}</div>
            </td>
            <td>{d.courses}</td>
            <td className="w-40">
              <div className="mb-1 text-xs">{d.load} / {d.max} {t('hrs', 'ساعة')}</div>
              <Progress value={Math.min((d.load / d.max) * 100, 100)} color={nearCap(d) ? 'bg-danger' : 'bg-secondary'} />
            </td>
            <td>{d.off}</td>
            <td>
              <div className="flex flex-col items-start gap-1">
                <Badge tone={nearCap(d) ? 'warning' : 'success'}>{nearCap(d) ? t('Near cap', 'قرب الحد') : t('Optimal', 'مثالي')}</Badge>
                <Badge tone={d.filed ? 'info' : 'neutral'}>{d.filed ? t('Availability filed', 'سجّل الإتاحة') : t('No availability', 'لم يسجّل الإتاحة')}</Badge>
              </div>
            </td>
            <td>
              <div className="flex gap-0.5">
                <IconButton icon="visibility" label={t('View', 'عرض')} onClick={() => setSelected(d)} />
                <IconButton icon="edit" label={t('Edit', 'تعديل')} onClick={() => setForm(d)} />
                <IconButton icon="delete" label={t('Delete', 'حذف')} tone="text-danger" onClick={() => setDeleting(d)} />
              </div>
            </td>
          </tr>
        ))}
      </Table>
      <p className="text-xs text-muted">
        {doctors.length === 0
          ? t('No doctors in the database yet. Add the first one.', 'لا يوجد دكاترة في قاعدة البيانات بعد. أضف أول دكتور.')
          : t(`Showing ${list.length} of ${doctors.length} doctors`, `عرض ${list.length} من ${doctors.length} دكتور`)}
      </p>

      {selected && (
        <Modal title={t(selected.en, selected.ar)} onClose={() => setSelected(null)}>
          <p className="text-muted">{titleName(selected.title)} • {selected.dept} • #{selected.id}</p>
          <p className="my-2 break-all">{selected.email}</p>
          <p className="mb-4">{selected.courses}</p>
          <div className="flex flex-wrap gap-2 max-sm:[&>*]:flex-1">
            <Button icon="calendar_month" onClick={() => (window.location.hash = '#/timetable')}>{t('Timetable', 'الجدول')}</Button>
            <Button variant="soft" icon="edit_calendar" onClick={() => (window.location.hash = '#/availability')}>{t('Availability', 'الإتاحة')}</Button>
            <Button variant="outline" icon="edit" onClick={() => { setForm(selected); setSelected(null) }}>{t('Edit', 'تعديل')}</Button>
            <Button variant="danger" icon="delete" onClick={() => { setDeleting(selected); setSelected(null) }}>{t('Delete', 'حذف')}</Button>
          </div>
        </Modal>
      )}

      {form && (
        <Modal title={editing ? t('Edit Doctor', 'تعديل بيانات الدكتور') : t('Add New Doctor', 'إضافة دكتور')} onClose={() => setForm(null)}>
          <form className="grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={saveDoctor}>
            <label className={labelClass}>
              {t('Full name (English)', 'الاسم (إنجليزي)')}
              <input required name="en" defaultValue={editing?.en} className={inputClass} />
            </label>
            <label className={labelClass}>
              {t('Full name (Arabic)', 'الاسم (عربي)')}
              <input required name="ar" dir="rtl" defaultValue={editing?.ar} className={inputClass} />
            </label>
            <label className={`${labelClass} sm:col-span-2`}>
              {t('Email', 'البريد الإلكتروني')}
              <input required name="email" type="email" defaultValue={editing?.email} className={inputClass} />
            </label>
            <label className={labelClass}>
              {t('Title', 'الدرجة العلمية')}
              <select name="title" defaultValue={editing?.title} className={inputClass}>
                {academicTitles.map((v) => <option key={v.code} value={v.code}>{t(v.en, v.ar)}</option>)}
              </select>
            </label>
            <label className={labelClass}>
              {t('Department', 'القسم')}
              <select name="dept" defaultValue={editing?.dept} className={inputClass}>
                {depts.map((v) => <option key={v}>{v}</option>)}
              </select>
            </label>
            <label className={labelClass}>
              {t('Max weekly hours', 'أقصى نصاب أسبوعي')}
              <input required name="max" type="number" inputMode="numeric" min="1" max="40" defaultValue={editing?.max ?? 16} className={inputClass} />
            </label>
            <label className={labelClass}>
              {t('Day off', 'يوم الراحة')}
              <select name="off" defaultValue={editing?.off ?? '—'} className={inputClass}>
                {DAYS_OFF.map(([value, en, ar]) => <option key={value} value={value}>{t(en, ar)}</option>)}
              </select>
            </label>
            <label className={`${labelClass} sm:col-span-2`}>
              {t('Courses', 'المقررات')}
              <input name="courses" defaultValue={editing && editing.courses !== '—' ? editing.courses : ''} className={inputClass} placeholder="CS301, CS405" />
            </label>
            <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end">
              <Button variant="soft" onClick={() => setForm(null)}>{t('Cancel', 'إلغاء')}</Button>
              <Button type="submit" disabled={busy}>{t('Save', 'حفظ')}</Button>
            </div>
          </form>
        </Modal>
      )}

      {deleting && (
        <ConfirmModal
          title={t('Delete doctor?', 'حذف الدكتور؟')}
          message={t(`"${deleting.en}" and the saved availability will be removed.`, `سيتم حذف "${deleting.ar}" والإتاحة المسجلة له.`)}
          confirmLabel={t('Delete', 'حذف')}
          cancelLabel={t('Cancel', 'إلغاء')}
          onConfirm={deleteDoctor}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  )
}
