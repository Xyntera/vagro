/* Placing one model from the background half.

   This lives in a module because the last version of it lived inside a callback in app.js and used an identifier it had never
   been given. The throw went into loadRest's own `failed` list, which the caller dropped, so the background half placed nothing
   for the whole life of the callback and said nothing. Main, 5:12pm: "Move the placement callback into the module as a function
   taking ({ object, record }, spot) and call it in node with a real record and a real spot, asserting it does not throw."

   The rule it encodes: the model is cloned (never moved), tinted with its own record, stood on the ground the caller supplies,
   turned to the spot's yaw, and added to the caller's parent. Anything missing means no placement, not a throw. */
export function placeBackgroundModel(model, spot, { parent, tint, groundAt, flatten } = {}) {
  if (!model || !model.object || !spot || !parent || typeof flatten !== 'function') return null;
  const o = model.object.clone(true);
  flatten(o, tint, model.record);
  o.position.set(spot.x, typeof groundAt === 'function' ? groundAt(spot.x, spot.z) : 0, spot.z);
  o.rotation.y = spot.yaw || 0;
  parent.add(o);
  return o;
}
