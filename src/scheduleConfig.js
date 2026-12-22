export const WEEK_DAYS = [['Saturday','السبت'],['Sunday','الأحد'],['Monday','الإثنين'],['Tuesday','الثلاثاء'],['Wednesday','الأربعاء'],['Thursday','الخميس']]
export const DEFAULT_SCHEDULE = {
  days: [0,1,2,3,4,5],
  periods: [
    { start: '08:30', end: '10:00', kind: 'both' },
    { start: '10:00', end: '11:30', kind: 'both' },
    { start: '11:30', end: '13:00', kind: 'both' },
    { start: '13:00', end: '14:30', kind: 'both' },
    { start: '14:30', end: '16:00', kind: 'both' },
  ],
}
