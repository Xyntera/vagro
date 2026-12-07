// #24: once the rider is in the driver's car, the only chip is "Riding with <driver>".
// Later polls leave the "<driver> is coming" status chip off. Get out, Cancel and Done
// leave no chip for the trip that just ended.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sharedTaxiApplyPoll, sharedTaxiBoard, sharedTaxiCancel, sharedTaxiRideChip } from '../../public/shared-taxi-chip.js';

const driver = { driver: 'p_drv', driverName: 'Explorer2739' };
const idle = { req: false, drvId: null, drvName: null, aboard: false, last: null, rideId: null, drivingTaxi: false };

function labels(step) { return step.status ? step.status.buttons.map(b => b.label) : null; }

test('waiting and accepted trips show the status chip before anyone is aboard', () => {
  const waiting = sharedTaxiApplyPoll({ ...idle, req: true }, { mine: { driver: null, driverName: null } }, 0, 0);
  assert.equal(waiting.status.text, 'Waiting for a driver');
  assert.deepEqual(labels(waiting), ['Cancel']);
  assert.equal(waiting.endRide, false);

  const coming = sharedTaxiApplyPoll(waiting.local, { mine: driver }, 0, 0);
  assert.equal(coming.status.text, 'Explorer2739 is coming');
  assert.deepEqual(labels(coming), ['Get in', 'Cancel']);
  assert.equal(coming.local.drvId, 'p_drv');
  assert.equal(coming.local.aboard, false);
});

test('Get in hides the coming chip for the whole ride, including a later poll', () => {
  let local = { ...idle, req: true, drvId: 'p_drv', drvName: 'Explorer2739', rideId: null };
  assert.equal(sharedTaxiBoard(local).aboard, false);
  local = { ...local, rideId: 'p_drv' };
  const boarded = sharedTaxiBoard(local);
  assert.equal(boarded.aboard, true);
  assert.equal(boarded.drvId, 'p_drv');
  local = { ...local, aboard: true };

  const riding = sharedTaxiApplyPoll(local, { mine: driver, assigned: null, open: [] }, 1, 1);
  assert.equal(riding.status, null);
  assert.equal(riding.endRide, false);
  assert.equal(riding.toast, null);
  assert.equal(riding.local.aboard, true);
  assert.equal(riding.local.req, true);

  const again = sharedTaxiApplyPoll(riding.local, { mine: driver }, 2, 2);
  assert.equal(again.status, null);
  assert.equal(again.local.aboard, true);
  const ride = sharedTaxiRideChip('Explorer2739');
  assert.equal(ride.text, 'Riding with Explorer2739');
  assert.deepEqual(ride.buttons.map(b => b.label), ['Get out']);
});

test('a poll that started before Get in, Get out, Cancel or Done does not restore the coming chip', () => {
  const coming = { ...idle, req: true, drvId: 'p_drv', drvName: 'Explorer2739' };
  const stale = sharedTaxiApplyPoll(coming, { mine: driver }, 0, 1);
  assert.equal(stale.ignore, true);
  assert.equal(stale.status, undefined);
});

test('Get out of the assigned driver cancels that trip and the next poll shows no chip', () => {
  const riding = { ...idle, req: true, drvId: 'p_drv', drvName: 'Explorer2739', aboard: true, rideId: 'p_drv' };
  const out = sharedTaxiCancel(riding);
  assert.equal(out.endRide, true);
  assert.equal(out.local.req, false);
  assert.equal(out.local.aboard, false);
  assert.equal(out.local.drvId, null);

  const poll = sharedTaxiApplyPoll({ ...idle, ...out.local, rideId: null }, { mine: null, assigned: null, open: [] }, 3, 3);
  assert.equal(poll.status, null);
  assert.equal(poll.toast, null);
  assert.equal(poll.endRide, false);
});

