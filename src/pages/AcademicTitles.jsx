import { useState } from 'react'
import { api, enc } from '../api'
import { Button, Card, ConfirmModal, IconButton, Modal, PageHeader, inputClass } from '../components/ui'
import { useApp } from '../context'

export default function AcademicTitles() {
  const { t, toast, academicTitles, setAcademicTitles } = useApp()
  const [form, setForm] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const editing = form && form !== 'new' ? form : null
  const save = async (event) => {
    event.preventDefault()
    const data = new FormData(event.target)
    const fields = { code: data.get('code').trim(), en: data.get('en').trim(), ar: data.get('ar').trim(), lecture: data.has('lecture'), section: data.has('section') }
    setBusy(true)
    try {
      const saved = editing ? await api.put(`/academic-titles/${enc(editing.code)}`, fields) : await api.post('/academic-titles', fields)
      setAcademicTitles(editing ? academicTitles.map((x) => x.code === editing.code ? saved : x) : [...academicTitles, saved])
      setForm(null)
      toast(t('Title saved', 'تم حفظ الدرجة'), saved.code)
    } catch (err) { toast(t('Could not save', 'تعذر الحفظ'), err.message) }
    finally { setBusy(false) }
  }
  const remove = async () => {
    try {
      await api.delete(`/academic-titles/${enc(deleting.code)}`)
      setAcademicTitles(academicTitles.filter((x) => x.code !== deleting.code))
      setDeleting(null)
    } catch (err) { toast(t('Could not delete', 'تعذر الحذف'), err.message) }
  }
  const label = 'flex flex-col gap-1 text-sm font-semibold'
  return <>
    <PageHeader title={t('Academic titles', 'الدرجات العلمية')} subtitle={t('Manage titles and the sessions they may teach.', 'إدارة الدرجات وأنواع الجلسات التي يمكنها تدريسها.')}>
      <Button icon="add" onClick={() => setForm('new')}>{t('Add title', 'إضافة درجة')}</Button>
    </PageHeader>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{academicTitles.map((x) => <Card key={x.code} className="space-y-3">
      <h2 className="m-0 text-lg font-bold">{t(x.en, x.ar)}</h2><div className="text-sm text-muted">{t(x.ar, x.en)}</div>
      <div className="flex flex-wrap gap-2 text-xs">{x.lecture && <span className="rounded-lg bg-low p-2">{t('Lectures', 'محاضرات')}</span>}{x.section && <span className="rounded-lg bg-low p-2">{t('Sections', 'سكاشن')}</span>}{!x.lecture && !x.section && <span>{t('No teaching types', 'لا توجد أنواع تدريس')}</span>}</div>
      <div className="flex gap-2"><IconButton icon="edit" label={t('Edit', 'تعديل')} onClick={() => setForm(x)} /><IconButton icon="delete" label={t('Delete', 'حذف')} onClick={() => setDeleting(x)} /></div>
    </Card>)}</div>
    {form && <Modal title={editing ? t('Edit title', 'تعديل الدرجة') : t('Add title', 'إضافة درجة')} onClose={() => setForm(null)}>
      <form className="grid gap-3" onSubmit={save}>
        <label className={label}>{t('Code', 'الكود')}<input required name="code" readOnly={!!editing} defaultValue={editing?.code} className={inputClass} /></label>
        <label className={label}>{t('English name', 'الاسم بالإنجليزية')}<input required name="en" defaultValue={editing?.en} className={inputClass} /></label>
        <label className={label}>{t('Arabic name', 'الاسم بالعربية')}<input required name="ar" dir="rtl" defaultValue={editing?.ar} className={inputClass} /></label>
        <fieldset className="space-y-2 rounded-xl bg-low p-3"><legend className="text-sm font-semibold">{t('Teaching types', 'أنواع التدريس')}</legend>
          <label className="flex items-center gap-2"><input type="checkbox" name="lecture" defaultChecked={editing?.lecture ?? false} />{t('Lectures', 'محاضرات')}</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="section" defaultChecked={editing?.section ?? false} />{t('Sections', 'سكاشن')}</label>
        </fieldset>
        <div className="flex justify-end gap-2"><Button variant="soft" onClick={() => setForm(null)}>{t('Cancel', 'إلغاء')}</Button><Button type="submit" disabled={busy}>{t('Save', 'حفظ')}</Button></div>
      </form>
    </Modal>}
    {deleting && <ConfirmModal title={t('Delete title?', 'حذف الدرجة؟')} message={deleting.code} confirmLabel={t('Delete', 'حذف')} cancelLabel={t('Cancel', 'إلغاء')} onClose={() => setDeleting(null)} onConfirm={remove} />}
  </>
}
