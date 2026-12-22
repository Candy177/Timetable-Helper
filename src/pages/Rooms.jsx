import { useState } from 'react'
import { api } from '../api'
import { Badge, Button, Card, ConfirmModal, IconButton, Modal, PageHeader, Progress, Stat, inputClass } from '../components/ui'
import { useApp } from '../context'

const TYPES = [
  ['', 'All', 'الكل'],
  ['hall', 'Halls', 'المدرجات'],
  ['class', 'Classrooms', 'القاعات'],
  ['lab', 'Labs', 'المعامل'],
]

const ROOM_TYPES = [
  ['hall', 'Lecture hall', 'مدرج'],
  ['class', 'Classroom', 'قاعة'],
  ['lab', 'Lab', 'معمل'],
]

const USES = [
  ['lecture', 'Lectures only', 'محاضرات فقط'],
  ['section', 'Sections only', 'سيكشن فقط'],
  ['both', 'Lectures & sections', 'محاضرات وسيكشن'],
]
const USE_BADGE = { lecture: ['info', 'Lectures', 'محاضرات'], section: ['ai', 'Sections', 'سيكشن'], both: ['success', 'Lectures & sections', 'محاضرات وسيكشن'] }

const FLOORS = [
  ['Ground', 'الأرضي'],
  ['1st Floor', 'الأول'],
  ['2nd Floor', 'الثاني'],
  ['3rd Floor', 'الثالث'],
  ['4th Floor', 'الرابع'],
]

// The timetable board: 6 days x 5 time slots.
const DAYS = [
  ['Saturday', 'السبت'], ['Sunday', 'الأحد'], ['Monday', 'الإثنين'],
  ['Tuesday', 'الثلاثاء'], ['Wednesday', 'الأربعاء'], ['Thursday', 'الخميس'],
]
const SLOTS = ['08:30 - 10:00', '10:00 - 11:30', '11:30 - 13:00', '13:00 - 14:30', '14:30 - 16:00']
const WEEK_SLOTS = DAYS.length * SLOTS.length

const labelClass = 'flex flex-col gap-1 text-xs font-semibold'