test('Get out of a different ride leaves the shared taxi coming chip alone', () => {
  const alongside = { ...idle, req: true, drvId: 'p_drv', drvName: 'Explorer2739', rideId: 'p_friend' };
  assert.equal(sharedTaxiBoard(alongside).aboard, false);
  const out = sharedTaxiCancel(alongside);
  assert.equal(out.endRide, false);
  const stillComing = sharedTaxiApplyPoll(alongside, { mine: driver }, 0, 0);
  assert.equal(stillComing.status.text, 'Explorer2739 is coming');
});

test('Cancel before boarding clears the status chip and does not end a ride', () => {
  const coming = { ...idle, req: true, drvId: 'p_drv', drvName: 'Explorer2739', rideId: null };
  const cancelled = sharedTaxiCancel(coming);
  assert.equal(cancelled.endRide, false);
  assert.deepEqual(cancelled.local, { req: false, drvId: null, drvName: null, aboard: false, last: null });
  const poll = sharedTaxiApplyPoll({ ...idle, ...cancelled.local }, { mine: driver }, 1, 1);
  assert.equal(poll.status, null);
  assert.equal(poll.toast, null);
});

test('Cancel while aboard clears the ride as well as the status chip', () => {
  const riding = { ...idle, req: true, drvId: 'p_drv', drvName: 'Explorer2739', aboard: true, rideId: 'p_drv' };
  const cancelled = sharedTaxiCancel(riding);
  assert.equal(cancelled.endRide, true);
  assert.equal(cancelled.local.aboard, false);
  assert.equal(cancelled.local.req, false);
});

test('driver Done while the rider is aboard ends the ride and shows no status chip', () => {
  const riding = { ...idle, req: true, drvId: 'p_drv', drvName: 'Explorer2739', aboard: true, rideId: 'p_drv' };
  const ended = sharedTaxiApplyPoll(riding, { mine: null, assigned: null, open: [] }, 4, 4);
  assert.equal(ended.status, null);
  assert.equal(ended.endRide, true);
  assert.equal(ended.toast, 'Ride ended.');
  assert.equal(ended.local.req, false);
  assert.equal(ended.local.aboard, false);
  assert.equal(ended.local.drvId, null);
});

test('driver Done before Get in clears the coming chip without a ride to end', () => {
  const coming = { ...idle, req: true, drvId: 'p_drv', drvName: 'Explorer2739' };
  const ended = sharedTaxiApplyPoll(coming, { mine: null }, 0, 0);
  assert.equal(ended.status, null);
  assert.equal(ended.endRide, false);
  assert.equal(ended.toast, 'Ride ended.');
  assert.equal(ended.local.drvId, null);
});

test('a request that expires before a driver accepts still says nobody came', () => {
  const waiting = { ...idle, req: true };
  const expired = sharedTaxiApplyPoll(waiting, { mine: null }, 0, 0);
  assert.equal(expired.toast, 'No driver came. Try again.');
  assert.equal(expired.status, null);
  assert.equal(expired.endRide, false);
});

test('driver pickup chip clears after Done and comes back only if the assignment is still there', () => {
  const driving = { ...idle, drivingTaxi: true, last: 'p_rider' };
  const live = sharedTaxiApplyPoll(driving, { mine: null, assigned: { rider: 'p_rider', name: 'RiderOn' }, open: [] }, 0, 0);
  assert.equal(live.status.text, 'Pick up RiderOn');
  assert.deepEqual(labels(live), ['Done']);

  const cleared = sharedTaxiApplyPoll({ ...driving, last: null }, { mine: null, assigned: null, open: [] }, 1, 1);
  assert.equal(cleared.status, null);
  assert.equal(cleared.local.last, null);

  const recovered = sharedTaxiApplyPoll({ ...driving, last: null }, { assigned: { rider: 'p_rider', name: 'RiderOn' }, open: [] }, 2, 2);
  assert.equal(recovered.status.text, 'Pick up RiderOn');
});
