// Run with node --test tests/pay-tags.test.mjs. Bundle the actual TS models with
// the project's Vite aliases, without starting a server or making API requests.
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'vite';

async function model(name) {
  const result = await build({
    logLevel: 'silent',
    build: {
      write: false,
      minify: false,
      lib: { entry: `src/pages/pay-tags/${name}.ts`, formats: ['es'] },
    },
  });
  const { code } = result[0].output[0];
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

const { computePayTagPayroll, nextPayTagPeriod } = await model('../../lib/pay-tag-schedule');
const { newDraft, payload, previewRows, ruleIssue, tagDraft, draftIssue } = await model('tag-builder-model');
const { estimateProvisionalPayroll } = await model('../../lib/provisional-payroll');
const { fresh, planFor, buildOperations, firstPayment } = await model('assignment-model');
const people = Array.from({ length: 1017 }, (_, i) => ({
  id: String(i),
  employeeCode: `NV${i}`,
  fullName: `Person ${i}`,
  hiredAt: '2025-01-01T00:00:00.000Z',
  payTagAssignments: [],
}));
const group = { departmentCode: 'SALE', workMode: 'OFFLINE' };
const meal = { ...payload({ ...newDraft('meal'), name: 'Meal', amount: '3000000' }), id: 'meal' };

const salary13 = {
  id: '13',
  name: 'Tháng 13',
  settlement: 'THIRTEENTH_2026',
  anchorType: 'HIRE',
  amount: '0',
  cadence: 'ONCE',
  kind: 'TEMPORARY',
  applyCutoff: false,
  enabled: true,
};
const red = {
  ...salary13,
  id: 'red',
  name: 'Lì xì',
  settlement: 'RED_ENVELOPE_2026',
  anchorType: 'START',
  amount: '20000000',
  rates: [{ key: 'YEAR_1', label: 'Năm 1', amount: '20000000' }],
};
const employee = (hiredAt, payTagAssignments = []) => ({ ...people[0], hiredAt, payTagAssignments });

test('the two templates round trip, pay once together and never raise the base', () => {
  const tags = ['thirteenth', 'redEnvelope'].map((type) => {
    const draft = newDraft(type);
    assert.equal(draftIssue(draft, []), undefined);
    const tag = { ...payload(draft), id: type, enabled: true };
    assert.equal(tag.group, 'BONUS');
    assert.equal(tag.currency, 'VND');
    assert.equal(tag.cadence, 'ONCE');
    assert.equal(tag.applyCutoff, false);
    assert.equal(draftIssue(draft, [tag]), 'existing');
    assert.deepEqual(payload(tagDraft(tag)), payload(draft));
    return tag;
  });
  assert.equal(tags[0].settlement, salary13.settlement);
  assert.equal(tags[1].settlement, red.settlement);
  assert.deepEqual(
    tags[1].rates.map((r) => r.amount),
    ['20000000'],
  );
  const roster = [employee('2026-07-01')];
  const plans = [
    planFor(tags[0], roster, { ...fresh(), scope: 'paste', paste: 'NV0\t30000000' }, false),
    planFor(tags[1], roster, { ...fresh(), scope: 'paste', paste: 'NV0;01/09/2026' }, false),
  ];
  const assignments = buildOperations(plans, { group }).map(({ body, tagId }) => ({
    ...body.rows[0],
    tagId,
    rateKey: body.rateKey,
  }));
  const period = '2026-12';
  const pay = computePayTagPayroll({ period, tags, assignments: [...assignments, ...assignments] });
  assert.equal(pay.allowanceLines.length, 2);
  assert.equal(pay.raiseTotal, 0);
  const estimate = estimateProvisionalPayroll({
    period,
    baseSalary: 30000000,
    items: [],
    tagAllowanceLines: pay.allowanceLines,
  });
  assert.equal(estimate.gross, 30000000 + Math.round((30000000 * 184) / 365) + 10082192);
  assert.equal(
    computePayTagPayroll({ period, tags, assignments, terminatedAt: '2026-11-30' }).allowanceTotal,
    0,
  );
});

test('HR can exclude an ineligible pasted person without losing edits to the other employees', () => {
  const roster = [employee('2026-06-01'), { ...people[1], hiredAt: '2026-10-04' }];
  const draft = {
    ...fresh(),
    scope: 'paste',
    paste: 'NV0\t30000000\nNV1\t26000000',
    bases: { NV0: '31000000' },
  };
  assert.equal(planFor(salary13, roster, draft, false).missing, 1);
  const plan = planFor(salary13, roster, { ...draft, toggled: ['NV1'] }, false);
  assert.equal(plan.missing, 0);
  assert.equal(plan.chosen.length, 1);
  assert.equal(plan.ready[0].yearEnd.basis, '31000000');
  assert.equal(plan.rows[1].selected, false);
  assert.equal(plan.rows[1].pasted, true);
});

test('a pasted date cannot become a salary and partial data cannot enter the bulk payload', () => {
  for (const paste of [
    'NV0\t01/06/2026',
    'NV0\t31/02/2026\t30000000',
    'NV0,01/06/2026,30,000,000',
    'NV0\t\t30000000.1',
  ]) {
    const plan = planFor(salary13, [employee('2026-06-01')], { ...fresh(), scope: 'paste', paste }, false);
    assert.ok(plan.missing || plan.issues.length);
    assert.deepEqual(buildOperations([plan], { group }), []);
  }
  const roster = [employee('2026-07-01'), { ...people[1], hiredAt: '2025-10-18' }];
  const draft = { ...fresh(), scope: 'all', days: { NV0: '2026-09-01', NV1: '2025-12-01' } };
  const tag = { ...red, rates: [...red.rates, { key: 'YEAR_2', label: '2', amount: '24000000' }] };
  const batches = buildOperations([planFor(tag, roster, draft, false)], { group });
  assert.deepEqual(
    batches.map(({ body }) => [body.rateKey, body.rows[0].yearEndAmount]),
    [
      ['YEAR_1', '10082192'],
      ['YEAR_2', '24000000'],
    ],
  );
});

test('13th salary takes the verified December salary, not a fixed amount or the current salary', () => {
  const plan = planFor(salary13, [employee('2026-06-01')], { ...fresh(), bases: { NV0: '30000000' } }, true);
  const row = plan.ready[0];
  assert.equal(row.yearEnd.days, 214);
  assert.equal(firstPayment(salary13, row).amount, 17589041);
  assert.equal(firstPayment(salary13, row).date, '2027-01-15');
  const body = buildOperations([plan], { employeeId: '0' })[0].body.rows[0];
  assert.deepEqual(body, {
    employeeCode: 'NV0',
    anchorOn: '2026-06-01',
    yearEndHireOn: '2026-06-01',
    yearEndBasis: '30000000',
    yearEndAmount: '17589041',
  });
  const assignments = [{ ...body, tagId: salary13.id }];
  const payroll = (period) =>
    computePayTagPayroll({ period, tags: [salary13], assignments, baseSalary: 45000000 });
  assert.equal(payroll('2026-06').allowanceTotal, 0);
  assert.equal(payroll('2026-12').allowanceTotal, 17589041);
  assert.equal(payroll('2027-01').allowanceTotal, 0);
  assert.equal(nextPayTagPeriod(salary13, body.anchorOn, '2026-09'), '2026-12');
  assert.equal(nextPayTagPeriod(salary13, body.anchorOn, '2027-01'), null);
});

test('90 inclusive calendar days qualify, 89 do not; earlier employment is capped at 365', () => {
  const row = (hire, value = '36500000') =>
    planFor(salary13, [employee(hire)], { ...fresh(), bases: { NV0: value } }, true).rows[0];
  assert.equal(row('2026-10-03').yearEnd.amount, 9000000);
  assert.equal(row('2026-10-04').error, 'yearEndShort');
  assert.equal(row('2024-02-29').yearEnd.amount, 36500000);
  assert.equal(row('2026-01-01').yearEnd.amount, 36500000);
  assert.equal(row('2026-01-01', '').error, 'yearEndBasis');
  assert.equal(row('2026-01-01', '-1').error, 'yearEndBasis');
  assert.equal(row('2026-01-01', '999999999999999').yearEnd.amount, 999999999999999);
});

test('red envelope requires confirmation but includes probation and uses the matching tenure only', () => {
  const plan = (day, hire = '2026-07-01', tag = red) =>
    planFor(tag, [employee(hire)], { ...fresh(), days: { NV0: day } }, true);
  assert.equal(plan('').rows[0].error, 'missing');
  assert.equal(plan('2026-06-30').rows[0].error, 'before');
  assert.equal(plan('2027-01-01').rows[0].error, 'yearEndLate');
  assert.equal(plan('2026-12-31').ready[0].yearEnd.days, 184);
  const ok = plan('2026-09-01');
  assert.equal(firstPayment(red, ok.ready[0]).amount, 10082192);
  const { body } = buildOperations([ok], { group })[0];
  assert.equal(body.rateKey, 'YEAR_1');
  assert.equal(body.rows[0].anchorOn, '2026-09-01');
  assert.equal(body.rows[0].yearEndHireOn, '2026-07-01');
  assert.equal(body.rows[0].yearEndAmount, '10082192');
  assert.equal(plan('2025-12-31', '2025-11-01').rows[0].error, 'yearEndTier');
  const more = { ...red, rates: [...red.rates, { key: 'YEAR_2', label: '2', amount: '27000000' }] };
  assert.equal(plan('2025-12-31', '2025-11-01', more).ready[0].yearEnd.amount, 27000000);
  const saved = { ...body.rows[0], tagId: red.id, rateKey: body.rateKey };
  const changed = { ...red, rates: [{ ...red.rates[0], amount: '10000000' }] };
  const payroll = computePayTagPayroll({ period: '2026-12', tags: [changed], assignments: [saved] });
  assert.equal(payroll.allowanceTotal, 10082192);
  assert.equal(
    computePayTagPayroll({
      period: '2026-12',
      tags: [red],
      assignments: [{ tagId: red.id, anchorOn: '2026-12-31', rateKey: 'YEAR_1' }],
    }).allowanceTotal,
    0,
  );
});

test('paste and personal correction keep December salary tied to the employee', () => {
  const paste = 'Mã NV\tNgày nhận việc\tLương tháng 12\nNV0\t01/06/2026\t30000000';
  const plan = planFor(salary13, [employee('2026-05-01')], { ...fresh(), scope: 'paste', paste }, false);
  assert.deepEqual(plan.issues, []);
  const body = buildOperations([plan], { group })[0].body.rows[0];
  const saved = employee('2026-05-01', [{ ...body, tagId: salary13.id }]);
  assert.equal(planFor(salary13, [saved], fresh(), true).keep, 1);
  const correction = planFor(salary13, [saved], { ...fresh(), bases: { NV0: '31000000' } }, true);
  const edit = buildOperations([correction], { employeeId: '0' })[0];
  assert.equal(edit.body.previousYearEndBasis, '30000000');
  assert.equal(edit.body.yearEndBasis, '31000000');
  assert.equal(edit.body.yearEndAmount, String(Math.round((31000000 * 214) / 365)));
});

test('18 Dec + six months after cutoff earns July payroll, paid on 15 August', () => {
  const form = { ...newDraft('six'), amount: '3000000' };
  const tag = { ...payload(form), id: 'six', enabled: true };
  const draft = { ...fresh(), days: { NV0: '2026-12-18' } };
  const plan = planFor(tag, [people[0]], draft, true);
  const first = firstPayment(tag, plan.ready[0]);
  assert.equal(first.period, '2027-07');
  assert.equal(first.date, '2027-08-15');
  assert.equal(first.amount, 3000000);
  assert.equal(previewRows(form, '2026-12-18', '')[0].period, first.period);
});

test('pasted calculation dates determine the first six-month payment, never replacing the saved inputs', () => {
  const tag = { ...payload({ ...newDraft('six'), amount: '100' }), id: 'six', enabled: true };
  const plan = planFor(
    tag,
    people.slice(0, 2),
    {
      ...fresh(),
      scope: 'paste',
      paste: 'Mã nhân viên\tNgày bắt đầu tính\nNV0\t15/06/2026\nNV1\t16/06/2026',
    },
    false,
  );
  assert.deepEqual(
    plan.ready.map((row) => firstPayment(tag, row)?.date),
    ['2027-01-15', '2027-02-15'],
  );
  assert.deepEqual(
    plan.ready.map((row) => firstPayment(tag, row)?.waitMonths),
    [6, 6],
  );
  assert.deepEqual(
    plan.ready.map((row) => firstPayment(tag, row)?.shiftedAfter),
    [null, 15],
  );
  assert.deepEqual(
    buildOperations([plan], { group })[0].body.rows.map((row) => row.anchorOn),
    ['2026-06-15', '2026-06-16'],
  );
});

test('first payment follows the tag schedule, selected rate and individual cutoff', () => {
  const show = (type, changes = {}, day = '2026-12-20', cutoffDay = 15) => {
    const form = { ...newDraft(type), amount: '100', ...changes };
    const tag = { ...payload(form), id: type, enabled: true };
    const person = { ...people[0], cutoffDay };
    const plan = planFor(tag, [person], { ...fresh(), days: { NV0: day }, level: 'B' }, true);
    return firstPayment(tag, plan.rows[0]);
  };
  assert.equal(show('monthly', { startAfterMonths: '3' }).date, '2027-05-15');
  assert.equal(show('monthly', {}, '2026-12-20', 20).period, '2026-12');
  assert.equal(show('monthly', {}, '2026-12-20', 20).date, '2027-01-15');
  assert.equal(show('monthly', { applyCutoff: false }, '2026-12-31').period, '2026-12');
  assert.equal(show('monthly', { applyCutoff: false }, '2026-12-31').date, '2027-01-15');
  assert.equal(
    show('steps', { installments: [{ monthsAfterAnchor: '2', amount: '90' }] }).date,
    '2027-03-15',
  );
  assert.equal(show('once', { halfIfAfterCutoff: true }).amount, 50);
  assert.equal(show('raise', { halfIfAfterCutoff: true }).date, '2027-01-15');
  assert.equal(show('meal', { amount: '3000000' }).date, '2027-02-15');
  assert.equal(show('meal', { amount: '3000000' }).amount, 3000000);
  assert.equal(show('meal', { amount: '3000000' }, '2026-12-10').period, '2027-01');
  assert.equal(show('meal', { amount: '3000000' }, '2026-12-10').amount, 3000000);
  assert.equal(
    show('monthly', { multiple: true, rates: [{ key: 'B', label: 'B', amount: '300' }] }).amount,
    300,
  );
  assert.equal(show('monthly', {}, '2026-02-29'), null);
  assert.equal(show('monthly', {}, '2023-01-01'), null);
});

test('a meal ending in the promotion month pays nothing from the monthly tag', () => {
  const tag = { ...meal, enabled: true };
  const previous = { tagId: tag.id, anchorOn: '2026-12-20', endedOn: '2026-12-23' };
  const person = { ...people[0], payTagAssignments: [previous] };
  const plan = planFor(tag, [person], fresh(), true);
  assert.equal(firstPayment(tag, plan.rows[0]), null);
});

test('meal preview skips the promotion month and pays the full monthly amount after that', () => {
  const preview = (day) => previewRows(tagDraft(meal), day, '').map((row) => row.amount);
  assert.deepEqual(preview('2026-12-01'), [0, 3000000]);
  assert.deepEqual(preview('2026-12-10'), [0, 3000000]);
  assert.deepEqual(preview('2026-12-15'), [0, 3000000]);
  assert.deepEqual(preview('2026-12-20'), [0, 3000000]);
  assert.deepEqual(preview('2024-02-29'), [0, 3000000]);
});

test('installments, raises, delays, semiannual and single payments use their respective schedules', () => {
  const preview = (kind, changes = {}) =>
    previewRows({ ...newDraft(kind), amount: '100', ...changes }, '2026-12-20', '');
  assert.equal(preview('monthly', { startAfterMonths: '120' })[0].period, '2037-01');
  assert.equal(preview('six')[0].period, '2027-07');
  assert.deepEqual(preview('once', { halfIfAfterCutoff: true }), [{ period: '2026-12', amount: 50 }]);
  assert.deepEqual(
    preview('raise', { halfIfAfterCutoff: true }).map((r) => r.amount),
    [50, 100],
  );
  const installments = ['0', '4'].map((monthsAfterAnchor) => ({ monthsAfterAnchor, amount: '10' }));
  assert.deepEqual(
    preview('steps', { installments }).map((r) => r.period),
    ['2026-12', '2027-04'],
  );
  assert.deepEqual(
    payload({ ...newDraft('steps'), installments: [...installments].reverse() }).installments.map(
      (row) => row.monthsAfterAnchor,
    ),
    [0, 4],
  );
  assert.equal(preview('steps', { installments, applyCutoff: true })[0].period, '2027-01');
  assert.equal(
    ruleIssue({ ...newDraft('steps'), installments: [installments[0], installments[0]] }),
    'repeatMonth',
  );
});

test('date sources are per tag and per person; blank and invalid sheet dates are distinct', () => {
  const person = [people[0]];
  const hire = { ...meal, settlement: 'STANDARD', anchorType: 'HIRE' };
  assert.equal(planFor(hire, person, fresh(), true).ready[0].day, '2025-01-01');
  assert.equal(planFor(meal, person, fresh(), true).missing, 1);
  const paste =
    'Mã NV\tNgày\nnv0\t20/12/2026\nNV1\t31/02/2026\nNV2\t\nNV3\t01/01/2024\nNV0\t\nZZ99\t\nNV4\t1\t2';
  const plan = planFor(meal, people, { ...fresh(), scope: 'paste', paste }, false);
  assert.deepEqual(
    plan.issues.map((i) => i.reason),
    ['duplicate', 'outside', 'columns'],
  );
  assert.equal(plan.ready[0].day, '2026-12-20');
  assert.deepEqual(
    plan.chosen.map((r) => r.error),
    ['', 'invalid', 'missing', 'before'],
  );
  assert.equal(
    planFor(hire, person, { ...fresh(), scope: 'paste', paste: 'NV0\t31/02/2026' }, false).missing,
    1,
  );
});

test('one employee can receive different tags on different days without guessing legacy dates', () => {
  const person = [people[0]];
  const legacy = { ...meal, id: 'legacy', settlement: 'STANDARD', anchorType: null };
  assert.equal(planFor(legacy, person, fresh(), true).missing, 1);
  const operations = buildOperations(
    [
      planFor(legacy, person, { ...fresh(), days: { NV0: '2026-01-04' } }, true),
      planFor(meal, person, { ...fresh(), days: { NV0: '2026-05-18' } }, true),
    ],
    { employeeId: person[0].id },
  );
  assert.deepEqual(
    operations.map((op) => [op.tagId, op.body.rows[0].anchorOn]),
    [
      ['legacy', '2026-01-04'],
      ['meal', '2026-05-18'],
    ],
  );
});

test('assignment batches preserve the group, rate and exclusions for a large roster', () => {
  const rates = [
    { key: 'A', label: 'A', amount: '1' },
    { key: 'B', label: 'B', amount: '2' },
  ];
  const form = { ...newDraft('monthly'), multiple: true, rates, anchorType: 'HIRE' };
  assert.equal(previewRows(form, '2026-01-01', 'B')[0].amount, 2);
  const tag = { ...payload(form), id: 't' };
  const draft = { ...fresh(), scope: 'all', toggled: ['NV0'], level: 'A', levels: { NV1: 'B' } };
  const plan = planFor(tag, people, draft, false);
  const ops = buildOperations([plan], { group });
  assert.ok(
    ops.every(
      (o) => o.body.workMode === 'OFFLINE' && o.body.departmentCode === 'SALE' && o.body.rows.length <= 100,
    ),
  );
  assert.equal(ops.flatMap((o) => o.body.rows).length, 1016);
  assert.deepEqual(ops.find((o) => o.body.rateKey === 'B').body.rows, [
    { employeeCode: 'NV1', anchorOn: '2025-01-01' },
  ]);
  assert.ok(ops.every((o) => o.body.rows.every((r) => r.employeeCode !== 'NV0')));
  const prior = { tagId: tag.id, rateKey: 'A', anchorOn: '2025-03-01' };
  const person = [{ ...people[1], payTagAssignments: [prior] }];
  const correction = buildOperations([planFor(tag, person, draft, true)], { employeeId: '1' });
  assert.deepEqual(correction[0].body, {
    previousRateKey: 'A',
    rateKey: 'B',
    previousAnchorOn: prior.anchorOn,
    anchorOn: prior.anchorOn,
  });
});

test('group never overwrites a tag; personal edits carry previous values and respect the end date', () => {
  const prior = { tagId: meal.id, anchorOn: '2026-01-02', endedOn: '2026-12-15' };
  const person = [{ ...people[0], payTagAssignments: [prior] }];
  const draft = { ...fresh(), scope: 'all', days: { NV0: '2026-02-01' } };
  assert.equal(planFor(meal, person, draft, false).keep, 1);
  const edits = buildOperations([planFor(meal, person, draft, true)], { employeeId: 'id' });
  assert.equal(edits[0].type, 'correct');
  assert.equal(edits[0].body.previousAnchorOn, prior.anchorOn);
  assert.equal(edits[0].body.anchorOn, '2026-02-01');
  assert.equal(planFor(meal, person, { ...draft, days: { NV0: '2026-12-16' } }, true).rows[0].error, 'after');
});

test('provisional payroll converts USD penalties at the period rate', () => {
  const input = {
    period: '2026-12',
    baseSalary: '31000000',
    items: [
      { payItemTypeCode: 'PENALTY', status: 'APPROVED', period: '2026-12', amount: '2', currency: 'USD' },
      { payItemTypeCode: 'PENALTY', status: 'APPROVED', period: '2026-12', amount: '50000', currency: 'VND' },
    ],
  };
  assert.equal(estimateProvisionalPayroll({ ...input, fxRate: 26500 }).penalty, 103000);
  assert.equal(estimateProvisionalPayroll(input).penalty, 50000);
});