export default function Rooms() {
  const { t, toast, rooms, setRooms, placements, setPlacements } = useApp()
  const [type, setType] = useState('')
  const [query, setQuery] = useState('')
  const [use, setUse] = useState('')
  // form: null (closed) | 'new' | a room being edited
  const [form, setForm] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)

  // How many sessions each room hosts, and how many rooms are busy in each time slot.
  const sessionsIn = new Map()
  const busyAt = new Map()
  for (const p of Object.values(placements)) {
    sessionsIn.set(p.room, (sessionsIn.get(p.room) ?? 0) + 1)
    const key = `${p.day}-${p.slot}`
    busyAt.set(key, (busyAt.get(key) ?? 0) + 1)
  }
  const loadOf = (r) => Math.min(100, Math.round(((sessionsIn.get(r.id) ?? 0) / WEEK_SLOTS) * 100))

  const list = rooms.filter((r) => (!type || r.type === type) && (!use || r.use === use || r.use === 'both') && `${r.en} ${r.ar} ${r.tags.join(' ')}`.toLowerCase().includes(query.toLowerCase()))

  const count = (kind) => rooms.filter((r) => r.type === kind).length
  const totalCapacity = rooms.reduce((sum, r) => sum + r.capacity, 0)
  const [peakKey, peakBusy] = [...busyAt.entries()].sort((a, b) => b[1] - a[1])[0] ?? [null, 0]
  const [peakDay, peakSlot] = peakKey ? peakKey.split('-').map(Number) : []
  const peakPct = rooms.length ? Math.round((peakBusy / rooms.length) * 100) : 0
  const equipped = rooms.filter((r) => r.tags.length > 0).length

  const editing = form && form !== 'new' ? form : null
  const [building = '', floor = 'Ground'] = editing ? editing.where.split(' • ') : []

  const saveRoom = async (e) => {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.target))
    const en = data.en.trim()
    const ar = data.ar.trim() || en
    if (rooms.some((r) => r.id !== editing?.id && (r.en.toLowerCase() === en.toLowerCase() || r.ar === ar))) {
      toast(t('Room already exists', 'القاعة موجودة بالفعل'), en)
      return
    }
    const tags = data.tags.split(/[,،]/).map((s) => s.trim()).filter(Boolean)
    const fields = { en, ar, type: data.type, use: data.use, where: `${data.building.trim()} • ${data.floor}`, capacity: Number(data.capacity), tags }
    setBusy(true)
    try {
      if (editing) {
        const saved = await api.put(`/rooms/${editing.id}`, fields)
        setRooms(rooms.map((r) => (r.id === saved.id ? saved : r)))
        toast(t('Room updated', 'تم تعديل القاعة'), saved.en)
      } else {
        const saved = await api.post('/rooms', fields)
        setRooms([...rooms, saved])
        setType('')
        setUse('')
        setQuery('')
        toast(t('Room added', 'تمت إضافة القاعة'), saved.en)
      }
      setForm(null)
    } catch (err) {
      toast(t('Could not save', 'تعذر الحفظ'), err.message)
    } finally {
      setBusy(false)
    }
  }

  const deleteRoom = async () => {
    const room = deleting
    try {
      await api.delete(`/rooms/${room.id}`)
      setRooms(rooms.filter((r) => r.id !== room.id))
      // The database already removed the sessions of this room. They go back to the unassigned list here too.
      setPlacements(Object.fromEntries(Object.entries(placements).filter(([, p]) => p.room !== room.id)))
      toast(t('Room deleted', 'تم حذف القاعة'), room.en)
    } catch (err) {
      toast(t('Could not delete', 'تعذر الحذف'), err.message)
    }
    setDeleting(null)
  }

  return (
    <>
      <PageHeader title={t('Classrooms, Labs & Venues', 'القاعات والمدرجات والمعامل')} subtitle={t('Occupancy and automatic allocation rules', 'مراقبة الإشغال وقواعد التخصيص التلقائي')}>
        <Button icon="add" onClick={() => setForm('new')}>{t('Add Room', 'إضافة قاعة')}</Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t('Total Venues', 'إجمالي القاعات')} value={rooms.length} note={t(`${count('hall')} halls • ${count('class')} classrooms • ${count('lab')} labs`, `${count('hall')} مدرج • ${count('class')} قاعة • ${count('lab')} معمل`)} />
        <Stat label={t('Capacity', 'السعة')} value={totalCapacity.toLocaleString('en-US')} note={t('Seats', 'مقعد')} />
        <Stat
          label={t('Peak Utilization', 'أقصى إشغال')}
          value={peakKey ? `${peakPct}%` : '—'}
          note={peakKey ? `${t(...DAYS[peakDay])} ${SLOTS[peakSlot]}` : t('Nothing scheduled yet', 'لم يتم توزيع جلسات بعد')}
        />
        <Stat label={t('Equipped', 'مجهزة')} value={`${equipped}/${rooms.length}`} note={t('Rooms with equipment listed', 'قاعات لها تجهيزات مسجلة')} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex max-w-full gap-2 overflow-x-auto">
          {TYPES.map(([value, en, ar]) => (
            <button key={value} type="button" onClick={() => setType(value)} className={`shrink-0 rounded-full px-3 py-2 text-xs font-semibold ${type === value ? 'bg-navy text-white' : 'bg-mid'}`}>
              {t(en, ar)}
            </button>
          ))}
        </div>
        <select className={inputClass} value={use} onChange={(e) => setUse(e.target.value)}>
          <option value="">{t('Used for: any', 'الاستخدام: الكل')}</option>
          <option value="lecture">{t('Can host lectures', 'تصلح لمحاضرات')}</option>
          <option value="section">{t('Can host sections', 'تصلح لسيكشن')}</option>
        </select>
        <input className={`${inputClass} min-w-0 flex-1 basis-52`} placeholder={t('Search room or equipment...', 'ابحث عن قاعة أو تجهيز...')} value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
        {list.map((r) => {
          const load = loadOf(r)
          const n = sessionsIn.get(r.id) ?? 0
          return (
            <Card key={r.id} className="min-w-0 space-y-3">
              <div className="flex justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="m-0 font-bold text-primary">{t(r.en, r.ar)}</h3>
                  <div className="text-xs text-muted">{r.where} • {r.capacity} {t('seats', 'مقعد')}</div>
                </div>
                <div className="flex shrink-0 items-start gap-1">
                  <Badge tone={n ? 'info' : 'success'}>{n ? t(`${n} sessions`, `${n} جلسة`) : t('Free all week', 'فاضية')}</Badge>
                </div>
              </div>
              <div>
                <div className="mb-1 flex justify-between text-xs"><span>{t('Weekly load', 'الإشغال الأسبوعي')}</span><b>{load}%</b></div>
                <Progress value={load} color={load > 90 ? 'bg-danger' : 'bg-secondary'} />
              </div>
              <div className="flex flex-wrap gap-1">
                <Badge tone={USE_BADGE[r.use][0]}>{t(USE_BADGE[r.use][1], USE_BADGE[r.use][2])}</Badge>
                {r.tags.map((tag) => <Badge key={tag}>{tag}</Badge>)}
              </div>
              <div className="-mb-1 flex justify-end gap-1 border-t border-line pt-2">
                <IconButton icon="edit" label={t('Edit', 'تعديل')} onClick={() => setForm(r)} />
                <IconButton icon="delete" label={t('Delete', 'حذف')} tone="text-danger" onClick={() => setDeleting(r)} />
              </div>
            </Card>
          )
        })}
        {list.length === 0 && (
          <p className="col-span-full py-8 text-center text-muted">
            {rooms.length === 0 ? t('No rooms in the database yet. Add the first one.', 'لا توجد قاعات في قاعدة البيانات بعد. أضف أول قاعة.') : t('No rooms match your search.', 'لا توجد قاعات مطابقة للبحث.')}
          </p>
        )}
      </div>

      {form && (
        <Modal title={editing ? t('Edit Room', 'تعديل القاعة') : t('Add Room', 'إضافة قاعة')} onClose={() => setForm(null)}>
          <form className="grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={saveRoom}>
            <label className={labelClass}>
              {t('Name (English)', 'الاسم (إنجليزي)')}
              <input required name="en" defaultValue={editing?.en} className={inputClass} placeholder="Lecture Hall 305" />
            </label>
            <label className={labelClass}>
              {t('Name (Arabic)', 'الاسم (عربي)')}
              <input required name="ar" dir="rtl" defaultValue={editing?.ar} className={inputClass} placeholder="قاعة 305" />
            </label>
            <label className={labelClass}>
              {t('Type', 'النوع')}
              <select name="type" defaultValue={editing?.type} className={inputClass}>
                {ROOM_TYPES.map(([value, en, ar]) => <option key={value} value={value}>{t(en, ar)}</option>)}
              </select>
            </label>
            <label className={labelClass}>
              {t('Capacity (seats)', 'السعة (مقعد)')}
              <input required name="capacity" type="number" inputMode="numeric" min="1" max="2000" defaultValue={editing?.capacity} className={inputClass} placeholder="60" />
            </label>
            <label className={labelClass}>
              {t('Building', 'المبنى')}
              <input required name="building" defaultValue={building} className={inputClass} placeholder="Building A" />
            </label>
            <label className={labelClass}>
              {t('Floor', 'الدور')}
              <select name="floor" defaultValue={floor} className={inputClass}>
                {FLOORS.map(([en, ar]) => <option key={en} value={en}>{t(en, ar)}</option>)}
              </select>
            </label>
            <label className={labelClass}>
              {t('Used for', 'تُستخدم لـ')}
              <select name="use" defaultValue={editing?.use ?? 'lecture'} className={inputClass}>
                {USES.map(([value, en, ar]) => <option key={value} value={value}>{t(en, ar)}</option>)}
              </select>
            </label>
            <label className={`${labelClass} sm:col-span-2`}>
              {t('Equipment (comma separated)', 'التجهيزات (مفصولة بفاصلة)')}
              <input name="tags" defaultValue={editing?.tags.join(', ')} className={inputClass} placeholder={t('Projector, Whiteboards, Wi-Fi', 'بروجكتور، سبورات، Wi-Fi')} />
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
          title={t('Delete room?', 'حذف القاعة؟')}
          message={t(`"${deleting.en}" will be removed. Sessions placed in it go back to unassigned.`, `سيتم حذف "${deleting.ar}". الجلسات الموزعة فيها هترجع لقائمة اللي لم توزع.`)}
          confirmLabel={t('Delete', 'حذف')}
          cancelLabel={t('Cancel', 'إلغاء')}
          onConfirm={deleteRoom}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  )
}
