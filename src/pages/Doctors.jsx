import { useState } from 'react'
import { Badge, Button, ConfirmModal, IconButton, Modal, PageHeader, Progress, Stat, Table, inputClass } from '../components/ui'
import { useApp } from '../context'

const INITIAL = [
  { id: 'FAC-4091', en: 'Dr. Ahmed Hassan', ar: 'د. أحمد حسن', title: 'Assoc. Professor', dept: 'CS', email: 'ahmed.hassan@science.edu.eg', courses: 'CS301 DB, CS405 Distr.', load: 12, max: 16, off: 'Thursday' },
  { id: 'FAC-4108', en: 'Dr. Sara Mohamed', ar: 'د. سارة محمد', title: 'Lecturer', dept: 'AI', email: 'sara.mohamed@science.edu.eg', courses: 'AI201 ML, AI402 Vision', load: 10, max: 14, off: 'Tuesday' },
  { id: 'FAC-1002', en: 'Prof. Mohamed Ali', ar: 'أ.د. محمد علي', title: 'Professor', dept: 'Networks', email: 'mohamed.ali@science.edu.eg', courses: 'NET304, NET410, CS101', load: 15.5, max: 16, off: 'Sunday' },
  { id: 'FAC-3312', en: 'Dr. Mona Zaki', ar: 'د. منى زكي', title: 'Lecturer', dept: 'Math', email: 'mona.zaki@science.edu.eg', courses: 'MTH202, MTH101', load: 12, max: 16, off: 'Wednesday' },
  { id: 'FAC-5011', en: 'Dr. Tarek Omar', ar: 'د. طارق عمر', title: 'Assist. Professor', dept: 'SE', email: 'tarek.omar@science.edu.eg', courses: 'SE302, SE401', load: 14, max: 16, off: 'Monday' },
  { id: 'FAC-7210', en: 'Eng. Dina Fathy', ar: 'م. دينا فتحي', title: 'Teaching Assistant', dept: 'CS', email: 'dina.fathy@science.edu.eg', courses: 'CS301 Lab (G1-G3)', load: 12, max: 18, off: '—' },
]

const DEPTS = ['CS', 'AI', 'Networks', 'Math', 'SE']
const TITLES = ['Professor', 'Assoc. Professor', 'Assist. Professor', 'Lecturer', 'Teaching Assistant']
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

