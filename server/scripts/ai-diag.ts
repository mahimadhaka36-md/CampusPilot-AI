import { parseSmartInboxMessage } from '../src/services/smartInboxEngine.js';

async function main() {
  const res = await parseSmartInboxMessage({
    rawMessage:
      'Submit DBMS lab assignment by Monday 11:59 PM and IEEE meeting tomorrow 4 PM and DSA quiz Wednesday',
    timezone: 'Asia/Kolkata',
    referenceDate: new Date('2026-11-27T09:00:00+05:30'),
    knownSubjects: ['Database Management Systems', 'Data Structures and Algorithms'],
  });
  console.log('mode:', res.mode, 'provider:', res.provider, 'items:', res.items.length);
  for (const it of res.items.slice(0, 3)) {
    console.log(' -', it.kind, '|', it.title, '|', it.subject_name, '| due:', it.due_or_start);
  }
}

main();
