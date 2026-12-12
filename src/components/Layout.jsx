import { useState } from 'react'
import { useApp } from '../context'
import { NAV, BOTTOM } from '../nav'
import { Icon } from './ui'

export default function Layout({ route, children }) {
  const { t, lang, setLang, toast } = useApp()
  const [open, setOpen] = useState(false)

  return (
    <div className="min-h-dvh">
      {open && <div className="fixed inset-0 z-40 bg-primary/40 lg:hidden" onClick={() => setOpen(false)} />}

      <aside className={`fixed inset-y-0 start-0 z-50 w-64 max-w-[85vw] flex-col overflow-y-auto border-e border-line bg-card lg:flex ${open ? 'flex' : 'hidden'}`}>
        <div className="flex items-center gap-2 p-4">
          <div className="flex size-9 items-center justify-center rounded-xl bg-navy text-white">
            <Icon name="calendar_month" />
          </div>
          <div>
            <div className="font-bold text-primary">UniSchedule</div>
            <div className="text-[11px] text-muted">{t('Smarter university scheduling', 'جدولة جامعية أذكى وأسهل')}</div>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 px-2">
          {NAV.map((item) => (
            <a
              key={item.path}
              href={`#/${item.path}`}
              onClick={() => setOpen(false)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium ${
                route === item.path ? 'bg-navy text-white' : 'text-muted hover:bg-high hover:text-ink'
              }`}
            >
              <Icon name={item.icon} className="text-[20px]!" />
              {t(item.en, item.ar)}
            </a>
          ))}
        </nav>
        <div className="m-2 rounded-xl bg-low p-3">
          <div className="text-[13px] font-semibold">{t('Faculty of Science', 'كلية العلوم')}</div>
          <div className="font-mono text-xs text-muted">Univ Platform v2.4</div>
        </div>
      </aside>

      <div className="min-w-0 lg:ps-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-line bg-card/90 px-4 backdrop-blur-xl md:px-6">
          <button type="button" className="-ms-2 p-2 lg:hidden" aria-label={t('Menu', 'القائمة')} onClick={() => setOpen(true)}>
            <Icon name="menu" />
          </button>
          <div className="relative min-w-0 max-w-xl flex-1">
            <Icon name="search" className="absolute start-3 top-2.5 text-[20px]! text-muted" />
            <input
              type="search"
              className="h-10 w-full rounded-lg bg-low ps-10 pe-3 text-base outline-none focus:ring-2 focus:ring-secondary/30 md:text-xs"
              placeholder={t('Search courses, rooms, doctors...', 'بحث في المقررات، القاعات، الدكاترة...')}
            />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden rounded-lg bg-low px-2 py-1 text-[11px] font-semibold xl:block">{t('Fall 2025', 'خريف 2025')}</span>
            <button type="button" className="rounded-lg bg-low px-3 py-2 text-xs font-semibold" onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}>
              {lang === 'en' ? 'عربي' : 'EN'}
            </button>
            <button
              type="button"
              className="relative flex size-9 items-center justify-center rounded-lg bg-low"
              aria-label={t('Notifications', 'الإشعارات')}
              onClick={() => toast(t('3 new alerts', '3 تنبيهات جديدة'), t('Check the dashboard.', 'راجع لوحة التحكم.'))}
            >
              <Icon name="notifications" className="text-[20px]!" />
              <span className="absolute end-1.5 top-1.5 size-2 rounded-full bg-danger" />
            </button>
            <div className="hidden text-start md:block">
              <div className="text-[13px] font-semibold">{t('Dr. Ahmed Hassan', 'د. أحمد حسن')}</div>
              <div className="text-[11px] text-muted">{t('Dean of Academic Affairs', 'عميد الشؤون الأكاديمية')}</div>
            </div>
          </div>
        </header>

        <main className="min-w-0 space-y-5 p-4 pb-28 md:p-6 lg:pb-6">{children}</main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex h-[calc(4rem+env(safe-area-inset-bottom))] border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
        {BOTTOM.map((item) => (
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