export default function Doctors() {
  const { t, toast } = useApp()
  const [doctors, setDoctors] = useState(INITIAL)
  const [query, setQuery] = useState('')
  const [dept, setDept] = useState('')
  const [selected, setSelected] = useState(null)
  // form: null (closed) | 'new' | a doctor being edited
  const [form, setForm] = useState(null)
  const [deleting, setDeleting] = useState(null)

  const list = doctors.filter(
    (d) => (!dept || d.dept === dept) && `${d.en} ${d.ar} ${d.id} ${d.courses}`.toLowerCase().includes(query.toLowerCase()),
  )

  const editing = form && form !== 'new' ? form : null

  const saveDoctor = (e) => {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.target))
    const en = data.en.trim()
    const fields = {
      en,
      ar: data.ar.trim() || en,
      email: data.email.trim(),
      title: data.title,
      dept: data.dept,
      courses: data.courses.trim() || '—',
      max: Number(data.max),
      off: data.off,
    }
    if (editing) {
      setDoctors(doctors.map((d) => (d.id === editing.id ? { ...d, ...fields } : d)))
      toast(t('Doctor updated', 'تم تعديل البيانات'), en)
    } else {
      setDoctors([...doctors, { ...fields, id: `FAC-${Date.now().toString().slice(-4)}`, load: 0 }])
      toast(t('Doctor added', 'تمت الإضافة'), en)
    }
    setForm(null)
  }

  const deleteDoctor = () => {
    setDoctors(doctors.filter((d) => d.id !== deleting.id))
    toast(t('Doctor deleted', 'تم الحذف'), deleting.en)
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
        <Stat label={t('Total Faculty', 'الكادر الكلي')} value={136 + doctors.length} note={t('138 active on campus', '138 على رأس العمل')} />
        <Stat label={t('Avg Teaching Load', 'متوسط النصاب')} value="13.4" note={t('Hours per week', 'ساعة أسبوعياً')} />
        <Stat label={t('Availability Filed', 'الإتاحة المسجلة')} value="98%" note={t('3 forms pending', '3 نماذج في الانتظار')} />
        <Stat label={t('Overload Risks', 'خطر تجاوز النصاب')} value="3" note={t('More than 15 hrs', 'أكثر من 15 ساعة')} />
      </div>

      <div className="flex flex-wrap gap-2">
        <input className={`${inputClass} min-w-52 flex-1`} placeholder={t('Search name, ID or course...', 'ابحث بالاسم أو الكود أو المادة...')} value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className={inputClass} value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">{t('All departments', 'كل الأقسام')}</option>
          {DEPTS.map((d) => <option key={d}>{d}</option>)}
        </select>
      </div>

      <Table head={[t('Doctor', 'الاسم'), t('Courses', 'المقررات'), t('Weekly load', 'النصاب'), t('Day off', 'يوم الراحة'), t('Status', 'الحالة'), '']}>
        {list.map((d) => (
          <tr key={d.id}>
            <td>
              <div className="font-semibold">{t(d.en, d.ar)}</div>
              <div className="text-[11px] text-muted">{d.title} • {d.dept} • #{d.id}</div>
            </td>
            <td>{d.courses}</td>
            <td className="w-40">
              <div className="mb-1 text-xs">{d.load} / {d.max} {t('hrs', 'ساعة')}</div>
              <Progress value={Math.min((d.load / d.max) * 100, 100)} color={d.load >= 15 ? 'bg-danger' : 'bg-secondary'} />
            </td>
            <td>{d.off}</td>
            <td>
              <Badge tone={d.load >= 15 ? 'warning' : 'success'}>{d.load >= 15 ? t('Near cap', 'قرب الحد') : t('Optimal', 'مثالي')}</Badge>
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
      <p className="text-xs text-muted">{t(`Showing ${list.length} sample records`, `عرض ${list.length} سجلات تجريبية`)}</p>

      {selected && (
        <Modal title={t(selected.en, selected.ar)} onClose={() => setSelected(null)}>
          <p className="text-muted">{selected.title} • {selected.dept} • #{selected.id}</p>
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
              <input name="ar" dir="rtl" defaultValue={editing?.ar} className={inputClass} />
            </label>
            <label className={`${labelClass} sm:col-span-2`}>
              {t('Email', 'البريد الإلكتروني')}
              <input required name="email" type="email" defaultValue={editing?.email} className={inputClass} />
            </label>
            <label className={labelClass}>
              {t('Title', 'الدرجة العلمية')}
              <select name="title" defaultValue={editing?.title} className={inputClass}>
                {TITLES.map((v) => <option key={v}>{v}</option>)}
              </select>
            </label>
            <label className={labelClass}>
              {t('Department', 'القسم')}
              <select name="dept" defaultValue={editing?.dept} className={inputClass}>
                {DEPTS.map((v) => <option key={v}>{v}</option>)}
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
              <Button type="submit">{t('Save', 'حفظ')}</Button>
            </div>
          </form>
        </Modal>
      )}

      {deleting && (
        <ConfirmModal
          title={t('Delete doctor?', 'حذف الدكتور؟')}
          message={t(`"${deleting.en}" will be removed from the list.`, `سيتم حذف "${deleting.ar}" من القائمة.`)}
          confirmLabel={t('Delete', 'حذف')}
          cancelLabel={t('Cancel', 'إلغاء')}
          onConfirm={deleteDoctor}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  )
}
