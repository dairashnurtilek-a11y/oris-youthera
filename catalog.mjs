const pair = (kk, ru) => ({ kk, ru });
const estimate = pair(
  'Қала бойынша расталған дерек әзірге жоқ',
  'Пока нет подтверждённых данных по городу'
);
const samples = [
  ['guide', 'tourism', 'visit', 15, 2, 9, 8,
    pair('Экскурсия жүргізуші', 'Экскурсовод'), pair('Демо · Сапар орталығы', 'Демо · Центр путешествий')],
  ['developer', 'tech', 'shadow', 16, 3, 9, 6,
    pair('Бағдарламашы', 'Разработчик'), pair('Демо · Қала зертханасы', 'Демо · Городская лаборатория')],
  ['designer', 'design', 'task', 17, 5, 10, 4,
    pair('Графикалық дизайнер', 'Графический дизайнер'), pair('Демо · Дизайн шеберханасы', 'Демо · Дизайн-студия')],
  ['chef', 'food', 'visit', 18, 2, 9, 6,
    pair('Аспаз', 'Повар'), pair('Демо · Дәм асханасы', 'Демо · Учебная кухня')]
];

export const demoSlots = samples.map(([id, interest, format, day, durationHours, minGrade, capacity, profession, organization]) => ({
  id, orgId: id, interest, format, startsAt: new Date(Date.UTC(2026, 11, day, 10)).toISOString(),
  durationHours, minGrade, maxGrade: 11, capacity, profession, organization, salary: estimate, demo: true,
  checks: { organization: true, supervisor: true, group: true, safeTasks: true, reporting: true }
}));

export const schema = [
  'CREATE TABLE IF NOT EXISTS slots (id TEXT PRIMARY KEY, org_id TEXT NOT NULL, starts TEXT NOT NULL, capacity INTEGER NOT NULL CHECK(capacity >= 2), min_grade INTEGER NOT NULL, max_grade INTEGER NOT NULL, verified INTEGER NOT NULL, details TEXT NOT NULL)',
  "CREATE TABLE IF NOT EXISTS bookings (id TEXT PRIMARY KEY, request_hash TEXT UNIQUE NOT NULL, token_hash TEXT UNIQUE NOT NULL, slot_id TEXT NOT NULL REFERENCES slots(id), nickname TEXT NOT NULL, grade INTEGER NOT NULL, contact TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','confirmed','visited','cancelled')), feedback_done INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
  'CREATE INDEX IF NOT EXISTS bookings_slot_status ON bookings(slot_id,status)',
  'CREATE TABLE IF NOT EXISTS feedback (learned TEXT NOT NULL, clear TEXT NOT NULL, next TEXT NOT NULL, demo INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, slot_id TEXT, message TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)'
];

export function slotStatement(db, slot) {
  const required = ['organization', 'supervisor', 'group', 'safeTasks', 'reporting'];
  const verified = required.every(key => slot.checks?.[key] === true);
  if (!verified || !(slot.capacity >= 2) || !Number.isInteger(slot.capacity) ||
      !['visit', 'shadow', 'task'].includes(slot.format) ||
      !['tech', 'tourism', 'design', 'food'].includes(slot.interest) ||
      !Number.isInteger(slot.minGrade) || !Number.isInteger(slot.maxGrade) ||
      slot.minGrade < 9 || slot.maxGrade > 11 || slot.minGrade > slot.maxGrade ||
      !(slot.durationHours > 0) || (slot.format === 'task' && (slot.durationHours < 5 || slot.durationHours > 20)) ||
      ![slot.id, slot.orgId].every(id => /^[a-z0-9-]{1,60}$/.test(id)) ||
      ![slot.profession, slot.organization, slot.salary].every(field => field?.kk?.trim() && field?.ru?.trim()) ||
      typeof slot.demo !== 'boolean') throw new Error('Invalid slot or incomplete verification checklist');
  const startsAt = new Date(slot.startsAt).toISOString();
  const { profession, organization, salary, durationHours, interest, format, demo } = slot;
  const details = JSON.stringify({ profession, organization, salary, durationHours, interest, format, demo });
  return db.prepare('INSERT OR IGNORE INTO slots (id,org_id,starts,capacity,min_grade,max_grade,verified,details) VALUES(?,?,?,?,?,?,?,?)')
    .bind(slot.id, slot.orgId, startsAt, slot.capacity, slot.minGrade, slot.maxGrade, 1, details);
}
