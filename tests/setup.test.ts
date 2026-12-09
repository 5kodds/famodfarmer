import { describe, expect, it } from 'vitest';
import { demoDashboard } from '../src/lib/demo.ts';
import {
  applyLocal, assignableRoles, canEditMember, canRemoveMember, check, displayPhone, errorText, houseHasLogs, normalisePhone
} from '../src/lib/setup.ts';
import type { MemberRow } from '../src/lib/types.ts';

const d = demoDashboard(new Date('2026-12-07T13:30:00Z'));
const NOW = '2026-12-07';

describe('phone numbers', () => {
  it.each([
    ['0803 123 4567', '2348031234567'],
    ['08031234567', '2348031234567'],
    ['+234 803 123 4567', '2348031234567'],
    ['2348031234567', '2348031234567'],
    ['+44 7700 900123', '447700900123'],
    ['12345', null],
    ['0603 123 4567', null]
  ])('%s → %s', (input, out) => {
    expect(normalisePhone(input)).toBe(out);
  });

  it('shows Nigerian numbers the local way', () => {
    expect(displayPhone('2348031234567')).toBe('0803 123 4567');
    expect(displayPhone('447700900123')).toBe('+447700900123');
  });
});

describe('who can change what', () => {
  const hand: MemberRow = { id: 'x', name: 'Musa', phone: '2348000000002', role: 'hand', lang: 'pcm', getsReminders: true, getsAlerts: false, isMe: false };
  const manager: MemberRow = { ...hand, id: 'y', role: 'manager' };
  const me: MemberRow = { ...hand, id: 'z', role: 'owner', isMe: true };

  it('owners can give any role; managers only farm hand; farm hands none', () => {
    expect(assignableRoles('owner')).toEqual(['owner', 'manager', 'hand']);
    expect(assignableRoles('manager')).toEqual(['hand']);
    expect(assignableRoles('hand')).toEqual([]);
  });

  it('managers edit farm hands but not other managers', () => {
    expect(canEditMember('manager', hand)).toBe(true);
    expect(canEditMember('manager', manager)).toBe(false);
    expect(canEditMember('owner', manager)).toBe(true);
    expect(canEditMember('hand', hand)).toBe(false);
  });

  it('nobody removes themselves', () => {
    expect(canEditMember('owner', me)).toBe(true);
    expect(canRemoveMember('owner', me)).toBe(false);
  });
});

describe('checks before saving', () => {
  it('refuses a duplicate house name, whatever the case', () => {
    expect(check({ type: 'house', houseId: null, name: 'pen 1' }, d).name).toBe('There is already a pen with that name.');
    expect(check({ type: 'house', houseId: null, name: 'Pen 9' }, d)).toEqual({});
  });

  it('lets a house keep its own name when renamed to the same thing', () => {
    const h = d.houses[0];
    expect(check({ type: 'house', houseId: h.id, name: h.name }, d)).toEqual({});
  });

  it('checks the flock: whole birds, no future start', () => {
    const base = { type: 'startFlock' as const, houseId: 'h', kind: 'layer' as const, breed: '' };
    expect(check({ ...base, startDate: NOW, birds: 1000 }, d, NOW)).toEqual({});
    expect(check({ ...base, startDate: NOW, birds: 0 }, d, NOW).birds).toBeDefined();
    expect(check({ ...base, startDate: NOW, birds: 10.5 }, d, NOW).birds).toBeDefined();
    expect(check({ ...base, startDate: '2026-12-20', birds: 1000 }, d, NOW).startDate).toBe("The start date can't be in the future.");
  });

  it('checks people: a name and a number not already on the farm', () => {
    const base = { type: 'member' as const, memberId: null, role: 'hand' as const, lang: 'en' as const, getsReminders: true, getsAlerts: false };
    expect(check({ ...base, name: 'Ade', phone: '0803 123 4567' }, d)).toEqual({});
    expect(check({ ...base, name: '', phone: '123' }, d)).toEqual({
      name: "Enter the person's name.", phone: 'Enter a mobile number, like 0803 123 4567, or one starting with +.'
    });
    expect(check({ ...base, name: 'Ade', phone: '0800 000 0002' }, d).phone).toBe('This number is already on the farm.');
  });

  it('checks the farm details', () => {
    expect(check({ type: 'farm', name: 'X', location: '', reminderTime: '18:00', feedBagKg: 25 }, d)).toEqual({});
    expect(Object.keys(check({ type: 'farm', name: ' ', location: '', reminderTime: '6pm', feedBagKg: 0 }, d)))
      .toEqual(['name', 'reminderTime', 'feedBagKg']);
  });
});

describe('the sample farm changes on the phone only', () => {
  it('adds a house, starts a flock in it, then closes it', () => {
    let x = applyLocal(d, { type: 'house', houseId: null, name: 'House 4' }, 'new-h');
    expect(x.houses.map((h) => h.name)).toContain('House 4');
    x = applyLocal(x, { type: 'startFlock', houseId: 'new-h', kind: 'broiler', breed: 'Cobb 500', startDate: NOW, birds: 800 }, 'new-f');
    expect(x.flocks.find((f) => f.houseId === 'new-h')).toMatchObject({ birdsStart: 800, deadTotal: 0, breed: 'Cobb 500' });
    x = applyLocal(x, { type: 'closeFlock', flockId: 'new-f' });
    expect(x.flocks.find((f) => f.houseId === 'new-h')).toBeUndefined();
    expect(d.houses.map((h) => h.name)).not.toContain('House 4'); // the original is untouched
  });

  it('starting a new flock replaces the one in the house', () => {
    const house = d.flocks[0].houseId;
    const x = applyLocal(d, { type: 'startFlock', houseId: house, kind: 'layer', breed: '', startDate: NOW, birds: 500 }, 'f2');
    expect(x.flocks.filter((f) => f.houseId === house).map((f) => f.id)).toEqual(['f2']);
  });

  it('adds a person with their number stored as digits', () => {
    const x = applyLocal(d, {
      type: 'member', memberId: null, name: ' Ade ', phone: '0803 123 4567', role: 'hand', lang: 'pcm', getsReminders: true, getsAlerts: false
    }, 'm9');
    expect(x.members.find((m) => m.id === 'm9')).toMatchObject({ name: 'Ade', phone: '2348031234567', isMe: false });
  });

  it('knows which houses have logs', () => {
    expect(houseHasLogs(d, d.houses[0].id)).toBe(true);
    expect(houseHasLogs(d, 'nope')).toBe(false);
  });
});

describe('database errors in plain words', () => {
  it('turns codes into sentences', () => {
    expect(errorText(new Error('house_has_logs'))).toBe("This pen has logs, so it can't be removed. Rename it instead.");
    expect(errorText({ message: 'phone_taken' })).toBe('This number is already on the farm.');
    expect(errorText(new Error('TypeError: Failed to fetch'))).toContain('Check your signal');
    expect(errorText({ message: 'phone_name:Yusuf' })).toBe('This number is already on FamodFarmer as Yusuf. One number, one name: use Yusuf.');
    expect(errorText(new Error('weird'))).toBe('Something went wrong. Try again in a minute.');
  });
});
