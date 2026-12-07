// Shared-taxi chips (#24). The status chip (waiting / "<driver> is coming" / driver pickup)
// and the ride-along chip ("Riding with <driver>") are separate. Once the rider is in that
// driver's car, the status chip stays off for the whole ride. Get out, Cancel and Done leave
// only the chips that still belong to a live trip.

function kept(local, patch) {
  return Object.assign({
    req: false, drvId: null, drvName: null, aboard: false, last: null,
    rideId: local.rideId || null, drivingTaxi: !!local.drivingTaxi
  }, patch);
}
export function sharedTaxiApplyPoll(local, server, seenGen, gen) {
  if (seenGen !== gen) return { ignore: true };
  const mine = server && server.mine;
  const assigned = server && server.assigned;
  const open = (server && server.open) || [];
  if (local.req) {
    if (!mine) {
      const had = !!local.drvId;
      const riding = !!(local.aboard && local.rideId && local.drvId && local.rideId === local.drvId);
      return {
        ignore: false, status: null, endRide: riding,
        toast: had ? 'Ride ended.' : 'No driver came. Try again.',
        local: kept(local, { req: false, drvId: null, drvName: null, aboard: false, last: local.last || null })
      };
    }
    if (mine.driver) {
      const drvId = mine.driver, drvName = mine.driverName || 'Driver';
      const aboard = !!(local.aboard && local.rideId === drvId);
      return {
        ignore: false, endRide: false, toast: null,
        status: aboard ? null : { text: drvName + ' is coming', buttons: [{ label: 'Get in' }, { label: 'Cancel' }] },
        local: kept(local, { req: true, drvId, drvName, aboard, last: local.last || null })
      };
    }
    return {
      ignore: false, endRide: false, toast: null,
      status: { text: 'Waiting for a driver', buttons: [{ label: 'Cancel' }] },
      local: kept(local, { req: true, drvId: null, drvName: null, aboard: false, last: local.last || null })
    };
  }
  if (local.drivingTaxi && assigned) {
    return {
      ignore: false, endRide: false, toast: null,
      status: { text: 'Pick up ' + assigned.name, buttons: [{ label: 'Done' }] },
      local: kept(local, { req: false, aboard: false, last: assigned.rider })
    };
  }
  if (local.drivingTaxi && open.length) {
    const o = open[0];
    return {
      ignore: false, endRide: false, toast: null,
      status: { text: o.name + ' wants a ride · ' + o.m + ' m', buttons: [{ label: 'Accept', rider: o.rider }] },
      local: kept(local, { req: false, aboard: false, last: local.last || null })
    };
  }
  return {
    ignore: false, status: null, endRide: false, toast: null,
    local: kept(local, { req: false, aboard: !!local.aboard, last: assigned ? (local.last || null) : null })
  };
}

// The ride-along chip. While this is up for the assigned driver, the status chip stays off.
export function sharedTaxiRideChip(name) {
  return { text: 'Riding with ' + (name || 'Driver'), buttons: [{ label: 'Get out' }] };
}

// Get in sticks only after ride-along with the assigned driver has started.
export function sharedTaxiBoard(local) {
  if (!local.req || !local.drvId || local.rideId !== local.drvId) return { aboard: false, drvId: null };
  return { aboard: true, drvId: local.drvId };
}

// Cancel, and Get out of this driver's car. endRide means the ride-along chip comes down too.
export function sharedTaxiCancel(local) {
  return {
    endRide: !!(local.rideId && local.drvId && local.rideId === local.drvId),
    local: { req: false, drvId: null, drvName: null, aboard: false, last: local.last || null }
  };
}
