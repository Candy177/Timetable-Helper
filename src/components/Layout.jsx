import { useState } from 'react'
import { useApp } from '../context'
import { NAV, NAV_GROUPS, BOTTOM, DOCTOR_NAV, DOCTOR_BOTTOM } from '../nav'
import { Icon } from './ui'

export default function Layout({ route, children }) {
  const { t, lang, setLang, user, logout, semester, courses, rooms, doctors, departments } = useApp()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const items = user?.role === 'doctor' ? DOCTOR_NAV : NAV
  const bottomItems = user?.role === 'doctor' ? DOCTOR_BOTTOM : BOTTOM
  const groups = user?.role === 'doctor' ? [{ en: 'My workspace', ar: 'مساحتي', paths: items.map((i) => i.path) }] : NAV_GROUPS
  const searchItems = [
    ...courses.map((c) => ({ key: `course-${c.code}`, path: 'courses', label: `${c.code} · ${t(c.en, c.ar)}`, text: `${c.code} ${c.en} ${c.ar}` })),
    ...rooms.map((r) => ({ key: `room-${r.id}`, path: 'rooms', label: t(r.en, r.ar), text: `${r.en} ${r.ar}` })),
    ...doctors.map((d) => ({ key: `doctor-${d.id}`, path: 'doctors', label: t(d.en, d.ar), text: `${d.id} ${d.en} ${d.ar}` })),
    ...departments.map((d) => ({ key: `dept-${d.code}`, path: 'departments', label: t(d.en, d.ar), text: `${d.code} ${d.en} ${d.ar}` })),
  ]
  const results = query.trim() ? searchItems.filter((item) => item.text.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8) : []

  return (
    <div className="min-h-dvh">
      {open && <div className="fixed inset-0 z-40 bg-primary/40 lg:hidden" onClick={() => setOpen(false)} />}

      <aside className={`fixed inset-y-0 start-0 z-50 w-64 max-w-[88vw] flex-col overflow-y-auto overscroll-contain border-e border-line bg-card pb-[env(safe-area-inset-bottom)] lg:flex ${open ? 'flex' : 'hidden'}`}>
        <div className="flex items-center gap-2 p-4">
          <div className="flex size-9 items-center justify-center rounded-xl bg-navy text-white">
            <Icon name="calendar_month" />
          </div>
          <div>
            <div className="font-bold text-primary">UniSchedule</div>
            <div className="text-[11px] text-muted">{t('Smarter university scheduling', 'جدولة جامعية أذكى وأسهل')}</div>
          </div>
          <button type="button" className="ms-auto flex size-11 items-center justify-center rounded-xl bg-low lg:hidden" aria-label={t('Close menu', 'إغلاق القائمة')} onClick={() => setOpen(false)}><Icon name="close" /></button>
        </div>
        <nav className="flex flex-1 flex-col gap-3 px-2 pb-3" aria-label={t('Main navigation', 'القائمة الرئيسية')}>
          {groups.map((group) => <div key={group.en} className="space-y-0.5">
            <div className="px-3 pb-1 pt-2 text-[11px] font-semibold text-muted">{t(group.en, group.ar)}</div>
          {group.paths.map((path) => items.find((item) => item.path === path)).filter(Boolean).map((item) => (
            <a
              key={item.path}
              href={`#/${item.path}`}
              aria-current={route === item.path ? 'page' : undefined}
              onClick={() => setOpen(false)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium ${
                route === item.path ? 'bg-navy text-white' : 'text-muted hover:bg-high hover:text-ink'
              }`}
            >
              <Icon name={item.icon} className="text-[20px]!" />
              {t(item.en, item.ar)}
            </a>
          ))}</div>)}
        </nav>
        <div className="m-2 rounded-xl bg-low p-3">
          <div className="text-[13px] font-semibold">{t('Faculty of Science', 'كلية العلوم')}</div>
          <div className="font-mono text-xs text-muted">Univ Platform v2.4</div>
        </div>
      </aside>

      <div className="min-w-0 lg:ps-64">
        <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-1.5 border-b border-line bg-card/95 px-2 pt-[env(safe-area-inset-top)] backdrop-blur-xl sm:min-h-16 sm:gap-3 sm:px-4 md:px-6">
          <button type="button" className="flex size-11 shrink-0 items-center justify-center rounded-lg lg:hidden" aria-label={t('Menu', 'القائمة')} aria-expanded={open} onClick={() => setOpen(true)}>
            <Icon name="menu" />
          </button>
          <div className="min-w-0 flex-1 text-sm font-bold text-primary lg:hidden">UniSchedule</div>
        {user?.role === 'admin' && <button type="button" className="rounded-lg bg-low p-2 sm:hidden" aria-label={t('Search', 'بحث')} aria-expanded={searchOpen} onClick={() => { setSearchOpen(!searchOpen); setQuery('') }}><Icon name="search" /></button>}
        {user?.role === 'admin' && <div className={`min-w-0 max-w-xl flex-1 sm:relative sm:inset-auto sm:block sm:bg-transparent sm:p-0 sm:shadow-none ${searchOpen ? 'absolute inset-x-4 top-full z-50 block max-w-none bg-card p-2 shadow-lg' : 'hidden'}`} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) { setQuery(''); setSearchOpen(false) } }}>
            <Icon name="search" className="absolute start-3 top-2.5 text-[20px]! text-muted" />
            <input
              type="search"
              autoFocus={searchOpen}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Escape') setQuery('') }}
              aria-label={t('Search college data', 'بحث في بيانات الكلية')}
              className="h-10 w-full rounded-lg bg-low ps-10 pe-3 text-base outline-none focus:ring-2 focus:ring-secondary/30 md:text-xs"
              placeholder={t('Search courses, rooms, doctors...', 'بحث في المقررات، القاعات، الدكاترة...')}
            />
            {query.trim() && <div className="absolute start-0 top-full z-50 mt-1 w-full rounded-xl border border-line bg-card p-2 shadow-lg">
              {results.length ? results.map((item) => <a key={item.key} href={`#/${item.path}`} onClick={() => { setQuery(''); setSearchOpen(false) }} className="block rounded-lg px-3 py-2 text-sm hover:bg-low">{item.label}</a>) : <p className="m-0 p-2 text-sm text-muted">{t('No results', 'لا توجد نتائج')}</p>}
            </div>}
        </div>}
          <div className="flex shrink-0 items-center gap-2">
            {semester && <span className="hidden rounded-lg bg-low px-2 py-1 text-[11px] font-semibold xl:block">{semester.name}</span>}
            <button type="button" className="min-h-11 rounded-lg bg-low px-2 text-xs font-semibold sm:px-3" onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}>
              {lang === 'en' ? 'عربي' : 'EN'}
            </button>
            <a href="#/profile" className="hidden rounded-lg px-2 py-1 text-start hover:bg-low md:block">
              <div className="text-[13px] font-semibold">{user?.name ?? user?.username}</div>
              <div className="text-[11px] text-muted">{user?.role === 'admin' ? t('Administrator', 'أدمن') : t('Doctor', 'دكتور')}</div>
            </a>
            <button type="button" className="min-h-11 rounded-lg bg-low px-2 text-xs font-semibold sm:px-3" onClick={logout}>{t('Sign out', 'خروج')}</button>
          </div>
        </header>

        <main className="min-w-0 space-y-4 p-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:p-4 md:space-y-5 md:p-6 md:pb-28 lg:pb-6">{children}</main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex h-[calc(4rem+env(safe-area-inset-bottom))] border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
        {bottomItems.map((item) => (
          <a
            key={item.path}
            href={`#/${item.path}`}
            className={`flex flex-1 flex-col items-center justify-center text-[11px] font-semibold ${route === item.path ? 'text-secondary' : 'text-muted'}`}
          >
            <Icon name={item.icon} />
            {t(item.en, item.ar)}
          </a>
        ))}
        <button type="button" className="flex flex-1 flex-col items-center justify-center text-[11px] font-semibold text-muted" onClick={() => setOpen(true)}>
          <Icon name="menu" />
          {t('More', 'المزيد')}
        </button>
      </nav>
    </div>
  )
}
