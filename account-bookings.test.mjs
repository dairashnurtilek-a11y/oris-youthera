import test from 'node:test';
import assert from 'node:assert/strict';
import {connect} from './local-db.mjs';
import {handleApi} from './api.mjs';

function fixture(t) {
  const env = {DB: connect(':memory:'), APP_SECRET: 'account-test-only-'.repeat(4)};
  const origin = 'http://localhost';
  t.after(() => env.DB.close());

  async function call(route, {body, cookie, token} = {}) {
    const headers = new Headers();
    if (body !== undefined) {
      headers.set('Content-Type', 'application/json');
      headers.set('Origin', origin);
    }
    if (cookie) headers.set('Cookie', cookie);
    if (token) headers.set('Authorization', 'Bearer ' + token);
    const response = await handleApi(new Request(origin + '/api/' + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    }), env);
    return {
      code: response.status,
      data: await response.json(),
      cookie: response.headers.get('Set-Cookie')?.split(';')[0]
    };
  }

  async function register(username) {
    const credentials = {username, password: 'demo-private-password-2026'};
    const result = await call('auth/register', {body: credentials});
    assert.ok([200, 201].includes(result.code), JSON.stringify(result.data));
    assert.ok(result.cookie, 'Registration should establish a session');
    return {credentials, cookie: result.cookie};
  }

  function bookingFields(slotId = 'guide') {
    return {slotId, grade: 10, nickname: 'Demo student', contact: 'demo-contact', requestId: crypto.randomUUID()};
  }

  return {env, call, register, bookingFields};
}

test('account bookings persist across sessions and isolate users, while guest bookings stay accessible', async t => {
  const {call, register, bookingFields} = fixture(t);
  const first = await register('first-account');
  const other = await register('other-account');
  const fields = bookingFields();

  const created = await call('bookings', {body: fields, cookie: first.cookie});
  assert.equal(created.code, 201);
  assert.equal(created.data.accountOwned, true);
  assert.equal(created.data.token, undefined, 'Account booking should not expose a guest bearer token');
  const id = created.data.bookingId;
  assert.ok(id);

  const mine = await call('account/bookings', {cookie: first.cookie});
  assert.equal(mine.code, 200);
  assert.equal(mine.data.bookings.length, 1);
  assert.equal(mine.data.bookings[0].id, id);
  for (const privateKey of ['token', 'token_hash', 'nickname', 'contact', 'request_hash']) {
    assert.equal(mine.data.bookings[0][privateKey], undefined);
  }
  assert.deepEqual((await call('account/bookings', {cookie: other.cookie})).data.bookings, []);
  assert.equal((await call('account/bookings')).code, 403);
  assert.equal((await call('account/booking?id=' + id, {cookie: other.cookie})).code, 403);
  assert.equal((await call('account/booking?id=' + id)).code, 403);
  assert.equal((await call('booking', {token: id})).code, 403);

  const logout = await call('auth/logout', {cookie: first.cookie, body: {}});
  assert.equal(logout.code, 200);
  assert.equal((await call('account/booking?id=' + id, {cookie: first.cookie})).code, 403);
  const loggedIn = await call('auth/login', {body: first.credentials});
  assert.equal(loggedIn.code, 200);
  assert.ok(loggedIn.cookie);
  assert.notEqual(loggedIn.cookie, first.cookie);
  const persisted = await call('account/booking?id=' + id, {cookie: loggedIn.cookie});
  assert.equal(persisted.code, 200);
  assert.equal(persisted.data.accountOwned, true);
  assert.equal(persisted.data.status, 'pending');
  assert.equal(persisted.data.contact, undefined);
  assert.equal((await call('account/bookings', {cookie: loggedIn.cookie})).data.bookings[0].id, id);

  const guestFields = bookingFields();
  const guest = await call('bookings', {body: guestFields});
  assert.equal(guest.code, 201);
  assert.ok(guest.data.token);
  assert.equal(guest.data.bookingId, undefined);
  const guestStatus = await call('booking', {token: guest.data.token});
  assert.equal(guestStatus.code, 200);
  assert.equal(guestStatus.data.accountOwned, false);
  assert.equal((await call('bookings', {body: guestFields})).data.token, guest.data.token);
  assert.equal((await call('bookings', {body: guestFields, cookie: other.cookie})).code, 409);
  assert.equal((await call('account/bookings', {cookie: loggedIn.cookie})).data.bookings.length, 1);
});

