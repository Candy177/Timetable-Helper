import { useState } from 'react'
import { api, enc } from '../api'
import { Button, Card, ConfirmModal, IconButton, Modal, PageHeader, inputClass } from '../components/ui'
import { useApp } from '../context'

export default function Departments() {
  const { t, toast, departments, setDepartments } = useApp()
  const [form, setForm] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const editing = form && form !== 'new' ? form : null
  const save = async (event) => {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.target))
    setBusy(true)
    try {
      const saved = editing ? await api.put(`/departments/${enc(editing.code)}`, fields) : await api.post('/departments', fields)
      setDepartments(editing ? departments.map((d) => d.code === editing.code ? saved : d) : [...departments, saved])
      setForm(null)
      toast(t('Department saved', 'تم حفظ القسم'), saved.code)
    } catch (err) { toast(t('Could not save', 'تعذر الحفظ'), err.message) }
    finally { setBusy(false) }
  }
  const remove = async () => {
    setBusy(true)
    try {
      await api.delete(`/departments/${enc(deleting.code)}`)
      setDepartments(departments.filter((d) => d.code !== deleting.code))
      toast(t('Department deleted', 'تم حذف القسم'), deleting.code)
      setDeleting(null)
    } catch (err) { toast(t('Could not delete', 'تعذر الحذف'), err.message) }
    finally { setBusy(false) }
  }
  const label = 'flex min-w-0 flex-col gap-1 text-sm font-semibold'
  return <>
    <PageHeader title={t('College departments', 'أقسام الكلية')} subtitle={t('Manage department names and codes.', 'إدارة أسماء الأقسام وأكوادها.')}>
      <Button icon="add" onClick={() => setForm('new')}>{t('Add department', 'إضافة قسم')}</Button>
    </PageHeader>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{departments.map((d) => <Card key={d.code} className="min-w-0 space-y-3">
      <div className="font-mono text-xs text-muted">{d.code}</div>
      <h2 className="m-0 break-words text-lg font-bold">{t(d.en, d.ar)}</h2>
      <div className="text-sm text-muted">{t(d.ar, d.en)}</div>
      <div className="flex gap-2"><IconButton icon="edit" label={t('Edit', 'تعديل')} onClick={() => setForm(d)} /><IconButton icon="delete" label={t('Delete', 'حذف')} onClick={() => setDeleting(d)} /></div>
    </Card>)}</div>
    {!departments.length && <Card className="text-muted">{t('No departments yet.', 'لا توجد أقسام بعد.')}</Card>}
    {form && <Modal title={editing ? t('Edit department', 'تعديل القسم') : t('Add department', 'إضافة قسم')} onClose={() => setForm(null)}>
      <form className="grid gap-3" onSubmit={save}>
        <label className={label}>{t('Code', 'الكود')}<input required name="code" readOnly={!!editing} defaultValue={editing?.code} className={inputClass} /></label>
        <label className={label}>{t('English name', 'الاسم بالإنجليزية')}<input required name="en" defaultValue={editing?.en} className={inputClass} /></label>
        <label className={label}>{t('Arabic name', 'الاسم بالعربية')}<input required name="ar" dir="rtl" defaultValue={editing?.ar} className={inputClass} /></label>
        <div className="flex justify-end gap-2"><Button variant="soft" onClick={() => setForm(null)}>{t('Cancel', 'إلغاء')}</Button><Button type="submit" disabled={busy}>{t('Save', 'حفظ')}</Button></div>
      </form>
    </Modal>}
    {deleting && <ConfirmModal title={t('Delete department?', 'حذف القسم؟')} message={deleting.code} confirmLabel={t('Delete', 'حذف')} cancelLabel={t('Cancel', 'إلغاء')} onClose={() => setDeleting(null)} onConfirm={remove} />}
  </>
}
