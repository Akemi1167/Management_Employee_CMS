// Opt-in integration test. Pass the checkout containing the Nest service.
// This only instantiates the service with in-memory repositories (no application or DB).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { build } from 'vite';

const root = resolve(process.argv[2]);
const api = createRequire(`${root}/package.json`);
api('ts-node').register({
  project: `${root}/tsconfig.json`,
  transpileOnly: true,
  compilerOptions: { rootDir: root },
});
api('reflect-metadata');
const { Types } = api('mongoose');
const { plainToInstance } = api('class-transformer');
const { validateSync } = api('class-validator');
const { PERMISSION } = api('./src/common/constants/permissions');
const { PayTagsService } = api('./src/pay-tags/pay-tags.service');
const dto = api('./src/pay-tags/dto/pay-tag.dto');
const actor = {
  userId: new Types.ObjectId(),
  username: 'test',
  roles: [],
  permissions: [PERMISSION.EMPLOYEE_UPDATE, PERMISSION.EMPLOYEE_READ, PERMISSION.EMPLOYEE_SALARY_READ],
  dataScope: { allEmployees: true, departmentCodes: [], regionCodes: [], employeeIds: [] },
};
const group = { departmentCode: 'SALE', workMode: 'OFFLINE' };
const policies = { rosterCutoffs: async () => ({ groupDay: 15, overrides: new Map() }) };
const query = (value) => ({
  exec: async () => value,
  select() {
    return this;
  },
  sort() {
    return this;
  },
  lean() {
    return this;
  },
});
function validate(type, input) {
  const body = plainToInstance(type, JSON.parse(JSON.stringify(input)));
  const errors = validateSync(body, { whitelist: true, forbidNonWhitelisted: true });
  assert.deepEqual(errors, []);
  return body;
}
async function load(name) {
  const result = await build({
    logLevel: 'silent',
    build: { write: false, lib: { entry: `src/pages/pay-tags/${name}.ts`, formats: ['es'] } },
  });
  return import(`data:text/javascript;base64,${Buffer.from(result[0].output[0].code).toString('base64')}`);
}
const { newDraft, payload } = await load('tag-builder-model');
const { fresh, planFor, buildOperations, firstPayment } = await load('assignment-model');
for (const [type, hiredOn, expected] of [
  ['thirteenth', '2026-06-01', '17589041'],
  ['redEnvelope', '2026-07-01', '10082192'],
]) {
  const person = {
    ...group,
    _id: new Types.ObjectId(),
    employeeCode: 'NV01',
    employmentStatus: 'ACTIVE',
    fullName: 'Test',
    hiredAt: new Date(hiredOn),
    payTagAssignments: [],
  };
  let stored;
  const tags = {
    exists: async () => null,
    create: async (fields) => (stored = { ...fields, _id: new Types.ObjectId() }),
    findById: () => query(stored),
  };
  const employees = {
    find: () => query([person]),
    findOne: () => query(person),
    updateOne: (_, update) => {
      if (update.$push) person.payTagAssignments.push(update.$push.payTagAssignments);
      return query({ modifiedCount: 1 });
    },
  };
  const service = new PayTagsService(tags, employees, { record: async () => {} }, policies);
  const tag = await service.create(validate(dto.UpsertPayTagDto, payload(newDraft(type))), actor);
  const roster = async () => (await service.roster(group, actor)).items;
  const draft = {
    ...fresh(),
    scope: 'paste',
    paste: type === 'thirteenth' ? 'NV01\t30000000' : 'NV01\t01/09/2026',
  };
  const plan = planFor(tag, await roster(), draft, false);
  const [{ body }] = buildOperations([plan], { group });
  const preview = await service.previewBulk(tag.id, validate(dto.BulkPayTagPreviewDto, body), actor);
  assert.equal(preview.rows[0].status, 'ASSIGNED');
  assert.equal(preview.rows[0].yearEndAmount, expected);
  assert.equal(preview.rows[0].anchorOn, plan.ready[0].day);
  const reason = 'Review 2026 annual benefits';
  const applied = await service.assignBulk(
    tag.id,
    validate(dto.BulkPayTagAssignDto, { ...body, reason }),
    actor,
    {},
  );
  assert.equal(applied.counts.ASSIGNED, 1);
  const after = await roster();
  const saved = planFor(tag, after, fresh(), true).rows[0];
  assert.equal(saved.old, true);
  assert.equal(firstPayment(tag, saved).amount, Number(expected));
  const next = type === 'thirteenth' ? { bases: { NV01: '32000000' } } : { days: { NV01: '2026-09-10' } };
  const edited = planFor(tag, after, { ...fresh(), ...next }, true);
  const [edit] = buildOperations([edited], { employeeId: after[0].id });
  const correction = validate(dto.CorrectPayTagAssignmentDto, { ...edit.body, reason });
  await service.correctAssignment(after[0].id, tag.id, correction, actor, {});
  console.log(type, expected, 'created, previewed, assigned, reloaded and corrected');
}