test('account booking retries are scoped, concurrent duplicate reservations do not consume extra seats', async t => {
  const {call, register, bookingFields} = fixture(t);
  const first = await register('retry-user');
  const other = await register('different-user');
  const fields = bookingFields();
  const initial = (await call('slots')).data.slots.find(slot => slot.id === fields.slotId).available;

  const responses = await Promise.all([
    call('bookings', {body: fields, cookie: first.cookie}),
    call('bookings', {body: fields, cookie: first.cookie})
  ]);
  assert.deepEqual(responses.map(response => response.code), [201, 201]);
  assert.equal(responses[0].data.bookingId, responses[1].data.bookingId);
  const id = responses[0].data.bookingId;

  const duplicate = await call('bookings', {body: bookingFields(), cookie: first.cookie});
  assert.equal(duplicate.code, 409);
  assert.equal(duplicate.data.error, 'alreadyBooked');
  for (const cookie of [other.cookie, undefined]) {
    const stolen = await call('bookings', {body: fields, cookie});
    assert.equal(stolen.code, 409);
    assert.equal(stolen.data.bookingId, undefined);
    assert.equal(stolen.data.token, undefined);
    assert.equal(stolen.data.demoOrgToken, undefined);
  }
  const after = (await call('slots')).data.slots.find(slot => slot.id === fields.slotId).available;
  assert.equal(after, initial - 1);

  const cancelled = await call('org/action', {
    token: responses[0].data.demoOrgToken, body: {id, action: 'cancel'}
  });
  assert.equal(cancelled.code, 200);
  const rebooked = await call('bookings', {body: bookingFields(), cookie: first.cookie});
  assert.equal(rebooked.code, 201);
  assert.notEqual(rebooked.data.bookingId, id);

  const parallel = await Promise.all(Array.from({length: 3}, () =>
    call('bookings', {body: bookingFields('developer'), cookie: first.cookie})
  ));
  assert.deepEqual(parallel.map(response => response.code).sort(), [201, 409, 409]);
  assert.ok(parallel.filter(response => response.code === 409)
    .every(response => response.data.error === 'alreadyBooked'));
});

test('account feedback is authorized and anonymous, and only a visited booking can respond once', async t => {
  const {env, call, register, bookingFields} = fixture(t);
  const first = await register('feedback-user');
  const other = await register('unrelated-user');
  const result = await call('bookings', {body: bookingFields(), cookie: first.cookie});
  assert.equal(result.code, 201);
  const {bookingId, demoOrgToken} = result.data;
  const body = {bookingId, learned: 'yes', clear: 'partly', next: 'no'};

  assert.equal((await call('feedback', {body, cookie: first.cookie})).code, 409);
  assert.equal((await call('feedback', {body, cookie: other.cookie})).code, 403);
  assert.equal((await call('feedback', {body})).code, 403);
  for (const action of ['confirm', 'visit']) {
    assert.equal((await call('org/action', {body: {id: bookingId, action}, token: demoOrgToken})).code, 200);
  }
  const submissions = await Promise.all([
    call('feedback', {body, cookie: first.cookie}),
    call('feedback', {body, cookie: first.cookie})
  ]);
  assert.deepEqual(submissions.map(response => response.code).sort(), [200, 409]);
  const status = await call('account/booking?id=' + bookingId, {cookie: first.cookie});
  assert.equal(status.data.status, 'visited');
  assert.equal(status.data.feedbackDone, true);
  const feedback = env.DB.prepare('SELECT * FROM feedback').all().results.map(row => ({...row}));
  assert.deepEqual(feedback, [{learned: 'yes', clear: 'partly', next: 'no', demo: 1}]);
  const org = await call('org/list', {body: {}, token: demoOrgToken});
  assert.equal(org.data.bookings[0].nickname, '');
  assert.equal(org.data.bookings[0].contact, '');
});
