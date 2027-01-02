import { effectiveThrustTime, slideAlongContact } from '/drive-drag.js';
import { CHAIN } from './chain-config.js';
import { trails, recordVisit, savedVisit, anyVisit, trailProgress } from '/passport-trails.js';
import { trailBadge } from '/trail-art.js';
import { seasonClock } from '/season-clock.js';
import { founderCard, shareFounderCard } from '/founder-card.js';
import { cameraFootprintFraction, footprintHolds } from '/camera-footprint.js';
/* #1660 the beacon's twelve-second timer asks this: the module ran, so the page booted as far as the app is concerned. It is set
   immediately after the imports, which is as early as a module can run - an import that fails to load stops the module before this
   line, and that case is the page's bundle-error, not a missing boot. The question is "did the bundle run at all", not "did the
   world build". */
try { window.__vagroStarted = true; } catch (e) { /* no window is not a reason to fail the module */ }
import { setCitySize } from '/cities.js'; /* #357 measurement hook: lets dev/city-size-probe.mjs ask for a bigger square. Nothing in play calls it. */
import { createClipRecorder, pickClipMime } from '/cliprec.js';
import { clearVehicleExit } from '/vehicle-exit.js';
import { GOALS, nextThing } from '/next-thing.js'; /* #1462 what the game offers when the day's goals are done */
import { goalDayFrom, dayIndexFrom } from '/server-day.js'; /* #1481 which day the day's goals belong to, from the server when it has said; #1533 and the rotation index built from that same day */
/* #1464 the card must not name a goal the player cannot finish tonight, so it asks the same predicate the day's set uses */
function nextThingNow() {
  const s = goalState();
  /* #1462k the pill's goal, so the card and the pill cannot name different things. missionStep is the same queue the pill draws
     from; 'trail' has no goal behind it, so it prefers nothing. */
  const step = (() => { try { return missionStep(); } catch { return null; } })();
  const prefer = { stamp: 'stamp', collect: 'collect', traveler: 'city' }[step] || null;
  const base = { streak: state.account && state.account.streak, offered: goalOffered, prefer };
  /* #1462q THE DISTANCE BELONGS TO THE GOAL THE CARD CHOSE, NOT THE ONE IT PREFERRED. Asking about `prefer` meant a card that
     named stamp while the pill's step was collect got no number at all. The chooser is pure, so it is asked twice: once for the
     key, then for the line with that goal's distance. */
  const first = nextThing(GOALS, s.n || {}, base);
  let dist = null;
  try { if (first.key === 'stamp' && player) dist = landmarkMetres(player.x, player.z); } catch { dist = null; }
  return dist == null ? first : nextThing(GOALS, s.n || {}, { ...base, dist });
}
/* #1462 THE CARD AT THE MOMENT THE DAY CLOSES. The one real session ended with a toast that faded, a pill that read done and a world:
   seventy-four seconds later the tab was closed. This offers the next thing instead - dismissible, and it does not come back in the
   session, because a card that reappears is a nag and a nag is the last thing a player remembers. Two marks ride the ping so the next
   real session can answer the question this one cannot: does a player who is handed a next thing take it? */
/* #1462c "ONCE" MEANS ONCE A DAY, NOT ONCE PER PAGE LOAD. The flag lived in memory, so every reload after the goals closed brought the
   card back - the nag this card exists not to be. It is written to sessionStorage keyed by the day AT DISPLAY, not at dismissal: a
   reload between showing and dismissing would otherwise show it again, and a player who reloads has not asked for it twice.
   TWO DIFFERENT JOBS, and neither reads the other: this key suppresses, and the `next_thing_seen` session mark is the measurement
   (does a player handed a next thing take it). Logging a fact nothing reads back was the defect; the comment says which is which. */
/* #1462j TWO VARIANTS, TWO MARKS. The card fires twice a day for two different jobs - the streak at day close, a goal when the
   player has been idle with work left - and one mark per day meant whichever fired first suppressed the other. The less important
   card would have silenced the more important one. The key carries the variant, so each fires once and neither eats the other. */
function nextThingKey(variant) { try { return 'vagro.nextthing.' + goalDay() + '.' + (variant || 'close'); } catch { return ''; } }
function nextThingAlreadyShown(variant) { try { const k = nextThingKey(variant); return !!k && sessionStorage.getItem(k) === '1'; } catch { return false; } }
function markNextThingShown(variant) { try { const k = nextThingKey(variant); if (k) sessionStorage.setItem(k, '1'); } catch { /* storage off: the in-memory flag still covers this load */ } }
/* #1462d Where Go takes the player, per goal the card can name. Each entry is a surface the game already has, not a new one:
   chat is where you say hello, travel is where you leave for another city, the local map is where a landmark or an item is shown,
   and the ride list is how a player starts the 400 m a vehicle goal asks for. A key that is not here gets no button. */
function nextThingGo(key) {
  /* #1462e OPEN, NEVER TOGGLE. setPanel and the Ride button both toggle: pressing Go on the panel you already have took it away,
     so a player reading the map who tapped Go on "stamp" lost the map. A control labelled Go that closes the thing you want is the
     same family as a button that does nothing, and it fails more quietly.
     AND THE ANSWER IS READ FROM THE SURFACE, not from the absence of a throw: `acted` was true whenever nothing threw, so
     `next_thing_go_failed` could only fire on an exception - in practice never. Each destination returns the state it produced. */
  const open = (name) => () => {
    if (!$('panel-' + name)) return false;
    if (state.panel !== name) setPanel(name);
    return state.panel === name;
  };
  const DEST = {
    chat: open('chat'),
    city: open('travel'),
    stamp: open('localmap'),
    collect: open('localmap'),
    route: () => {
      const b = $('btn-ride'); if (!b || b.disabled) return false;
      const sheet = $('ride-menu'); if (!sheet) return false;
      try { openRideSheet('ride-menu'); } catch (e) { return false; }
      return sheet.classList.contains('open');
    },
  };
  return DEST[key] || null;
}
/* #1462i THE BUTTON SAYS WHAT IT DOES. "Go" on a stamp or collect goal opened the local map, which shows the landmark and the
   items but is not the landmark itself - so the card promised one thing and the control did another. The label is now the
   destination: the map says Map, the ride list says Rides, chat and travel say Go because they are the thing itself. */
function nextThingGoLabel(key) {
  /* #1462v A GOAL ADDED WITHOUT A LABEL MUST NOT SHIP AN EMPTY BUTTON. The map named its own five keys, so a sixth goal with a
     destination and no label would have rendered a visible button with no text and both tests would have stayed green. Only the two
     that are not "Go" need naming; everything else says Go, which is what a destination you can go to should say. */
  const LABEL = { stamp: 'Map', collect: 'Map', route: 'Rides' };
  return LABEL[key] || 'Go';
}
/* #1462r ONE WAY TO PUT THE CARD AWAY. It is hidden by the ✕, by Go, and by a panel opening - three callers, one body - and the
   key is cleared with the flag so a later path cannot rewrite the next card's line with the previous goal's distance. */
function hideNextThing() {
  try {
    const el = $('next-thing');
    if (el) el.hidden = true;
    syncTextSlot();
    state._nextThingUp = false; /* the pill comes back with the next sync */
    state._nextThingKey = null;
    document.documentElement.style.removeProperty('--next-thing-height');
    state._nextThingRO?.disconnect(); state._nextThingRO = null;
  } catch (e) { /* putting a card away is never worth breaking a frame */ }
}
function showNextThing(variant) {
  try {
    const v = variant || 'close';
    state._nextThingShown = state._nextThingShown || {};
    if (state._nextThingShown[v] || nextThingAlreadyShown(v)) return;
    /* #1462w NEITHER VARIANT SITS OVER A PANEL. The idle card refused and the close card did not - and the close card fires at the
       moment a goal completes, which for the chat goal is while the player is typing in the panel. The guard belongs here, for both,
       rather than in the callers. */
    if (state.panel && state.panel !== 'none') return;
    /* #1462z the same rule at the writer: a hidden page shows nothing, and the mark belongs to a card that was on screen */
    if (typeof document !== 'undefined' && document.visibilityState && document.visibilityState !== 'visible') return;
    const t = nextThingNow(); const el = $('next-thing'); if (!el || !t) return;
    /* #1462j THE CARD MUST MATCH THE JOB IT WAS CALLED FOR. A close call is the streak card; an idle call is a goal card. If the
       state moved between the check and here (the last goal landed in the same tick), the card that comes back is the other one,
       and showing it under this call's mark would burn the mark on the wrong variant. */
    if (v === 'idle' && t.key === 'streak') return;
    if (v === 'close' && t.key !== 'streak') return;
    state._nextThingShown[v] = true;
    syncTextSlot();
    /* #1462k ONE INSTRUCTION WHILE THE CARD IS UP. If the card could not adopt the pill's goal (it was not offered, or not
       reachable), the pill stands down rather than argue with it. */
    $('next-thing-line').textContent = t.line;
    $('next-thing-sub').textContent = t.sub || '';
    /* #1462j AND IT IS REACHABLE NOW: this card is the idle one (#1462j's trigger below). It used to be that the only call site
       was the day close, where the card is the streak and this button hides - so #1462d, #1462e and #1462i were correct code
       waiting for a trigger nobody had written. Do not delete them as unreachable; the trigger is the idle tick. */
    /* #1462d THE BUTTON HAS TO GO SOMEWHERE. It was wired to a body with two null branches: a player tapped Go, the card closed, and
       `next_thing_tapped` counted a press as intent satisfied - the one metric this feature has said the fourth minute was solved
       while the button did nothing. Go now runs the game's own surface for the goal the card named, and a key with no destination
       does not get a button at all: a card that offers nothing must not offer a control that pretends. */
    const go = nextThingGo(t.key);
    $('next-thing-go').hidden = !go; /* no destination, no button - the streak has none, and neither has a key we cannot serve */
    $('next-thing-go').textContent = nextThingGoLabel(t.key); /* the control names its destination, so the card's sentence and the button agree */
    /* #1462 the taxi status shares the card's anchor, and it has buttons, so it lifts by the card's MEASURED height - the same
       mechanism the action lane uses to publish its own. A constant here would be wrong on the next phone, in the direction of the
       card covering a button. The property is removed on close so the taxi status goes back to its own anchor. */
    const publishCardHeight = () => {
      const h = el.getBoundingClientRect().height;
      if (h) document.documentElement.style.setProperty('--next-thing-height', h + 'px');
    };
    publishCardHeight();
    if (typeof ResizeObserver === 'function') {
      state._nextThingRO?.disconnect();
      state._nextThingRO = new ResizeObserver(publishCardHeight);
      state._nextThingRO.observe(el);
    }
    /* #1462e CLOSE WRITES NO MARK. It used to take `tapped` and log `next_thing_tapped` for it, and when the meaning of "tapped"
       changed from "the button was pressed" to "the action ran", the call site kept passing true on every press - so a successful Go
       logged the mark twice and a failed one logged it once plus a failure. One word doing two jobs, and the comment above the line
       said the opposite of what the line did. The caller owns the mark now, and there is exactly one of them. */
    const close = () => hideNextThing();
    $('next-thing-close').onclick = () => close();
    $('next-thing-go').onclick = () => {
      /* `acted` means the surface CHANGED: the destination reports the state it produced, and only a strict true counts. A press
         that reached nothing, or one that threw, is a failure - not a tap. */
      let acted = false;
      try { acted = go() === true; } catch (e) { acted = false; }
      close();
      logSessionGoal(acted ? 'next_thing_tapped' : 'next_thing_go_failed', t.key);
    };
    /* #1462r BOTH HANDLERS ARE WIRED BEFORE THE CARD IS VISIBLE. The previous change moved visibility below the ✕ and left the Go
       handler after it - the one handler the card exists for. Nothing in that window throws today, so it was not a live bug, but
       the change was made to remove exactly this window and had removed it for one of the two handlers. */
    el.hidden = false;
    state._nextThingUp = true; /* set where it becomes true: the card is on screen and dismissable */
    markNextThingShown(v); /* written the moment it is on screen, so a reload cannot bring it back, and per variant */
    state._nextThingKey = t.key; /* #1462q what it is showing, so the distance can be re-measured while it is up */
    logSessionGoal('next_thing_seen', t.key);
  } catch (e) {
    /* the card did not make it: the pill gets its instruction back. If it DID make it (visible, handlers wired) the flag is
       telling the truth and must stay, or the pill would appear behind an undismissable card. */
    /* #1462z THE CATCH USES THE ONE HIDE PATH. Clearing only the flag left the published height and the ResizeObserver behind - the
       taxi status lifted for a card that never appeared, and an observer still re-publishing it. */
    try { const c = $('next-thing'); if (!c || c.hidden) hideNextThing(); } catch (e2) {}
  }
}
import { STAGE_DANCES, danceName, stageGroups } from '/stage-groups.js';
import { detailVehicle } from '/vehicle-detail.js';
import { chooseTaxiApproach, taxiApproachClear } from '/taxi-approach.js';
import { volGain, VOL_DEFAULT } from '/sound-volume.js'; /* #198 one master level for the world's sound */
import { moveHintLook, walkTip, canvasLabel } from '/lefty-hints.js';
import { passportKeepLine as passportKeep } from '/passport-copy.js'; /* #1613 the keep-line decision, importable by a test */
import { rememberLine } from '/remember-line.js'; /* #299 the one source of the line a first session ends on */ /* #238 every movement hint says the side the controls are really on */
/* Vagro - Three.js client for the world, wired to this app's own /api. */
import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Points, PointsMaterial, Raycaster, RingGeometry, SRGBColorSpace, Scene, SphereGeometry, SpotLight, TorusGeometry, Vector3, WebGLRenderer , OctahedronGeometry, CustomBlending, MaxEquation, OneFactor, Cache, Frustum, Matrix4} from '/vendor/three.module.js';
import { buildWorld, DISTRICTS, WORLD, districtAt, districtZone, shoreXAt, LAKE, dedupeMaterials } from '/world.js';
import { createRecoveryNotice } from '/graphics-recovery.js';
import { buildCity, CITY_DEFS, CITY_AIRPORTS, LANDMARK_NAMES, LANDMARK_FACTS, CITY_ITEMS, STAGE_THEMES, cityAmbienceKind, loadCities, prefetchCities, SPAWN_FRAMING } from '/cities-lazy.js'; /* #205: the city data now arrives after the join card paints - await loadCities() before reading any of it */
import { CITY_COUNT } from '/city-count.js'; /* #205: the landing share line needs the count before the city data loads; a test keeps it honest */
import { createCityBed } from '/city-ambience.js';
import { buildTransit, roadX, roadPhase } from '/transit.js';
import { loadGlbVehicle, GLB_VEH } from '/vehicles-glb.js';
import { createDiscovery } from '/discovery.js';
import { createOuting } from '/city-outing.js';
import { createFootballVisit } from '/football-visit.js';
import { resetLocalSettings } from '/reset-prefs.js';
import { makePostcard } from '/postcard.js';
import { buildIcs, icsFileName } from '/ics.js';
import { formatCityTime } from '/city-time.js';
import { cameraLineClear } from '/camera-clearance.js';
import { createLocalMap, drawExploreMap } from '/localmap.js';
import { isJoinRefusal } from '/joinrefusal.js';
import { planLibrary, forCity } from '/assets/plan.js'; /* #413 the imported library: what loads first */
import { loadRecords, loadRest, fetchManifest } from '/assets/library-loader.js';
import { planCityArt } from '/assets/spots.js';
import { restingDistance, restingDistanceInfo, cameraColliders } from '/assets/framing.js';
import { standingPoint, gapToBase, stepAside } from '/spawn-ring.js';
import { nextPending, shouldTell } from '/stamp-retry.js'; /* #1463c the retry rule, so a test drives it */
/* #475 the hub projection and the landmark footprint gap, shared with the probe */
import { placeBackgroundModel } from '/assets/bg-place.js';
import { TINT_EXEMPT_CATEGORIES } from '/assets/plan.js'; /* #405 any 4xx from /join is a refusal, not a network failure */
import { syncBeat, beatNow, buildAvatar, animateAvatar, ridePose, setRidePose, SKIN_TONES, HAIR_COLORS, PRESETS } from '/avatar.js';
import { OUTFITS } from '/outfits.js';
import { eventsStatus, EVENTS_LOAD_ERROR, EVENTS_EMPTY, EVENTS_NO_STAGE, EVENTS_BOARD_EMPTY, EVENTS_BOARD_ERROR } from '/events-states.js';
import { parseMeetLink, meetLinkUrl, MEET_SPOT } from '/meet-link.js'; // #49 meet at the landmark: deep link + copy button
import { pruneSmallShadowCasters } from '/shadow-gate.js'; // #130 perf: tiny props stop paying the sun shadow pass
import { shapeStick, stepRunHold, jumpDecision, jumpFromClick, jumpHopActive, RUN_ARM_MS, padVisible } from '/touch-feel.js'; // #172 stick curve, Run arming, jump buffer
import { watchHelpControls, helpUsesTouch } from '/help-controls.js'; // #179 Help copy: pointer coarse / maxTouchPoints, not the user agent
watchHelpControls(typeof document !== 'undefined' ? document.documentElement : null);

/* #516 an invite link carries ?ref=<code>, and the code has to be read when the page LOADS and kept, not read at join
   time: a player who lands on ?ref=abc, plays for a minute and only then joins must still attribute to abc, and the app
   rewrites the URL on the way through so location.search is not something to rely on later. sessionStorage is the belt
   behind that brace - it survives the join card reloading and a page resumed from the background, which is exactly the
   mobile case where a tab is killed between landing and joining. The stored value is the code alone; join-referrer.js
   decides what it means and gives it precedence over a Referer header, because a ?ref= is a deliberate act by the person
   who sent the link and a Referer is an accident of navigation. */
let _inviteRef = '', _cardRef = '', _inviteLinkCode = '';
function inviteRefCapture() {
  try {
    /* #545 a share card carries its own id, which is what the join records, so a card arrival is attributed to the card rather
       than looking like someone who typed the address. #548 the most recent link a player clicked is the one that brought them:
       a card link clears the invite slot and an invite link clears the card slot, because both are sticky in sessionStorage and
       without this an invite opened after a card in the same tab lost to the older card. */
    const qs = new URLSearchParams((typeof location !== 'undefined' && location.search) || '');
    /* #575 FIRST, before either branch below returns. The link the app hands out is ?invite=<code>&ref=<inviter id>, so the ref
       branch always fires - with the capture after it, the code never reached _inviteLinkCode and every real invite recorded
       the inviter's player id as a tag. Measured by opening the generated link, not by hand-building ?invite= alone. */
    const iv = String(qs.get('invite') || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (iv.length === 6) { _inviteLinkCode = iv; try { sessionStorage.setItem('vagro_invitecode', iv); } catch (e) {} }
    else { try { const sv = String(sessionStorage.getItem('vagro_invitecode') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); if (sv.length === 6) _inviteLinkCode = sv; } catch (e) {} }
    const cv = String(qs.get('card') || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
    /* #1566 the stamp's time rides with the card link, so the landing can say how long ago in one line. */
    const cs = Number(qs.get('stamp') || 0);
    if (cv && Number.isFinite(cs) && cs > 0) { try { sessionStorage.setItem('vagro_cardstamp', String(Math.floor(cs))); } catch (e) {} }
    const v = String(qs.get('ref') || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
    if (cv) { _cardRef = cv; _inviteRef = ''; _inviteLinkCode = '';
      /* #576 the code slot is sticky too, and a card that fails the gate falls through to the invite - so without clearing it
         here, opening a card link later in the same tab could credit a different person's invite for this join. */
      try { sessionStorage.setItem('vagro_card', cv); sessionStorage.removeItem('vagro_invite'); sessionStorage.removeItem('vagro_invitecode'); } catch (e) {} return; }
    if (v) { _inviteRef = v; _cardRef = ''; try { sessionStorage.setItem('vagro_invite', v); sessionStorage.removeItem('vagro_card'); } catch (e) {} return; }
    if (!_cardRef) { try { _cardRef = String(sessionStorage.getItem('vagro_card') || '').slice(0, 32); } catch (e) {} }
    if (!_inviteRef) { try { _inviteRef = String(sessionStorage.getItem('vagro_invite') || '').slice(0, 64); } catch (e) {} }
  } catch (e) { /* an invite code must never stop the page from loading */ }
}
inviteRefCapture();
try { addEventListener('pageshow', inviteRefCapture); addEventListener('visibilitychange', inviteRefCapture); } catch (e) {}

const HAIR_STYLES = ['Short', 'Plait', 'Bun', 'Mullappoo', 'Curly', 'Ponytail', 'Long', 'Spiky'];
const ITEM_TYPES = [
  { name: 'flower', en: 'Flower', points: 5, w: .42 },
  { name: 'mango', en: 'Mango', points: 10, w: .3 },
  { name: 'jackfruit', en: 'Jackfruit', points: 15, w: .16 },
  { name: 'umbrella', en: 'Umbrella', points: 25, w: .09 },
  { name: 'banana', en: 'Banana', points: 100, w: .03 },
];
const cityItem = t => (CITY_ITEMS[state.city] || {})[t.name];
const itemLabel = t => cityItem(t) ? cityItem(t)[0] : t.en; // Dec 1: English everywhere, no Malayalam
/* Dec 1: home-country pick (was Kerala district). account.district holds the country id ('none' if
   unpicked). The live list comes from /api/districts; this static copy is the offline fallback. */
const COUNTRIES_FALLBACK = ['Argentina', 'Australia', 'Brazil', 'Canada', 'China', 'Colombia', 'Egypt', 'France', 'Germany', 'Greece', 'Hong Kong', 'India', 'Indonesia', 'Italy', 'Japan', 'Kenya', 'Malaysia', 'Mexico', 'Morocco', 'Netherlands', 'New Zealand', 'Nigeria', 'Peru', 'Portugal', 'Russia', 'Singapore', 'South Africa', 'South Korea', 'Spain', 'Sweden', 'Thailand', 'Turkey', 'UAE', 'UK', 'USA']
  .map(n => ({ id: n.toLowerCase().replace(/[^a-z0-9]+/g, ''), name: n }));
let COUNTRIES = COUNTRIES_FALLBACK;
const countryName = id => { const c = COUNTRIES.find(c => c.id === id); return c ? c.name : ''; };
const EMO = { wave: 'waves', laugh: 'laughs', dance: 'dances', party: 'parties', heart: 'sends love', clap: 'claps', bow: 'bows', bhangra: 'does bhangra', disco: 'goes disco', robot: 'does the robot', spin: 'spins', moonwalk: 'moonwalks', garba: 'does garba', kathak: 'dances kathak', salsa: 'dances salsa', breakdance: 'breakdances', ballet: 'dances ballet', twist: 'does the twist', shuffle: 'shuffles', hula: 'dances hula', jump: 'jumps', sit: 'sits' };
const DANCES = ['dance', 'party', 'bhangra', 'disco', 'robot', 'spin', 'moonwalk', 'garba', 'kathak', 'salsa', 'breakdance', 'ballet', 'hula', 'twist', 'shuffle', 'jump'];
const LS_KEY = 'lk.account.v1';
const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const state = {
  account: null, points: 0, stage: 'intro', panel: 'none',
  monsoon: false, muted: false, apiDown: false, _collectPaused: false, districtIdx: -1, city: 'kerala',
};

/* ---------- API ---------- */
/* #309 the funnel's session key: minted in memory on every page load, sent for the life of that page, gone on reload.
   A row is a page load, not a person and not a tab - first_move_ms is measured from play start, so a load is the honest
   denominator, and a reload (exactly what a slow first load produces) has to be its own row rather than reuse the last
   one's write-once times. Anything per-player is a GROUP BY player_id at report time, never a row count. */
const SESSION_SID = Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 6);
/* #1687 the beacon lives in the page's own inline script, before this module exists, so the funnel's session id is published here for
   it to pick up: a failed boot that cannot be joined to a session row is the thing that made four live rows unattributable. */
try { if (typeof window !== 'undefined') window.__vagroSessionSid = SESSION_SID; } catch (e) { /* no window: a test, not a page */ }
async function api(path, opts) {
  const account = state.account;
  const res = await fetch('/api' + path, Object.assign({
    headers: Object.assign({ 'Content-Type': 'application/json', 'x-vagro-session': SESSION_SID },
      state.account && state.account.token ? { Authorization: 'Bearer ' + state.account.token } : {}),
  }, opts || {}));
  if (!res.ok) {
    let m = 'api ' + res.status, body = null; try { const j = await res.clone().json(); body = j; if (j && j.error) m = j.error; } catch {}
    if (res.status === 404 && m === 'player not found' && account?.playerId && account === state.account &&
        path.split(/[/?]/)[2] === account.playerId && path.startsWith('/players/')) {
      // The free host's disk resets when it sleeps, so a saved session outlives its server-side
      // player. Rejoin silently with the same name/look instead of showing the raw 404 text.
      recoverStaleSession();
      m = 'Session expired while the game server slept - reconnecting you now.';
    }
    const e = new Error(m); e.status = res.status; e.data = body; throw e;
  }
  /* #1391 a request that came back is the proof the network is back, so it is also where the collect pause ends. This is the
     second release, beside the online event, and both are facts the app already has: no clock, nothing to expire. */
  if (state._collectPaused) state._collectPaused = false;
  /* #1463 the same proof releases the stamp retry: a stamp that never reached the server is asked for again here, on a
     request that came back, rather than on a timer that would fire into the same dead network. */
  if (state._stampPending) { try { retryPendingStamp(); } catch { /* the next request that comes back tries again */ } }
  return res.json();
}
let sessionRecovery = null;
async function recoverStaleSession() {
  if (sessionRecovery) return sessionRecovery;
  const acc = state.account;
  sessionRecovery = (async () => {
    try {
      const district = COUNTRIES.some(c => c.id === acc.district) ? acc.district : 'none';
      const r = await api('/join', { method: 'POST', body: JSON.stringify({ visit: (() => { try { return sessionStorage.getItem('lk.visit') || ''; } catch (e) { return ''; } })(), name: acc.name || 'Guest', district, adult: true, look: acc.look || {}, tz: -new Date().getTimezoneOffset(), ref: ((typeof document !== 'undefined' ? document.referrer : '') || _inviteRef || ''), invite: _inviteLinkCode || '', card: _cardRef || '' }) }); /* #516 the recovery join carries the code too, so an invite is not lost to a host that forgot the account */ /* #375 the player's own clock */ /* #446 where they came from, when the header did not carry it */
      if (acc !== state.account) return false; // account changed while rejoining; leave the newer one alone
      state.account = { playerId: r.player.id, token: r.token, name: r.player.name, district: r.player.district, look: r.player.look };
      state._stampsEver = Number(r.player.stampsEver) || 0; seedPassport(r.player); /* #349 */ /* #304 lifetime stamps, from the login payload */
      saveAccount();
      adoptServerCity(r.player.city); /* #1510 same rule on the recovery path: the reply is the authority */
      setPoints(r.player.points);
      if (state.panel === 'board') renderBoard();
      if (state.panel === 'passport') { renderPassport(); takeReadReceipts(); }
      state._pingAckGen = -1; // collects gate until a ping under the new session acks this city
      if (V.on) voiceCleanup(); // voice was joined under the forgotten id; user taps once to rejoin
      pushToast('The game server slept and forgot this session - you are back as ' + r.player.name + '. Points restart on this free demo host.', 'session-recover'); try { sfxSaveLost(); } catch (e) {}
      return true;
    } catch {
      if (acc !== state.account) return false;
      pushToast('The game server is unreachable right now - you can keep exploring, progress will not save.', 'session-recover'); try { sfxSaveLost(); } catch (e) {}
      return false;
    } finally { setTimeout(() => { sessionRecovery = null; }, 5000); }
  })();
  return sessionRecovery;
}
async function boundedRead(path){
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),10000);
 try{return await api(path,{signal:abort.signal});}finally{clearTimeout(timer);}
}
const saveAccount = () => { try { localStorage.setItem(LS_KEY, JSON.stringify(state.account)); } catch {} };
const loadAccount = () => { try { return JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch { return null; } };

/* ---------- #21 crash reporter: error text and page path only, no account data ---------- */
{ let sent = 0; const seen = new Set();
  const report = (kind, msg, src, line, col) => {
    try {
      if (sent >= 5) return; const m = String(msg || '').slice(0, 300); if (!m || seen.has(m)) return; seen.add(m); sent++;
      fetch('/api/client-error', { method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true, body: JSON.stringify({ kind, msg: m, src: String(src || '').replace(/^https?:\/\/[^/]+/, ''), line, col, page: location.pathname }) }).catch(() => {});
    } catch { /* reporting must never throw */ }
  };
  window.addEventListener('error', e => { if (e && e.message && !/ResizeObserver|Script error/.test(e.message)) report('error', e.message, e.filename, e.lineno, e.colno); });
  window.addEventListener('unhandledrejection', e => { const r = e && e.reason; report('promise', (r && (r.message || r)) || 'rejection', '', 0, 0); });
}

/* ---------- audio ---------- */
let AC = null;
function audio() {
  if (!AC) {
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      /* #99 master bus: every game sound connects to ac.destination, which is now a gain node feeding the real output, so a clip can tap the same sound */
      /* #198 volume: the bus feeds one output gain and only that gain reaches the speakers, so the Volume row scales every world sound at once. A clip taps the bus itself, before the volume, so a saved clip keeps its full level even when the player has turned the game down. */
      const bus = AC.createGain(), out = AC.createGain(); out.gain.value = volGain(prefGet('vol', VOL_DEFAULT));
      bus.connect(out); out.connect(AC.destination); /* the real destination: the override below runs after this line */
      Object.defineProperty(AC, 'destination', { value: bus, configurable: true }); AC._bus = bus; AC._out = out;
    } catch { /* no audio: the game stays silent */ }
  }
  return AC;
}
function clipAudioTrack() { /* #99 one live track carrying the game sound, made on first clip */
  const ac = audio(); if (!ac || !ac._bus || !ac.createMediaStreamDestination) return null;
  if (!ac._clipDest) { ac._clipDest = ac.createMediaStreamDestination(); ac._bus.connect(ac._clipDest); }
  return ac._clipDest.stream.getAudioTracks()[0] || null;
}
/* #252 a lazy chunk can be gone: a tab that stays open across a deploy asks for a file the deploy deleted, and the
   panel that needed it stayed dead with nothing on screen. Now the failed load tells the player the world updated and
   gives them one tap that reloads. The import stays a literal at every call site so the bundler still splits it. */
let _updateShown = false;
function worldUpdated() {
  if (_updateShown) return; _updateShown = true;
  const el = document.createElement('div'); el.id = 'update-card'; el.setAttribute('role', 'alert');
  const b = document.createElement('b'); b.textContent = 'The world updated';
  const sp = document.createElement('span'); sp.textContent = 'This part needs a fresh copy. One tap reloads it.';
  const btn = document.createElement('button'); btn.type = 'button'; btn.textContent = 'Reload'; btn.onclick = () => location.reload();
  el.appendChild(b); el.appendChild(sp); el.appendChild(btn); document.body.appendChild(el);
}
function loadChunk(promise) { return promise.catch(err => { worldUpdated(); throw err; }); }
/* #490 Low data is a policy on the synth, not a rule every cue has to remember: the gate used to live in the callers, so a
   new cue that forgot it was silent only until someone turned Low data on. It is unconditional here (#492: an escape hatch
   with no caller is a mechanism that looks used and is untested), and the cues that build their own oscillators share
   sfxGate below. sfxTick is the one named exception, and it is expressed by not calling either. It is a calm-experience
   policy, not a bandwidth saving: a two-oscillator blip downloads nothing.
   `detune` is in cents and exists because the jump is pressed a hundred times in a minute: identical blips beat against each
   other and phase-lock into a metallic buzz, and a few cents of variation is the difference between a cue and a grate. */
function chime(freqs, dur, type, opts) {
  if (state.muted || lowData()) return;
  const ac = audio(); if (!ac) return;
  /* #501 a cue that fires after a wallet signature and an on-chain confirmation is seconds to tens of seconds after the
     gesture, and on a phone the player has often locked the screen or switched apps by then, which suspends the context.
     A success sound that arrives late, or two notes that land in a clump on resume, is worse than no sound, so this is a
     silent return and not a resume. The next real gesture resumes the context for everything.

     The check is uniform on purpose, and the founder cue is the case that makes it a decision rather than a default: it
     fires from a ping rather than a gesture, so a sleeping context now drops it, and it is the one cue that plays once in
     a player's life. It stays uniform because in the state that actually produces the silence - Safari's interrupted
     context after a screen lock, where the page is alive and the context will not start without a gesture - a resume is
     not available to buy, and in the state where a resume would be allowed (Chrome, a previously-activated context) the
     cue fires normally anyway. So a "late" founder chord is not a thing that exists, and the founder number is on the
     passport: the moment is not lost, only unannounced.

     One consequence to leave alone: the first tap after returning to a tab loses the tick and the jump cue, because
     noteAudioGesture's resume is asynchronous, so the context is still suspended while the handler that asked runs. The
     footstep recovers on its own. Nobody should "fix" this by making the check synchronous; it cannot be, and a cue that
     waits for a resume is the clump this comment is about. */
  if (ac.state !== 'running') return;
  freqs.forEach((f, i) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'triangle'; o.frequency.value = f;
    if (opts && opts.detune) o.detune.value = opts.detune;
    /* #501 an optional peak gain, defaulting to the .22 every existing cue already used, so the badge cue can be quieter
       than a first claim without a second synth path or a change to any caller that does not pass it. */
    const peak = (opts && opts.gain) || .22;
    g.gain.setValueAtTime(.0001, ac.currentTime + i * .07);
    g.gain.exponentialRampToValueAtTime(peak, ac.currentTime + i * .07 + .02);
    g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + i * .07 + (dur || .3));
    o.connect(g).connect(ac.destination);
    o.onended=()=>{o.disconnect();g.disconnect();};
    o.start(ac.currentTime + i * .07); o.stop(ac.currentTime + i * .07 + (dur || .3) + .05);
  });
}
/* #501 a cue is the last thing that should ever be able to fail a mint. Badges are a mainnet transaction the player pays gas
   for, and the mint handler's catch treats any throw as a failed claim: it re-arms the button and writes an error, which
   after a successful claim would tell a player their gas was wasted. A sound is not worth that, so every cue that runs
   inside a transaction path goes through here: the throw is swallowed and recorded, and the caller's own error handling
   never sees it. It leaves a trace rather than failing silently, the same way propCollider does. */
/* #501 EIP-1193 says a user cancellation is code 4001, and the wallet libraries wrap it three different ways depending on
   which one threw. All three shapes are checked here, because the cost of missing one is a sound that accuses a player of a
   failure they chose deliberately. */
function isUserReject(e) {
  if (!e) return false;
  const codes = [e.code, e.error && e.error.code, e.info && e.info.error && e.info.error.code, e.data && e.data.code];
  return codes.some(c => c === 4001 || c === 'ACTION_REJECTED' || c === 'USER_REJECTED');
}
function safeSfx(fn) {
  try { fn(); } catch (e) { try { window.__cueFailed = String((e && e.message) || e).slice(0, 140); } catch {} }
}
/* #198 sound pass, batch 1: original synthesized UI tick, soft ball thud and goal cheer. All respect the Sound toggle (state.muted) and stay quiet and short. */
let _tickAt = 0;
/* #492 one statement of the policy for the cues that build their own oscillators, because the rule was written nine times and
   a rule in nine places is a rule where a reader cannot tell which copy is authoritative. chime() carries it for the cues that
   go through the synth; this carries it for the rest. sfxTick is the single named exception and calls neither. */
function sfxGate() { if (state.muted || lowData()) return null; const ac = audio(); if (!ac || ac.state !== 'running') return null; return ac; } /* #501 the same suspended-context rule chime carries, for the cues that build their own oscillators */
function sfxTick() {
  /* #490 the named exception to the Low data policy, and the reason the policy has an exception at all: the tick is the one
     cue a player asks for by touching the interface, and it is 70 ms of one sine. It builds its own oscillator rather than
     going through chime, so the exception lives here as the absence of the gate rather than as a flag. */
  if (state.muted) return; const ac = audio(); if (!ac || ac.state !== 'running') return; const t = ac.currentTime; if (t - _tickAt < .05) return; _tickAt = t; /* #501 suspended context is a silent return, same rule as chime */
  const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(600, t + .05);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.05, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + .07);
  o.connect(g).connect(ac.destination); o.onended = () => { o.disconnect(); g.disconnect(); }; o.start(t); o.stop(t + .09);
}
let _panelAt = 0, _panelDir = null;
function sfxPanel(open) {
  /* #198 batch 9: the panel system was silent. Every button inside a panel ticked, and opening the panel itself - the single
     most-tapped surface in a first session: Menu, Goals, Travel, Passport, Settings - made no sound at all, so the biggest
     tap a player makes was the quietest one. This is the same synth voice as the button tick, dropped an octave and a
     little quieter, and it falls on close where the tick rises on open, so a panel reads as opening rather than as a
     button press. Mute, the volume pref and an unlocked context all apply exactly as they do to every other cue; it is 80 ms
     of one sine and it shares the tick's debounce shape so a fast open/close cannot stack. */
  if (state.muted || lowData()) return; const ac = audio(); if (!ac || ac.state !== 'running') return;
  const t = ac.currentTime; if (t - _panelAt < .12 && open === _panelDir) return; _panelAt = t; _panelDir = open; /* #543 the debounce is per direction: a close immediately followed by an open is two gestures, and dropping the second is how a panel ends up sounding closed when it opened */
  const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine';
  /* 348/285: at least 40 cents from every other note in the palette, which is the rule tests/501 holds the badge cue to. The
     first tuning was 460, fifteen cents from the badge's 464; the second was 288, which sat 35.7 cents from the daily drop's
     294 and was found by the reviewer's ear rather than by a test, because nothing swept this cue. tests/539 now sweeps it. */
  /* #549 the direction was inverted against this comment: open played 348 -> 285, the fall, and close played the rise, so every
     panel in the game sounded like it was doing the opposite of what it did. Measured on the live build before the swap:
     opening Help played 348->285, closing it played 285->348. Open now rises, close falls, matching the tick it sits beside. */
  const a = open ? 285 : 348, b = open ? 348 : 285;
  o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + .08);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.04, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + .085);
  o.connect(g).connect(ac.destination); o.onended = () => { o.disconnect(); g.disconnect(); }; o.start(t); o.stop(t + .1);
}
function sfxFounder() { /* #198 batch 8: a founder number is a once-ever moment and it was silent. Four sines rising from 220, all
   below the pickup's lowest note and clear of the drop's 294/392/494, and longer than either - this is the one cue in the game
   that plays once in a player's life, so it is a phrase rather than a blip. The gate that makes it once-ever is server-side
   (#493): only the ping that set progress.founderCue is told it was the first. */
  chime([220, 277, 330, 415], .5, 'sine');
}
function sfxToggle(on) { /* #549 three menu controls switch a mode and none of them said so: first person, scene text and
   fullscreen all change what the player sees with no sound at all, and a mode you cannot hear land is a mode you check twice.
   Rising when the mode goes on, falling when it goes off, through the same gate as every other cue - mute, Low data and an
   unlocked context. 1820/1965: 57 cents from the nearest palette note at each end and 770 apart, which is the roomiest pair
   left that a phone speaker actually reproduces; the low end of this palette is already crowded. */
  if (state.muted || lowData()) return; const ac = audio(); if (!ac || ac.state !== 'running') return;
  const t = ac.currentTime;
  const a = on ? 1820 : 1965, b = on ? 1965 : 1820;
  const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine';
  o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + .07);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.045, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + .08);
  o.connect(g).connect(ac.destination); o.onended = () => { o.disconnect(); g.disconnect(); }; o.start(t); o.stop(t + .09);
}
function sfxMute(nowMuted) { /* #547 the Sound toggle is the one control that governs every other cue and it was the only
   silent one that changes what the player hears: muting it left the player with no way to know the tap landed except the label
   changing under their thumb. This cue deliberately does NOT consult state.muted - it is the confirmation of that state, so a
   muted gate would make the muting direction inaudible and the unmuting direction the only thing you hear. It still respects
   Low data and a running context, like every other cue in the palette. Falling when sound goes off, rising when it comes back.
   1680/945: 81 and 76 cents from the nearest palette note, the roomiest pair in a crowded low end. */
  if (lowData()) return; const ac = audio(); if (!ac || ac.state !== 'running') return;
  const t = ac.currentTime;
  const a = nowMuted ? 1680 : 945, b = nowMuted ? 945 : 1680;
  const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine';
  o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + .1);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.05, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + .11);
  o.connect(g).connect(ac.destination); o.onended = () => { o.disconnect(); g.disconnect(); }; o.start(t); o.stop(t + .12);
}
function sfxDrop() { /* #198 batch 8: the daily drop is a once-a-day reward and it arrived as a toast with no sound. #492 not a
   re-pitch of the pickup: the pickup is a triangle chord at 523/659/784 (or 1047 for a 100+ item) and it multiplies every note
   by the combo, so any two of its notes would collide at some k - and the drop spawns where the player stands, so the two land
   within half a second of each other. This is a different gesture instead: three sines rising from 330, below the pickup's
   lowest note. 330/440/587 was the first draft and 587 is 0.05 Hz from the pickup's root at the first pentatonic step
   (523 x 2^(2/12) = 587.05, an exact unison), so the gesture sits below the whole ladder instead: 294/392/494, none of which is
   within 40 cents of any pickup note at any of the five combo steps - the pickup's four chord notes and its two sparkle notes. It rides the same condition the toast does, so it fires
   exactly once per claim and never on a render. */
  chime([294, 392, 494], .26, 'sine');
}
/* #501 the badge claim was the last reward moment with no sound, and badges.js carries no audio at all. Three constraints
   shape it, and each one is a rule rather than a taste:
   - SHORTEST of the four reward cues. The pickup runs .32 s, the drop .26, the founder .5 and this one .09 per note, two
     notes, so about .16 s end to end. A badge is frequent enough that a fanfare becomes wallpaper, and the founder number is
     the once-ever moment that gets to be long.
   - A VOICE OF ITS OWN. 1247 and 1483 Hz, a minor third in a register no other cue uses, at least 95 cents from every note
     any other cue plays. The clearance is checked against the whole file, not just the chime cues: the self-built ones carry
     their own frequencies (tick 900/600, thud 170, mount 110/330/440, clap 1400, send 880/1180, voice 520, shutter's 2400
     filter), and the first draft's 1397 Hz sat 3.7 cents from the clap's 1400 - a unison to the ear. The pickup also
     multiplies its notes by the combo, so the set is expanded across all five pentatonic steps; that is what rejected 880,
     which is exactly the pickup's fifth step.
   - NOT A STACK. Three badges can be minted in ten seconds, and three identical cues at once is the phase-lock problem
     again. badgeCueGain is the whole rule, pure and testable: the first claim in a burst plays, the second plays at half,
     the third and later are skipped. It counts claims, not renders, so a list re-render cannot make a sound.
   The burst rule is rig-only behaviour: a real claim is a wallet signature plus a confirmation, so a second claim inside ten
   seconds is rare and a third is not reachable by hand. It is kept because a script or a future batch claim can do it, and it
   is deliberately not claimed as validated by a real session. */
let _badgeBurst = { t: 0, n: 0 };
function badgeCueGain(n) { return n <= 1 ? .2 : n === 2 ? .1 : 0; }
/* #506 the streak pill was the one thing on a returning player's screen that says they were here before, and it appeared
   in silence. Day one stays quiet on purpose: a first day is not a return, and a cue for it would be a cue for arriving.
   From day two the pill gets two notes rising 855 to 1141, a fifth at least 49 cents from every number the other cues play,
   so it is not the pickup ladder and not the badge bell. Fired once per session, on the pill becoming visible, because
   showVisit can run again on the same screen and a repeat would be a cue for a refresh rather than for the streak. */
function sfxNet(back) { /* #1327 the world poll going stale and coming back was a banner and a toast with no sound, and that is the one
   state where a player needs to know before they blame the game for being broken. Falling pair when the connection goes, rising
   pair when it returns - two different events, two different cues, the same family. Through chime(), so mute, the volume pref,
   Low data and the unlocked-context rule all apply. */
  chime(back ? [523, 784] : [392, 262], .12, 'sine', { gain: .12 });
}
function sfxMeet() { /* #1335 meeting the last traveler at a meeting point is the only social moment in the build that pays
   points, and it arrived in a toast with no sound. Two notes a fifth apart, rising, set between the low news cues and the high
   confirmations so it reads as another person rather than as a reward or a warning: 477 and 717, both clear of every note the
   palette already plays by more than the 40-cent bar (#501, #539, #542). Through chime(), so mute, the volume pref, Low data
   and the unlocked-context rule apply. */
  chime([477, 717], .11, 'triangle', { gain: .1 });
}
function sfxSaved() { /* #1332 saving the show to the phone's calendar is a download the browser handles silently, so the only sign
   it worked is a toast at the bottom of a panel the player is reading the show in. One short high note: a confirmation is a
   single note and its pitch is what carries the meaning, high for done and the low single note of #1328 for refused, so the
   two can never be confused and neither is a melody to get tired of. #1345: it was the goal chime's third note exactly, and
   inside the pickup's jitter band, so a single note that is supposed to stand alone was two collisions; this one is clear of
   every note the build plays and of the whole pickup band by more than the palette bar. Through chime(), so mute, the volume pref, Low data and
   the unlocked-context rule apply. */
  chime([1108], .08, 'sine', { gain: .08 });
}
function sfxTrail() { /* #1331 finishing a trail is a badge and a line in the passport, and it was the one achievement in the build
   that made no sound: the stamp, the streak, the drop and the on-chain badge all speak. Four notes climbing a fifth apart - the
   longest rising figure here, because it is the longest piece of work a player can finish - and it is not the goal chime
   (#1325, three notes) nor the streak (#506, two). Fires only on the completion branch, and #1339 makes that branch one-time per trail
   (it used to run on every arrival at a stop on a finished trail, which made this cue the sound of walking back to the same
   landmark), so it cannot become the sound of walking around. Through chime(), so mute, the volume pref, Low data and the
   unlocked-context rule apply. */
  chime([523, 659, 784, 1047], .1, 'sine', { gain: .11 });
}
function sfxReturn() { /* #1330 the returning player's one line - what happened while they were away - is the only thing on the
   screen that is about them, and it arrived in a deliberately quiet toast with no sound at all. Two warm notes a fifth apart,
   higher and rounder than the connection cue's rising pair and lower than the goal chime, so a welcome is not a reward and not
   a status change. #1333: they were 659 and 988, which is the invite cue note for note - a welcome and an invite arriving as the
   same sound - so the pair moved to 635 and 1014 - and not to the first pair I tried, which the gate refused because its upper note
   sat inside the mute cue's own note by less than the palette bar (#501, #539, #542) allows. Fires once per session: the caller sets state._welcomed before it speaks, and the read can run again on the
   same screen. Through chime(), so mute, the volume pref, Low data and the unlocked-context rule apply. */
  chime([635, 1014], .13, 'sine', { gain: .1 });
}
function sfxSaveLost() { /* #1329 the two session-recovery lines are the worst news the game can give a player - the server
   forgot the session, or it cannot be reached and nothing will save - and both arrived in a toast with no sound, on a screen
   the player is looking at the world rather than at the bottom of. Three low notes that sag, slower and longer than anything
   else in the build: a two-note fall is the connection cue (#1327) and a rising pair is a reward, so the shape that has to
   mean "something was lost" is neither. Through chime(), so mute, the volume pref, Low data and the unlocked-context rule
   apply. Not a loop: it fires once per recovery attempt, and the recovery promise dedupes the attempts. */
  chime([330, 262, 196], .16, 'sine', { gain: .1 });
}
function sfxNo() { /* #1328 the game says no in a toast and nothing else: a player taps a car across the road, the sheet
   closes on a line they may not read, and the tap reads as broken rather than as refused. One short low note, single and dull
   so it is not a pair like the connection cue and not a rising shape like a reward - a refusal is the one thing in the build
   that should sound like a door and not like a prize. Through chime(), so mute, the volume pref, Low data and the
   unlocked-context rule all apply. */
  chime([175], .1, 'triangle', { gain: .07 });
}
function sfxPickup() { /* #1326 a pickup is the most repeated action in the game and it was silent: the sparkles and the pop-out
   carry it visually, and a player collecting five in a row heard nothing. Two short notes a fifth apart, triangle so it is
   brighter than the hop, and a few cents of pitch spread per pickup (#490) because five identical blips in a row beat against
   each other. Quiet: it fires more often than anything else in the build. Goes through chime(), so mute, the volume pref, Low
   data and the unlocked-context rule all apply. */
  const f = 880 * (1 + (Math.random() - 0.5) * 0.06);
  chime([f, f * 1.5], .055, 'triangle', { gain: .09 });
}
function sfxGoal(allDone) { /* #1325 a daily goal completing was a toast and nothing else, in a game where the stamp, the streak,
   the drop and the badge all speak. Two rising notes for one goal, three for the fifth - the same family as the streak chime but
   a different shape, so the player hears which kind of thing happened without reading the line. Goes through chime(), so mute,
   the volume pref, Low data and an unlocked audio context apply exactly as they do to every other cue. */
  chime(allDone ? [659, 880, 1319] : [784, 1047], .11, 'sine', { gain: .12 });
}
function sfxStreak() { chime([855, 1141], .12, 'sine'); }
/* #519 the invite panel was the one action in the HUD that did nothing you could hear: the code appears after a round trip,
   so the panel's text changes with no other signal that anything happened, and a player who tapped Invite on a slow
   connection cannot tell the request from a tap that missed. Two sines rising, short, the same shape as the streak cue and
   quieter than the stamp. One cue per action: it fires when a code arrives, which is a click handler and never a repaint. */
function sfxInvite() { chime([659, 988], .1, 'sine', { gain: .13 }); }
/* #520 the Style Pavilion's fitting room is the only action in Sydney's outing and it was silent: the tap opens the Look
   panel and records the first stop, and the panel appearing is the whole of the answer. A soft two-note rise, quieter than
   the invite cue, one per tap because the handler is a click and never a repaint. */
function sfxFitting() { chime([587, 784], .09, 'sine', { gain: .12 }); }
function sfxBadge() {
  const now = performance.now();
  if (now - _badgeBurst.t > 10000) _badgeBurst.n = 0;
  _badgeBurst.t = now; _badgeBurst.n++;
  const gain = badgeCueGain(_badgeBurst.n); if (!gain) return;
  chime([1247, 1483], .09, 'sine', { gain: gain });
}
/* #501 a mint can fail, and a success cue with no failure cue makes silence mean two things - "still minting" and "it
   went wrong" - which is worse than no cue at all. So the failure gets its own: two notes falling 464 to 368, quieter than
   the success, so the pair is a direction rather than a volume. Both sit at least 91 cents from every other number the
   file plays, including the success notes, and falling is the one gesture nothing else in the game uses.
   One near-miss worth writing down: 464 is 8 cents from 523 x 2^(-2/12) = 466.16, a pentatonic step the pickup never plays
   because its k only multiplies upward. That is unreachable today, and it is the note this cue would land on if the pickup
   ever gained a downward transposition - so if that happens, move this note rather than widening the bar. */
function sfxBadgeFail() { chime([464, 368], .1, 'sine', { gain: .14 }); }
function sfxHop() { /* #198 batch 7: the hop is the most-pressed action in the game and it was the quietest - a short upward blip through the shared synth, so mute, the volume pref, Low data and an unlocked audio context all apply exactly as they do to every other cue. No sample: two oscillators. #490 a few cents of detune per fire, because a hundred identical blips a minute beat against each other. */
  chime([392, 587], .1, 'sine', { detune: (Math.random() * 2 - 1) * 12 });
}
function sfxThud() {
  const ac = sfxGate(); if (!ac) return; const t = ac.currentTime; /* #198: every cue respects Low data, this one did not */
  const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(55, t + .14);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.3, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + .2);
  o.connect(g).connect(ac.destination); o.onended = () => { o.disconnect(); g.disconnect(); }; o.start(t); o.stop(t + .24);
}
function sfxMount(on) { /* #198 batch 4: short clunk and rising chirp when you mount a vehicle, falling blip when you step off. Original synth, quiet. */
  const ac = sfxGate(); if (!ac) return; const t = ac.currentTime;
  const N = on ? [[110, 0, .12, 'sine', .16], [330, .07, .12, 'triangle', .07], [440, .14, .16, 'triangle', .06]] : [[330, 0, .1, 'triangle', .06], [196, .08, .14, 'sine', .08]];
  N.forEach(([f, d, len, ty, v]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = ty; o.frequency.setValueAtTime(f, t + d);
    g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(v, t + d + .01); g.gain.exponentialRampToValueAtTime(.0001, t + d + len);
    o.connect(g).connect(ac.destination); o.onended = () => { o.disconnect(); g.disconnect(); }; o.start(t + d); o.stop(t + d + len + .04); });
}
function sfxEmote(kind) { /* #198 batch 3: tiny original synth cue per emote. Quiet, off when muted or low data. */
  const ac = sfxGate(); if (!ac) return; const t = ac.currentTime;
  const P = { clap: [[1400, 0, .05, 'square', .04], [1400, .12, .05, 'square', .04]], heart: [[660, 0, .25, 'sine', .08], [880, .12, .35, 'sine', .07]], laugh: [[520, 0, .08, 'triangle', .07], [620, .1, .08, 'triangle', .07], [560, .2, .1, 'triangle', .07]],
    wave: [[500, 0, .25, 'sine', .06], [700, .1, .25, 'sine', .05]], jump: [[240, 0, .16, 'sine', .1], [420, .06, .14, 'sine', .08]], bow: [[196, 0, .35, 'sine', .08]], party: [[523, 0, .12, 'triangle', .07], [659, .1, .12, 'triangle', .07], [784, .2, .2, 'triangle', .07]] };
  const notes = P[kind] || [[440, 0, .12, 'sine', .05]];
  notes.forEach(([f, d, len, ty, v]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = ty; o.frequency.setValueAtTime(f, t + d);
    g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(v, t + d + .01); g.gain.exponentialRampToValueAtTime(.0001, t + d + len);
    o.connect(g).connect(ac.destination); o.onended = () => { o.disconnect(); g.disconnect(); }; o.start(t + d); o.stop(t + d + len + .04); });
}
function sfxStamp() { /* #198 batch 2: soft low thump then a rising two-note ping when a landmark stamps. Original synth, off when muted or low data. */
  const ac = sfxGate(); if (!ac) return; const t = ac.currentTime;
  [[120, 0, .14, 'sine', .22], [660, .08, .3, 'triangle', .09], [990, .2, .45, 'triangle', .08]].forEach(([f, d, len, ty, v]) => {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = ty; o.frequency.setValueAtTime(f, t + d); if (f < 200) o.frequency.exponentialRampToValueAtTime(60, t + d + len);
    g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(v, t + d + .015); g.gain.exponentialRampToValueAtTime(.0001, t + d + len);
    o.connect(g).connect(ac.destination); o.onended = () => { o.disconnect(); g.disconnect(); }; o.start(t + d); o.stop(t + d + len + .04);
  });
}
function sfxTaxi(kind) { /* #198 batch 5: taxi cues - hail chirp, cab-arrived double beep, door clunk when you hop in, soft chime when the ride ends. Original synth, quiet, off when muted or low data. */
  const ac = sfxGate(); if (!ac) return; const t = ac.currentTime;
  const P = { hail: [[740, 0, .09, 'square', .045], [988, .1, .12, 'square', .04]],
    arrive: [[660, 0, .1, 'sine', .07], [880, .13, .14, 'sine', .06]],
    in: [[120, 0, .13, 'sine', .16], [900, .05, .04, 'square', .03]],
    end: [[520, 0, .12, 'triangle', .06], [392, .1, .22, 'triangle', .05]] };
  const notes = P[kind] || [];
  notes.forEach(([f, d, len, ty, v]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = ty; o.frequency.setValueAtTime(f, t + d); if (f < 200) o.frequency.exponentialRampToValueAtTime(60, t + d + len);
    g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(v, t + d + .012); g.gain.exponentialRampToValueAtTime(.0001, t + d + len);
    o.connect(g).connect(ac.destination); o.onended = () => { o.disconnect(); g.disconnect(); }; o.start(t + d); o.stop(t + d + len + .04); });
}
function applyVol() { /* #198: the Volume row takes effect on the next sound; the tap that changes it is heard at the new level */
  const ac = audio(); if (!ac || !ac._out) return; const g = volGain(prefGet('vol', VOL_DEFAULT));
  try { ac._out.gain.setTargetAtTime(g, ac.currentTime, .02); } catch { ac._out.gain.value = g; }
}
let _recvAt = 0;
function sfxRecv() { /* #198 batch 10: a message from someone else arrives silently. The badge already counted it - chatBgPoll
  increments CHATBG.n and paints the dot on Menu - so the game knew and the player did not, which in a world with two people in
  it is the cue that matters most. Two notes rising, 302 then 403: clear of every other note in the palette by at least 40
  cents (46 from the drop's 294, 48 from the drop's 392), soft, and debounced so a burst of lines is one sound rather than five.
  Through sfxGate, so mute, Low data and an unlocked context all apply exactly as they do to every other cue. */
  const ac = sfxGate(); if (!ac) return; const t = ac.currentTime; if (t - _recvAt < .8) return; _recvAt = t;
  [[302, 0, .09, 'sine', .05], [403, .08, .12, 'sine', .042]].forEach(([f, d, len, ty, v]) => {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = ty; o.frequency.setValueAtTime(f, t + d);
    g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(v, t + d + .012); g.gain.exponentialRampToValueAtTime(.0001, t + d + len);
    o.connect(g).connect(ac.destination); o.onended = () => { o.disconnect(); g.disconnect(); }; o.start(t + d); o.stop(t + d + len + .02);
  });
}
function sfxSend() { /* #198 batch 6: a soft outgoing blip when your line posts in chat or a message. Original synth, quiet, off when muted or low data. */
  const ac = sfxGate(); if (!ac) return; const t = ac.currentTime;
  [[880, 0, .07, 'sine', .045], [1180, .05, .1, 'sine', .035]].forEach(([f, d, len, ty, v]) => {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = ty; o.frequency.setValueAtTime(f, t + d);
    g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(v, t + d + .01); g.gain.exponentialRampToValueAtTime(.0001, t + d + len);
    o.connect(g).connect(ac.destination); o.onended = () => { o.disconnect(); g.disconnect(); }; o.start(t + d); o.stop(t + d + len + .04);
  });
}
function sfxVoice(on) { /* #198 batch 6: a two-note rise when you join voice, the same shape falling when you leave. Original synth, quiet. */
  const ac = sfxGate(); if (!ac) return; const t = ac.currentTime;
  const N = on ? [[520, 0, .1, 'triangle', .06], [780, .09, .16, 'triangle', .055]] : [[780, 0, .1, 'triangle', .05], [520, .09, .16, 'triangle', .055]];
  N.forEach(([f, d, len, ty, v]) => {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = ty; o.frequency.setValueAtTime(f, t + d);
    g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(v, t + d + .012); g.gain.exponentialRampToValueAtTime(.0001, t + d + len);
    o.connect(g).connect(ac.destination); o.onended = () => { o.disconnect(); g.disconnect(); }; o.start(t + d); o.stop(t + d + len + .04);
  });
}
function sfxShutter(on) { /* #198 batch 6: a camera click when a clip starts, a softer one when it stops. Filtered noise ticks, no samples. */
  const ac = sfxGate(); if (!ac) return; const t = ac.currentTime;
  const hits = on ? [[0, .05, 2400, .09], [.06, .07, 1600, .07]] : [[0, .06, 1900, .06]];
  hits.forEach(([d, len, freq, v]) => {
    const n = Math.floor(ac.sampleRate * len), buf = ac.createBuffer(1, n, ac.sampleRate), dd = buf.getChannelData(0);
    for (let i = 0; i < n; i++) dd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 6);
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); src.buffer = buf;
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.1; g.gain.value = v;
    src.connect(f).connect(g).connect(ac.destination); src.onended = () => { src.disconnect(); f.disconnect(); g.disconnect(); }; src.start(t + d);
  });
}
function sfxSplash() { /* #500 the water was the last frequent action with no sound of its own: splashStep draws a ring on every stroke and nothing played, so stepping into the sea or a pool looked wet and sounded like nothing. One burst on the dry-to-water edge, built from filtered noise like the thunder, closed in a quarter of a second so it reads as water rather than as weather. Not a loop: a swim stroke that hisses forever is worse than silence. */
  const ac = sfxGate(); if (!ac) return; const t = ac.currentTime;
  const len = Math.floor(ac.sampleRate * .3), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); src.buffer = buf;
  f.type = 'bandpass'; f.Q.value = .8; f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(320, t + .22);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.14, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .28);
  src.connect(f).connect(g).connect(ac.destination); src.onended = () => { src.disconnect(); f.disconnect(); g.disconnect(); }; src.start(t);
}
function sfxThunder() { /* #198 batch 6: a low rolling rumble when the rain starts. Filtered noise, no samples. */
  const ac = sfxGate(); if (!ac) return; const t = ac.currentTime;
  const len = Math.floor(ac.sampleRate * 1.4), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); src.buffer = buf;
  f.type = 'lowpass'; f.Q.value = .6; f.frequency.setValueAtTime(260, t); f.frequency.exponentialRampToValueAtTime(90, t + 1.2);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.26, t + .12); g.gain.exponentialRampToValueAtTime(.0001, t + 1.35);
  src.connect(f).connect(g).connect(ac.destination); src.onended = () => { src.disconnect(); f.disconnect(); g.disconnect(); }; src.start(t);
}
addEventListener('pointerdown', e => { const t = e.target; if (t && t.closest && t.closest('button')) sfxTick(); }, { capture: true, passive: true });
let stepBuf = null;
function footstep(hard, run) { /* #85 short filtered noise tick: bright on asphalt and pavement, soft on ground */
  if (state.muted) return; const ac = audio(); if (!ac || ac.state !== 'running') { if (ac && ac.state === 'suspended') ac.resume().catch(() => {}); return; }
  if (!stepBuf) { stepBuf = ac.createBuffer(1, Math.floor(ac.sampleRate * .09), ac.sampleRate); const d = stepBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3); }
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); src.buffer = stepBuf;
  f.type = hard ? 'bandpass' : 'lowpass'; f.frequency.value = (hard ? 1700 : 520) * (.9 + Math.random() * .2); f.Q.value = hard ? 1.2 : .7;
  g.gain.value = (hard ? .06 : .09) * (run ? 1.25 : 1);
  src.connect(f).connect(g).connect(ac.destination); src.onended = () => { src.disconnect(); f.disconnect(); g.disconnect(); }; src.start();
}
/* #86 engine hum: pitch follows speed, base pitch per vehicle; built on first use, silent when muted, stopped, on a bike/aircraft or with the setting off */
/* #87 city music: a very quiet synth pad plus a slow note loop; scale and tempo depend on the city. Original, Web Audio only. */
const MUSIC_MODES = [[0,2,4,7,9],[0,3,5,7,10],[0,2,3,7,8],[0,2,5,7,9],[0,1,5,7,8],[0,2,4,6,9]];
let musicNode = null;
function musicTick(on, city) {
  const ac = audio(); if (!ac) return;
  if (!on || !city) { if (musicNode) { const n = musicNode; musicNode = null; clearInterval(n.iv); try { n.g.gain.setTargetAtTime(0, ac.currentTime, .6); n.o1.stop(ac.currentTime + 2.5); n.o2.stop(ac.currentTime + 2.5); } catch {} } return; }
  if (musicNode && musicNode.city === city) return;
  if (musicNode) musicTick(false, null);
  let h = 7; for (const c of String(city)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const mode = MUSIC_MODES[h % MUSIC_MODES.length], root = 110 * Math.pow(2, ((h >> 3) % 7) / 12), beat = 1400 + (h % 5) * 250;
  const g = ac.createGain(); g.gain.value = 0; g.connect(ac.destination);
  const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; f.connect(g);
  const o1 = ac.createOscillator(), o2 = ac.createOscillator(); o1.type = 'sine'; o2.type = 'triangle';
  o1.frequency.value = root; o2.frequency.value = root * 1.5; o2.detune.value = 6; o1.connect(f); o2.connect(f); o1.start(); o2.start();
  g.gain.setTargetAtTime(.022, ac.currentTime, 1.5);
  let step = h % mode.length;
  const iv = setInterval(() => {
    if (ac.state !== 'running') return;
    step = (step + 1 + (Math.random() < .35 ? 1 : 0)) % mode.length;
    const t = ac.currentTime, fr = root * 2 * Math.pow(2, mode[step] / 12);
    const o = ac.createOscillator(), e = ac.createGain(); o.type = 'sine'; o.frequency.value = fr;
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(.03, t + .05); e.gain.exponentialRampToValueAtTime(.0001, t + 1.6);
    o.connect(e); e.connect(f); o.start(t); o.stop(t + 1.7);
  }, beat);
  musicNode = { city, g, o1, o2, iv };
}
const ENGINE_BASE = { scooter: 95, bike: 70, taxi: 52, car: 50, suv: 44, pickup: 42, van: 40, roadster: 60, supercar: 66, boat: 46, flyster: 0 };
let engineNode = null;
function engineSound(kind, kmh, on) {
  const ac = audio(); if (!ac) return;
  if (!on || !ENGINE_BASE[kind]) { if (engineNode) { const n = engineNode; engineNode = null; try { n.g.gain.setTargetAtTime(0, ac.currentTime, .08); n.o.stop(ac.currentTime + .4); } catch {} setTimeout(() => { try { n.o.disconnect(); n.f.disconnect(); n.g.disconnect(); } catch {} }, 600); } return; }
  if (ac.state !== 'running') { if (ac.state === 'suspended') ac.resume().catch(() => {}); return; }
  if (!engineNode) { const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(); o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 300; g.gain.value = 0; o.connect(f).connect(g).connect(ac.destination); o.start(); engineNode = { o, f, g }; }
  const v = Math.min(kmh, 140) / 140, t = ac.currentTime;
  engineNode.o.frequency.setTargetAtTime(ENGINE_BASE[kind] * (1 + v * 1.8), t, .1);
  engineNode.f.frequency.setTargetAtTime(260 + v * 520, t, .1);
  engineNode.g.gain.setTargetAtTime(.012 + v * .03, t, .1);
}
let transitNode = null;
function transitSound(on, kind) { // 150i: crossing engine/ambience - air: low hum; sea: water noise. Follows the rainSound pattern; gain follows the crossing's own pacing (set in updatePlayer)
  const ac = audio(); if (!ac) return;
  if (on && !transitNode) {
    if (ac.state === 'suspended') ac.resume().catch(() => {}); // crossings start from a gate click (a user gesture), so resume is permitted
    const g = ac.createGain(); g.gain.value = 0;
    if (kind === 'air' || kind === 'road') {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = kind === 'road' ? 58 : 82;
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = kind === 'road' ? 240 : 320;
      o.connect(f).connect(g).connect(ac.destination); o.start();
      transitNode = { o, f, g, kind };
    } else {
      const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * .5;
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
      src.connect(f).connect(g).connect(ac.destination); src.start();
      transitNode = { src, f, g, kind };
    }
  } else if (!on && transitNode) { try { (transitNode.o || transitNode.src).stop(); } catch {} for(const n of [transitNode.o||transitNode.src,transitNode.f,transitNode.g]){try{n.disconnect();}catch{}} transitNode = null; }
}
let rainNode = null;
function rainSound(on) {
  const ac = audio(); if (!ac) return;
  if (on && !rainNode) {
    const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * .5;
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = .4;
    const g = ac.createGain(); g.gain.value = state.muted ? 0 : .12;
    src.connect(f).connect(g).connect(ac.destination); src.start();
    rainNode = { src, f, g };
  } else if (!on && rainNode) { try { rainNode.src.stop(); } catch {} for(const n of [rainNode.src,rainNode.f,rainNode.g]){try{n.disconnect();}catch{}} rainNode = null; }
  if (rainNode) rainNode.g.gain.value = state.muted ? 0 : .12;
}
/* #173 city bed: nothing plays until the first tap or key. Sound off, Low data, a hidden tab
   and a crossing all fade it out. Low data stays silent (no files either way; the bed is synthesized). */
let audioUnlocked = false, cityBed = null;
function noteAudioGesture() {
  audioUnlocked = true;
  if (AC && AC.state === 'suspended') AC.resume().catch(() => {});
}
addEventListener('pointerdown', noteAudioGesture, { capture: true, passive: true });
addEventListener('keydown', noteAudioGesture, true);
function silenceCityBed() {
  const b = cityBed;
  if (!b) return;
  cityBed = null;
  b.stop();
}
function cityAmbienceSync() {
  const on = audioUnlocked && prefGet('ambience', '0') === '1' && state.stage === 'play' && !state.transit && !state.muted && !lowData() && document.visibilityState === 'visible';
  const kind = on ? cityAmbienceKind(state.city) : null;
  if (!kind) { silenceCityBed(); return; }
  const ac = audio();
  if (!ac) return;
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  if (!cityBed || cityBed.kind !== kind || cityBed.city !== state.city) {
    silenceCityBed();
    cityBed = createCityBed(ac, kind, { steady: reducedMotion() });
    cityBed.city = state.city;
    try { cityBed.gain.gain.setTargetAtTime(1, ac.currentTime + 0.03, 0.7); cityBed._open = 1; } catch { /* no audio clock */ }
  }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) silenceCityBed(); });

/* ---------- toasts ---------- */
const toastHome=$('toasts').parentElement;
/* #1585 THE SENTENCE STARTS WITH A CAPITAL, wherever it came from. Refusals and errors reach this slot from three places: strings
   written here, strings the server wrote (an API error body goes straight into a refusal), and strings built at a call site. The
   server's are lowercase - "stay a minute where you are before you leave" was drawn exactly as sent - and a lowercase sentence in a
   styled card is the clearest tell of text that came out of a code path rather than out of the game. Fixed once here, at the point
   the sentence is spoken, so every refusal and error that ever passes through is covered instead of chasing strings one at a time.
   Only the first character is touched, and only when it is a letter: a line that starts with a number, a symbol or an emoji is
   already deliberate, and a line already capitalised is left exactly as it is. */
function spoken(text) {
  const s = typeof text === 'string' ? text : (text == null ? '' : String(text));
  if (!s) return s;
  const first = s.charAt(0);
  return /[a-z]/.test(first) ? first.toUpperCase() + s.slice(1) : s;
}
function pushToast(text, key, deco, kind) {
  /* #1583z ONE PIECE OF TEXT AT A TIME. The mission card owns the world while it is up, so a toast that would stack over it waits
     its turn instead of drawing - a transient line on top of the mission line breaks the rule whether or not it is transient.
     Refusals and errors are not decoration (deco falsy), and those still show: silence about a failed action is worse than two lines. */
  /* #1583z ONE TEXT SLOT, THREE PRIORITIES: an error or refusal outranks the mission card, and the card outranks decoration.
     Only the winner draws. A decoration arriving while the card is up is dropped (the card is the instruction, the decoration is
     not). A refusal arriving while the card is up makes the card step aside for as long as the refusal shows, and the card comes
     back on its own when it clears - so the player still reads one line at a time and the line is the one that matters. A second
     refusal replaces the first rather than queueing: a backlog is a thing the player has to sit through. */
  const cardEl = document.getElementById('move-hint');
  /* a decoration never draws beside an error either: the error holds the slot until it clears */
  if (deco) { const box1 = document.getElementById('toasts'); if (box1 && box1.querySelector('.lk-toast:not(.lk-deco)')) return; }
  if (cardEl && !cardEl.hidden) {
    if (deco) return;
    cardEl.hidden = true; state._cardHeld = true; syncTextSlot();
  }
  if (key) document.querySelectorAll('#toasts .lk-toast[data-key="' + key + '"]').forEach(n => n.remove());
  /* #1546 the stack sits above the composer while the chat panel is open: centred at its old height it covered the input and the
     player's own words, which is the one thing a refusal must not hide. Measured at draw time, cleared for every other panel. */
  try {
    const t = $('toasts'), inp = $('chat-input');
    const over = state.panel === 'chat' && inp && inp.getBoundingClientRect().top > 0;
    t.classList.toggle('lk-over-composer', !!over);
    /* BELOW the input, not above it: the space above the composer is the quick-send chips, which are tappable, and a refusal must not
       sit on a control. Under the field it covers only the room's help text, which is static and says nothing the refusal needs. */
    if (over) { t.style.top = Math.round(inp.getBoundingClientRect().bottom + 8) + 'px'; t.style.bottom = 'auto'; }
    else { t.style.top = ''; t.style.bottom = ''; }
    /* #1546 THE LEAST IMPORTANT TEXT STEPS ASIDE. Laid over the room's help paragraph the refusal read as a rendering fault - two
       sentences interleaved at the moment the player needs to read one of them. The help yields while the refusal shows and comes
       back when it clears, so there is never a collision and never a jitter: one line in that space at a time. */
    const help = $('chat-help');
    if (help) help.hidden = !!over;
  } catch (e) { /* a placement is never worth an error */ }
  const el = document.createElement('div');
  el.className = 'lk-toast' + (deco ? ' lk-deco' : '') + (key === 'welcome-back' ? ' lk-quiet' : ''); el.textContent = text; if (key) el.dataset.key = key; /* #386 the welcome line is a greeting, not an instruction: visibly lighter than the mission pill */
  $('toasts').appendChild(el); while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
  setTimeout(() => { el.remove(); try { const box0 = $('toasts'); if (state._cardHeld && box0 && !box0.querySelector('.lk-toast')) { state._cardHeld = false; const c0 = document.getElementById('move-hint'); if (c0) c0.hidden = false; syncTextSlot(); } } catch (e) {} try { const h = $('chat-help'), box = $('toasts'); if (h && state.panel === 'chat' && box && !box.querySelector('.lk-toast')) h.hidden = false; } catch (e) {} }, key === 'welcome-back' ? 5000 : 3400); /* #387 the return line gets five seconds: on a return it is often the only thing worth reading */
  /* #1352 the cue follows the kind, not the words. A toast that refuses an action says so at the call site, and the note comes
     from here, so a new refusal is silent only if someone deliberately labels it something else. This is the difference between
     a class and a vocabulary: the vocabulary could not see a message that arrived as a variable, and it swept a true empty
     state into the refusals (#1350). Only refusal carries a cue automatically - the other kinds are informational and the cues
     they do have are explicit, because a sound on every toast is the noise the first pass was written to avoid. */
  if (kind === 'refusal') { try { sfxNo(); } catch (e) {} }
}

/* #1347 a refusal is one event, so it is made in one place: the line the player reads and the one note that says it did not
   happen. Every refusal used to be a pushToast plus a hand-written sfxNo call, which is how two of them ended up silent and
   how the same cue ended up written out eleven times.
   #1355 corrected this comment, which had gone stale twice over: the note is not played here any more, it is played by the
   kind inside pushToast (#1352), and "a new refusal cannot be silent by accident" was false - the freeze call was a bare
   pushToast the scan could not see, and any refusal written that way still is silent. What is true is narrower and worth
   keeping straight: a refusal that goes through here or carries the kind is heard, and the scan in the test is a backstop
   for the ones that do not. */
/* #1540 THE RULE, STATED ONCE: A REFUSAL ANSWERS A TAP, SO IT IS NEVER DECORATIVE. Every call to this function follows something the
   player pressed - a send, a mint, a calendar file, a test sound, a join - and the server or the browser said no. A decorative toast
   is hidden while any panel is open (#1101 sets is-panel from state.panel, not from the matching panel), and the panels these refusals
   answer from stay open while the player is in them, so `deco: true` meant the sentence was created and then hidden every time: a
   sound with no words, on the one path where the player cannot work out why. Decorative stays for what nobody asked for - a hint, a
   nudge, a background note. The third argument is accepted and ignored so a stale call site cannot bring the bug back. */
/* #1550 TWO PARAMETERS, because that is what every caller passes and what the body uses. It took a third it ignored, kept alive by
   a test that called three "by design" - and a parameter named _deco tells the next reader that decoration is a thing a refusal
   can choose, which is the misreading #1540 closed at every call site. The signature now says what refuse does. */
function refuse(text, key) { pushToast(spoken(text), key, false, 'refusal'); }
/* #1386 what to say when a call fails. A 4xx carries the server's own sentence and that is the useful one; a 5xx or a network
   failure does not, and api()'s fallback message when the body has no error is literally "api 422", which is not a sentence
   for a player. One rule, used everywhere a refusal follows an api() call. */
function refusalText(e, fallback) {
  const m = e && e.message ? String(e.message) : '';
  if (e && e.status >= 400 && e.status < 500 && m && !/^api \d+$/.test(m)) return m;
  return fallback;
}
/* ---------- stage / panels ---------- */
function setStage(s) {
  if(s!=='play')closeRideSheets();
  /* #400 the tap-to-playable instrument needs a mark on the normal path too. `__earlyPlayAt` is only written when the city
     hands back a core early, so a slow device that never takes that path recorded nothing and a rig read "never playable"
     while the page was playing. This mark is written on every transition into play, whichever path got there. */
  if (s === 'play' && state.stage !== 'play') { try { window.__playAt = Math.round(performance.now()); } catch (e) {} honourCityParam(); }
  if (s === 'intro') s = 'onboard'; /* #XXX the intro card is gone: one card, and the stage behind it is the world */
  state.stage = s;
  $('play').hidden = false; /* the card sits on the world, never on a dark screen */
  $('onboard').hidden = s !== 'onboard';
  { const hud = document.querySelector('.lk-hud'); if (hud) hud.style.display = (s === 'play') ? '' : 'none'; } /* the HUD is the game, not the card */
  if (s === 'onboard') prefetchCities(); /* #205: start the city data while the player reads the join card, so tapping Play does not wait for it */
  $('district-tag').hidden = !(s === 'play');
  try { if (s === 'play' && sessionStorage.getItem('vagro.resetdone') === '1') { sessionStorage.removeItem('vagro.resetdone'); pushToast('Settings reset', 'reset'); } } catch { /* storage blocked: skip the toast */ } /* #61 follow-up: one short confirmation after the reload that Reset local settings triggers */
  const fg = $('first-goal'); if (fg) { if (s === 'play') syncFirstGoal(); else fg.hidden = true; } /* #163 */
  if (s === 'play') syncMissionLine(); else { const ml = $('mission-line'); if (ml) ml.hidden = true; } /* #1690 */
  if (s === 'play') moveHintWant = true; else hideMoveHint(false); /* #208 first-run drag cue, phones only, once per browser */
}
/* #208: a brand-new player on a phone gets no on-screen signal that dragging walks them, so they
   stand still and leave. One small pill, shown once, gone the moment they move (or after 12s). */
let moveHintTimer = null;
let moveHintWant = false;
let moveHintTried = false;
function moveHintEl() { return document.getElementById('move-hint'); }

/* #1628 THE FIRST TEN SECONDS, RECORDED INSTEAD OF INFERRED.
   Huu joined on a real phone, rendered at 60fps for forty-five seconds, never moved, never took a pickup that sat a few steps
   away, and was never offered a goal. None of that could be told apart from two other stories: the movement hint never drew on
   his screen, or he pushed the pad and nothing happened. We record movement and not input, so all three look identical in the
   rows. This arms once per session, at the first playable frame, and sends one small object ten seconds later:
     - was the walk card on screen at the playable frame, and again at ten seconds;
     - how many pointerdowns and pointermoves landed anywhere, and how many pointerdowns landed on the joystick;
     - which input path the session came up on, so the row says it rather than needing its timestamps read backwards.
   Counters only, no positions, no text, nothing that identifies a person. It sends once and then stops: a probe that keeps
   running is a cost on every frame for the life of the page. */
/* #1673 the frame sample's arithmetic, in one place so a test can run it: nearest-rank on the sorted intervals, in whole
   milliseconds. A session with no frames reports nulls rather than zeros - a device that never drew a frame has no frame time,
   and a zero would read as a perfect one. */
/* #1677 the shares of one frame, in per-mille, from the accumulator the loop fills. A share is what a fix can be aimed with:
   absolute milliseconds are a property of the machine, the proportion is a property of the game. Returns null when nothing was
   recorded, so a row says "not measured" instead of claiming a split of zeroes. */
function frameShares(ph) {
  try {
    const sum = (ph && ph.sum) || {};
    const keys = ['start', 'update', 'camera', 'hud', 'render'];
    let total = 0;
    for (const k of keys) { const v = Number(sum[k]); if (Number.isFinite(v) && v > 0) total += v; }
    if (!(total > 0)) return null;
    /* #1680 FIVE INDEPENDENT ROUNDINGS DO NOT SUM TO 1000. Rounding each share on its own leaves a total that is off by one or
       two about two times in five, and the server refuses a split that does not sum to exactly 1000 - so the split that would
       have told us where the frame went was silently dropped on 38.6% of real sessions (measured against the server's own
       sanitiser over 5,000 splits). The four smaller shares are floored and the largest takes the remainder, so the sum is 1000
       by construction and the server never has to repair anything the client sent. */
    const raw = keys.map(k => { const v = Number(sum[k]); return Number.isFinite(v) && v > 0 ? v / total * 1000 : 0; });
    let biggest = 0;
    for (let i = 1; i < raw.length; i++) if (raw[i] > raw[biggest]) biggest = i;
    const out = {}; let given = 0;
    keys.forEach((k, i) => { if (i === biggest) { out[k] = 0; return; } out[k] = Math.floor(raw[i]); given += out[k]; });
    out[keys[biggest]] = 1000 - given;
    return out;
  } catch (e) { return null; }
}
function frameStats(list) {
  try {
    const a = (list || []).filter(d => Number.isFinite(d) && d > 0).sort((x, y) => x - y);
    if (!a.length) return { p50: null, p95: null, n: 0 };
    const at = p => Math.round(a[Math.min(a.length - 1, Math.max(0, Math.round(p * (a.length - 1))))]);
    return { p50: at(0.5), p95: at(0.95), n: a.length };
  } catch (e) { return { p50: null, p95: null, n: 0 }; }
}
function armFirstTouchProbe() {
  if (state._ftpArmed) return;
  state._ftpArmed = true;
  const c = state._ftp = { downs: 0, moves: 0, pad: 0, hintAt3s: null, hintAt10s: null, frames: [], last: 0 };
  /* #1677 THE PHASE SPLIT GOES TO THE PHONE TOO. Measured on a desktop it said the loop's own work is 5% of the interval, which
     answers nothing about a phone: the shares are what survive a slow machine, and the only machine that matters is the one that
     plays. Five clock reads per frame for the same ten seconds the frame sample already covers is the whole cost, and it stops
     with the probe. */
  try { _ph.on = true; _ph.sum = {}; _ph.n = 0; _ph.last = 0; } catch (e) { /* measurement only */ }
  /* #1631 offsetParent IS NULL FOR A FIXED ELEMENT, VISIBLE OR NOT. `#move-hint` is position: fixed, so the first version of this
     test answered false for every player on every path: it reported "the card was not on screen" for a card drawn across the
     middle of the screen. A measurement that cannot say yes is worse than no measurement, because it looks like a finding.
     What is true of a visible card, fixed or not: the hidden attribute is off, computed visibility is not hidden, and the box
     has real width. */
  const hintShown = () => {
    const el = moveHintEl();
    if (!el || el.hidden) return false;
    try { if (getComputedStyle(el).visibility === 'hidden') return false; } catch (e) { /* no style engine: fall through to the box */ }
    try { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; } catch (e) { return false; }
  };
  /* #1632 THREE SECONDS, NOT THE FRAME ITSELF. The card is drawn on a frame after the player becomes playable, so a sample taken
     on that frame could not read true on any path - it read false for every player, including one who saw the card a moment
     later. Three seconds is long enough to see a prompt card and short enough that a late one is still a finding. */
  setTimeout(() => {
    try { c.hintAt3s = hintShown(); } catch (e) { c.hintAt3s = null; }
    /* #1690 THE SAMPLE NOBODY WAS SENDING. The three-second reading was taken and then held until the ten-second write, so every
       session shorter than ten seconds had no reading at all - and those are the sessions this instrument exists to explain.
       It goes on its own now, with nothing else in the payload: the pointer counts and the frame sample are cumulative, and
       the server's COALESCE would freeze them at their three-second values if they were sent twice. */
    try { logSessionGoal('first_touch', null, { probe: { hintAt3s: c.hintAt3s } }); } catch (e) { /* measurement only */ }
  }, 3000);
  const onDown = () => { c.downs++; };
  const onMove = () => { c.moves++; };
  /* #1645 THE PAD TOUCH IS COUNTED WHERE THE PAD IS ACTUALLY TAKEN. It used to count pointerdowns on #joy, and #joy is
     pointer-events: none in style.css because the stick is created by a pointerdown on the canvas and drawn at the thumb -
     so the counter could never say anything but 0. Measured on the first qualifying arrival (Explorer2965, 1 Jan): ten
     pointerdowns, 360 pointermoves, pad_touches 0, moved at 1.07 s. A column that cannot say yes teaches the next person to
     ignore it, which is the same defect as the offsetParent card probe above. The count now happens in the canvas handler at
     the moment it opens the stick (see the pointerdown block), which is the event a player makes when they take the pad. */
  const joy = document.getElementById('joy');
  try {
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('pointermove', onMove, true);
    if (joy && getComputedStyle(joy).pointerEvents !== 'none') joy.addEventListener('pointerdown', () => { c.pad++; }, true); /* kept for any build that makes the pad hittable */
  } catch (e) { /* a browser without pointer events writes nulls, which is the honest answer */ }
  setTimeout(() => {
    try { c.hintAt10s = hintShown(); } catch (e) { c.hintAt10s = null; }
    /* #1673 the frame sample rides the probe that already exists: no new door, no new table, and it is sent once */
    const fr = frameStats(c.frames);
    /* #1677 shares in per-mille, so a phone's split and a desktop's can be compared without either machine's milliseconds */
    const fs2 = frameShares(_ph);
    try { logSessionGoal('first_touch', null, { probe: { hintAt3s: c.hintAt3s, hintAt10s: c.hintAt10s, downs: c.downs, moves: c.moves, padTouches: c.pad, tapSource: state._tapSource || null, frameP50: fr.p50, frameP95: fr.p95, frameN: fr.n, frameSplit: fs2 } }); } catch (e) { /* measurement only */ }
    try { _ph.on = false; _ph.sum = {}; } catch (e) { /* measurement only */ } /* #1677 the split stops with the sample, like the pointer counts */
    state._ftp = null; /* #1645 the count stops with the send: a probe that keeps counting is a cost on every frame for the life of the page */
    try {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('pointermove', onMove, true);
      if (joy) joy.removeEventListener('pointerdown', onPad, true);
    } catch (e) { /* already gone */ }
  }, 10000);
}
const leftyOn = () => prefGet('lefty', '0') === '1';
function syncSideHints() { /* #238 the movement hint and the canvas label both say which side does what, so both follow the Left-handed setting from one place */
  /* #296 the hint is one line now (the look cue was cut): nothing to rewrite per side */
  const cv = document.getElementById('canvas');
  if (cv && cv.setAttribute) cv.setAttribute('aria-label', canvasLabel(leftyOn()));
}
/* #208: the cue is armed when the play stage opens, but it can only be shown once the player exists
   and the city has finished building, so the frame loop calls this until it has had its one try. */
function maybeShowMoveHint() {
  const el = moveHintEl();
  if (!el || state.stage !== 'play' || !player || state._cityBusy) return false;
  if (state.panel && state.panel !== 'none') return false; /* #1419 not while a panel owns the screen: returning false leaves the try armed for when the world is back */
  moveHintTried = true;
  if (prefGet('seenmove', '') === '1') return true;
  if (!helpUsesTouch(window.matchMedia.bind(window), navigator.maxTouchPoints)) return true;
  if (!el.hidden) return true; /* #1630 already up: asking twice must not restart the card's clock or re-announce it */
  el._t0 = Date.now();
  /* #1643 THE CARD OPENS WITH THE OBJECTIVE, NOT WITH A SENTENCE ABOUT THE PAD. The pad now reads as a control and answers the
     first touch, so "Drag the pad. Push to run, swipe up to jump." was explaining something the player can see and feel; the one
     line his taste allows is better spent saying where to go. The pad sentence stays as the fallback for a session with no
     objective to name, because then there is nothing better to say. */
  try {
    const b0 = el.querySelector('b');
    const line0 = moveHintEscalation(targetLineName(), metresToLandmark(), missionStep());
    if (b0 && line0) b0.textContent = line0;
  } catch (e) { /* a hint never fails a frame */ }
  el.hidden = false;
  syncTextSlot();
  /* AND IT BECOMES THE OBJECTIVE AS SOON AS THERE IS ONE TO NAME. At the first paint the mission target does not exist yet - the
     world is still settling - so the card opens with the fallback sentence and would otherwise keep it until the eight-second
     nudge. This looks for the objective line for six seconds, half a second at a time, and takes it the moment it appears. */
  try {
    let tries = 0;
    const wantLine = setInterval(() => {
      tries++;
      const el2 = moveHintEl(), b2 = el2 && el2.querySelector('b');
      const l2 = moveHintEscalation(targetLineName(), metresToLandmark(), missionStep());
      if (l2 && b2 && !el2.hidden) { if (b2.textContent !== l2) b2.textContent = l2; clearInterval(wantLine); return; }
      if (tries >= 12 || !el2 || el2.hidden) clearInterval(wantLine);
    }, 500);
  } catch (e) { /* a hint never fails a frame */ }
  { const tc = document.getElementById('thumb-cue'); if (tc) tc.hidden = false; } /* #319 the thumb cue keeps showing after the card retires on a tap: it leaves on the first real walk */

  clearTimeout(moveHintTimer);
  /* #313 the cue no longer retires on a clock. The old 12-second timer hid it and wrote seenmove=1 whether or not
     anyone had walked, so a phone player who spent 15 seconds reading lost the only instruction telling them how
     to move, and it never came back. It now waits for the player to actually move. */
  return true;
}
/* #1585 ONE LINE OF TEXT AT A TIME, ON DESKTOP TOO. The rule so far covered the text slot (refusal over card over decoration),
   but the static hint line at the bottom of a desktop HUD sits outside it: a player with a mission card up reads the card and
   "Walk over things to collect · WASD to move · Shift to run · Drag to look" at the same time, which is the two-lines-of-text the
   rule exists to stop. The card elements are the two the game already has, so this reads them rather than tracking a second flag:
   whichever path shows or hides a card calls syncTextSlot, and CSS hides the hint line while one is up.
   THE ANSWER TO "IS IT ONLY THE HINT LINE": yes on desktop. The walk card (#move-hint) is phone-only - helpUsesTouch gates it - so
   on a desktop the only card that can meet the hint line is #next-thing. On the phone the hint line is hidden by a media query
   below 520px, and the thumb cue and district tag are hidden by the same states that hide the card. So this closes the one case. */
function syncTextSlot() {
  try {
    const mh = document.getElementById('move-hint');
    const nt = document.getElementById('next-thing');
    const up = !!((mh && !mh.hidden) || (nt && !nt.hidden));
    document.body.classList.toggle('lk-card-up', up);
  } catch (e) { /* a class on the body is never worth breaking a frame */ }
}
function hideMoveHint(remember) {
  const el = moveHintEl();
  clearTimeout(moveHintTimer);
  if (el && !el.hidden) el.hidden = true;
  syncTextSlot();
  if (remember) prefSet('seenmove', '1');
}
/* #366 the idle nudge: eight seconds with no movement and the thumb ring gives one slow glow, then one every ten
   seconds for as long as the player still has not moved. On the first glow the walk card's second line swaps to
   "drag anywhere to walk". Same ring, same card, no new element, no extra text, and all of it stops on the first move. */
let idleNudgeT = 0;
/* #599 the one escalation a stuck player gets has never fired. #366 meant to swap the walk card's second line at the eight
   second glow, and it queried a <span> the card has never had (index.html: one <b>, no span), so the card said the same
   sentence for as long as the player stood there. Measured on the live domain, a marked account at phone size that never
   touches anything reads "Drag the pad to walk." at 2, 8, 14, 20, 26, 32, 40, 50, 60 and 70 seconds - and that player is
   the largest bucket there is: the accounts that never earn a point are the ones that never move.
   The property: once the player has been shown how to walk and has not walked, the card names WHAT to walk to, from the
   same two numbers the chip is already using (the landmark's short name and its distance). One line, same element, no new
   card, and only while the mission is still the stamp - a player who has stamped here is not told to go and stamp. */
/* #601 the line that names the destination names the place, not its description. "Big Ben, Elizabeth Tower" is 27 characters
   of which the last 16 are the tower's other name; measured on the live build at 320, 360 and 393, the chip ran under the
   icon rail at every one of them and clipped mid-word at the two narrowest. The first comma is where a landmark's own name
   ends and its description begins. The order matters and is pinned by the test: cairo's name is 'Giza pyramids (Giza, near
   Cairo)', which HAS a comma, and it survives only because the parenthetical is stripped before the split - landmarkPlaceName
   never sees that one. london and singapore are the two names where the split itself is what shortens them, and every other
   name has no comma and is returned unchanged. */
function landmarkPlaceName(name) {
  const s = String(name == null ? '' : name);
  const i = s.indexOf(',');
  return (i > 0 ? s.slice(0, i) : s).trim();
}
/* #604 "37 m" is two tokens, so at the exact width where the line wraps the unit can be left alone on a second line - which
   is what 390 and 391 px do to the longest names. A non-breaking space makes the number and its unit one token, so a wrap
   can only ever fall before the whole measurement. One helper, so every line that prints a distance prints it the same way. */
function metres(n) { return Math.round(n) + '\u00a0m'; }
/* #1424m the escalation has one job: name the destination. #1424k moved the name out of the chip and into the card, and the
   card's sentence had grown to "Drag the pad to walk to X Layer Spire" - 34 characters carrying the pad instruction the base
   sentence already taught, plus a qualifier for a landmark the player is standing nine metres from. Main's correction, measured
   on the deployed card at 320 and 390: the base sentence teaches the pad ("Drag the pad to walk."), this one says where to go
   ("Walk to the spire."), one job each. At 320 the card is 2 lines / 36 px of text / 56 px tall, identical to the base
   sentence; at 390 it is 1 line / 18 px / 38 px, shorter than the base. Frames /downloads/padcand-N1-320.png and the 390 pair.
   #1424u the sentence prints the landmark's own name again, and the guard becomes real: "Walk to the spire." was true in the hub
   and a lie in the other thirty-six cities, where the landmark is a gate, a tower or an opera house. The card names the place
   the player is looking at, in full - no truncation, no ellipsis, no head-noun substitution - because the one moment this line
   matters is the moment the player cannot name the landmark themselves. Bounds measured on the shipped card: at 320 every name
   is 2 lines / 56 px except mumbai "Gateway of India" and sydney "Sydney Opera House" at 3 lines / 74 px, and at 390 every name
   is 2 lines / 56 px; at 320 the tallest card clears Run by 8 px and the pad by 38 px (rig tallname320.js, frame
   /downloads/tallname-mumbai-320.png). */
/* the distance the card counts down, from the player to the landmark of the city they are standing in */
/* what the current objective is called, for the one line that names it */
function targetLineName() {
  try {
    const step = missionStep();
    if (step === 'stamp') return state._lmName;
    if (step === 'collect') return 'the gem';
    if (step === 'traveler') return 'the traveler';
    return null;
  } catch (e) { return null; }
}
function metresToLandmark() {
  try {
    if (!player) return null;
    /* the target comes from missionTarget(), the same source the objective pill counts from: two distances on one screen that
       disagree is worse than one that is missing, and a second source is how that happens. */
    const t = missionTarget();
    if (!t) return null;
    const d = Math.hypot(player.x - t.x, player.z - t.z);
    return Number.isFinite(d) ? Math.max(0, Math.round(d)) : null;
  } catch (e) { return null; }
}
/* #1656 THE WORLD NAMES ITSELF. The ping sent `screen: state.panel || 'none'`, and 'none' is exactly what state.panel holds while a
   player is in the world with no panel open - which is where a first session is actually spent. So 540 of 735 session rows said
   "none", the same value a row that recorded nothing would carry, and the column could not answer the one question it exists for:
   where a first session stops. 'world' is now a value it can hold, and "none" in a row means only that the row predates this.
   READING THE COLUMN BEFORE THIS FIX: "none" means NOT RECORDED. It does not mean the player was on no screen. */
function screenName() {
  try { const p = state && state.panel; return (p && p !== 'none') ? String(p).slice(0, 40) : 'world'; } catch (e) { return 'world'; }
}
function moveHintEscalation(name, metres, step) {
  if (!name) return null;
  /* #1639 THE LINE ACKNOWLEDGES PROGRESS, IN THE ONE LINE HE ALREADY APPROVED. The card named the target and then said nothing
     for as long as the player stood there, so a person could not tell playing from waiting. It now carries the live distance and
     counts down as they walk, and it changes when they arrive - no marker on the object, no arrow, no beam, nothing added to the
     world, because he asked for exactly that to be removed twice on the 28th (see the note at the objective pill). The line is
     the whole HUD. */
  if (metres == null) return 'Walk to ' + name + '.';
  /* the arrival line says what to DO with the thing, and the verb depends on what it is: "Stamp the gem" was the first
     version's output, measured on the live build, and it tells a player to stamp something that is picked up */
  if (metres <= 6) return step === 'collect' ? 'You are here. Pick it up.' : (step === 'traveler' ? 'You are here. Say hello.' : 'You are here. Stamp ' + name + '.');
  return 'Walk to ' + name + ' · ' + metres + ' m.';
}
function idleNudgeOn() {
  try {
    const b = moveHintEl() && moveHintEl().querySelector('b');
    if (!b || state._mvSeen) return;
    if (missionStep() !== 'stamp') return;
    /* #1424k the surface guard is gone, and so is the reason for it. #1402/#1411/#1415 asked whether the chip or the
       goal pill already named the destination and stood this line down when one did, because the chip was naming the same
       place and the same distance verbatim. The chip carries the distance alone now, and the pill cannot be up while this
       card is (it is gated on the first collect, and a collect is a move, which retires the card), so for a player standing
       still this line is the only thing that names the goal. What must not come back is a second sentence: this replaces
       the card's line rather than joining it. */
    const line = moveHintEscalation(state._lmName, metresToLandmark(), missionStep());
    if (line && b.textContent !== line) b.textContent = line;
    /* and it keeps counting while the card is up: one timer, one line, cleared the moment the card goes or the player moves */
    if (!state._lmTick) state._lmTick = setInterval(() => {
      try {
        const el2 = moveHintEl(), b2 = el2 && el2.querySelector('b');
        /* #1653 the tick used to stop on _mvSeen, which means "has moved EVER" - so it died at the player's first step and the
           card that #1640 brings back could never count down. It stops when the card is gone or the player is moving now, which
           are the two states where the number cannot change. */
        /* #1657 the guard #1186 added for this same variable, in the frame loop three lines from the other use: a tick that runs
           before the world has a player would throw on every second, and a cleared timer is the right answer when there is no
           player to ask about. */
        if (!el2 || el2.hidden || !player || player.moving) { clearInterval(state._lmTick); state._lmTick = 0; return; }
        const l2 = moveHintEscalation(state._lmName, metresToLandmark(), missionStep());
        if (l2 && b2 && b2.textContent !== l2) b2.textContent = l2;
      } catch (e) { clearInterval(state._lmTick); state._lmTick = 0; }
    }, 1000);
  } catch (e) { /* a hint never fails a frame */ }
}
function idleNudgeOff() {
  const tc = document.getElementById('thumb-cue'); if (tc) tc.classList.remove('is-idle');
  const sp = moveHintEl() && moveHintEl().querySelector('span');
  /* #296 single line, no per-side rewrite */
}
function armIdleNudge() {
  if (state._idleArmed || state._mvSeen || prefGet('seenmove', '') === '1') return;
  state._idleArmed = true;
  const tc = document.getElementById('thumb-cue'); if (!tc) return;
  tc.classList.add('is-idle'); /* the CSS animation carries the 8 s delay, so the first glow lands exactly eight seconds after the pad appears */
  const ring = tc.querySelector('.lk-tc-ring');
  if (ring) ring.addEventListener('animationstart', ev => { if (ev.animationName === 'lk-tc-idle' && !state._mvSeen) idleNudgeOn(); });
}
/* #208: the cue retires on the first real input - a touch on the world or a movement key - not on
   the player's position, because the spawn settles by itself and that would retire it untouched. */
try {
  const _mhStage = document.getElementById('stage');
  /* #340 a pointerdown on the stage is not a walk: measured on the live domain, a real touch drag left the player at the same
     coordinate (0.00 m moved) and still retired this card, so the one instruction a new player had vanished without them going
     anywhere - and because the retire path also skipped `seenmove`, the card could come back later. The card now retires where
     the player actually moves (the frame loop, which records seenmove in the same tick) or where they collect, and nowhere else.
     A player who taps and does not walk keeps the instruction that tells them how to walk, and the idle nudge still escalates it
     to "drag the pad to walk" at eight seconds. */
} catch { /* no listeners: the 12s timer still retires it */ }
let panelOpener = null;
function isShown(el) {
  if (!el || !el.isConnected) return false;
  for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
    if (n.hidden) return false;
    const s = getComputedStyle(n);
    if (s.display === 'none' || s.visibility === 'hidden') return false;
  }
  return true;
}
function focusableIn(root) {
  const out = [];
  for (const el of root.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')) {
    if (el.disabled || el.tabIndex < 0 || (el.tagName === 'INPUT' && el.type === 'hidden')) continue;
    if (el.closest('[hidden]')) continue;
    if (!isShown(el)) continue;
    out.push(el);
  }
  return out;
}
function openDialog() {
  if (state.panel && state.panel !== 'none') {
    const el = $('panel-' + state.panel);
    if (el && !el.hidden) return el;
  }
  const gate = $('panel-gate');
  if (gate && !gate.hidden) return gate;
  return null;
}
function focusDialog(el) {
  /* #245 Close is not the thing to land on: a stray Enter would shut the panel, and a ring on Close is the loudest mark on the screen.
     When Close is the first control, focus the panel itself (it takes focus, so a keyboard user is still inside the dialog and Tab reaches the real controls) and let the ring stay quiet. */
  const items = focusableIn(el);
  const target = (items[0] && items[0].hasAttribute('data-close')) ? el : (items[0] || el);
  target.focus({ preventScroll: true });
}
function restorePanelFocus() {
  const back = panelOpener;
  panelOpener = null;
  const ae = document.activeElement;
  if (ae && ae !== document.body && ae !== document.documentElement && isShown(ae) && !ae.closest('.lk-panel')) return;
  const candidate = isShown(back) ? back : $('btn-menu');
  if (isShown(candidate)) candidate.focus({ preventScroll: true });
}
function setPanel(p, quiet) {
  const prev = state.panel;
  const opener = document.activeElement && document.activeElement.closest ? document.activeElement.closest('button, a, [role="button"]') : null;
  closeGate(); /* #543 not reachable today, and it will be the day someone moves a button: every panel opener - menu, goals,
     travel, passport, settings, explore, the points pill - lives inside header.lk-hud, which .lk-gate-open hides with
     visibility:hidden and pointer-events:none, so no side panel can be opened over an open gate. If one ever can, this line
     fires the close tone first and sfxPanel's 120 ms debounce then drops the open tone, so the player hears "closed" for a
     panel that just opened. Whoever unhides an opener has to handle that. */
  state.panel = state.panel === p ? 'none' : p;
  /* #1462r THE CARD DOES NOT SIT OVER A PANEL. maybeOfferNextThing refuses to SHOW while a panel is open, but a card shown on the
     world stayed up when the player opened one afterwards - the guard checked one side of a two-sided condition. */
  if (state.panel !== 'none' && state._nextThingUp) hideNextThing();
  document.body.classList.toggle('lk-panel-open',state.panel!=='none');
  if (!quiet) { try { sfxPanel(state.panel !== 'none'); } catch (e) {} } /* #198 batch 9: the panel itself, not only its buttons. #548 quiet is for a programmatic reset: a caller that is already making its own sound must not stack a second tone on the same gesture */
  if(state.panel!=='none'){closeRideSheets();state._resetInput?.();}
  if (state.panel !== 'none' && typeof hideArrival === 'function') hideArrival(); // a side panel owns the screen; don't float the arrival banner over it
  /* #1419 the walk card is a world hint, so no panel is where it belongs. CSS already hides it while a panel is open; this
     line stops it coming back when the panel closes if the player has since moved, and re-arms the one try so a player who
     opened a panel before ever seeing the card still gets it once the world is back. */
  if (state.panel !== 'none') { try { hideMoveHint(false); moveHintTried = false; } catch (e) {} }
  (state.panel==='voice'?$('voice-feedback'):state.panel==='echo'?$('echo-feedback'):toastHome).appendChild($('toasts'));
  $('toasts').classList.toggle('is-panel', state.panel !== 'none'); // panels own the screen: decorative toasts hide behind them, must-see feedback (errors, refusals, confirmations) still shows
  $('panel-explore').hidden = state.panel !== 'explore';
  $('explore-discovery').hidden=!discovery.available;$('explore-discovery').textContent=state.city==='cairo'?'Open Cairo discovery walk':state.city==='london'?'Open London discovery walk':state.city==='paris'?'Open Paris discovery walk':state.city==='tokyo'?'Open Tokyo discovery walk':'Open Sydney discovery walk';
  $('panel-discovery').hidden=state.panel!=='discovery';
  if(state.panel==='passport')fillPassportWho();
  if(state.panel==='explore'){drawExploreMap($('explore-map-preview'),worldData,player);outing.render();footballVisit.render();}
  if(state.panel==='explore'){
    const panel=$('panel-explore');
    if(!lowData()){panel.querySelectorAll('[data-srcset]').forEach(el=>{el.srcset=el.dataset.srcset;delete el.dataset.srcset;});
    panel.querySelectorAll('[data-src]').forEach(el=>{el.src=el.dataset.src;delete el.dataset.src;});} /* #52 Low data skips the optional illustration */
  }
  $('panel-board').hidden = state.panel !== 'board';
  $('panel-look').hidden = state.panel !== 'look';
  $('panel-help').hidden = state.panel !== 'help';
  $('panel-travel').hidden = state.panel !== 'travel';
  $('panel-localmap').hidden = state.panel !== 'localmap';
  if (state.panel === 'localmap') localMap.refresh(state.city);
  $('panel-goals').hidden = state.panel !== 'goals';
  if (state.panel === 'goals') renderGoals();
  $('panel-settings').hidden = state.panel !== 'settings';
  if (state.panel === 'settings') renderSettings();
  $('panel-passport').hidden = state.panel !== 'passport';
  if (state.panel === 'passport') { renderPassport(); takeReadReceipts(); }
  $('panel-games').hidden = state.panel !== 'games';
  $('panel-ludo').hidden = state.panel !== 'ludo';
  $('panel-echo').hidden = state.panel !== 'echo';
  $('panel-freeze').hidden = state.panel !== 'freeze';
  $('panel-voice').hidden = state.panel !== 'voice';
  if (state.panel === 'voice') voiceMinutesRefresh();
  $('panel-dm').hidden = state.panel !== 'dm' || !SOCIAL_ON;
  if (state.panel === 'dm' && SOCIAL_ON) dmOpen(); else dmStop();
  $('panel-account').hidden = state.panel !== 'account';
  if (state.panel === 'account') acctOpen();
  $('panel-chat').hidden = state.panel !== 'chat';
  if (state.panel === 'chat') chatOpen(); else chatStop();
  $('panel-events').hidden = state.panel !== 'events';
  if (state.panel === 'events') renderEvents();
  if (state.panel === 'ludo') ludoOpen(); else ludoStop();
  if (state.panel === 'echo') echoOpen(); else echoStop();
  if (state.panel === 'freeze') freezeOpen(); else freezeStop();
  if (state.panel === 'travel') renderTravel();
  if (state.panel === 'board') renderBoard(); else boardClock.stop();
  if (state.panel === 'look') renderLook();
  // #37: move focus into the open panel, and back to the control that opened it.
  if (state.panel !== 'none' && state.panel !== prev) {
    panelOpener = opener;
    const panel = $('panel-' + state.panel);
    queueMicrotask(() => {
      if (state.panel === 'none' || !panel || panel.hidden) return;
      if (panel.contains(document.activeElement)) return;
      focusDialog(panel);
    });
  } else if (state.panel === 'none' && prev && prev !== 'none') {
    queueMicrotask(() => { if (state.panel === 'none') restorePanelFocus(); });
  }
}
function setPoints(n) {
  state.points = n;
  $('points-num').textContent = n;
  $('points-pill')?.setAttribute('aria-label', n + ' points. Open leaderboards');
  $('board-points').textContent = n;
  if (state.account) { $('board-you-note').textContent = state.account.name + ' · lifetime points'; state.account.points = n; saveAccount(); }
}

/* ================= 3D ================= */
let renderer, scene, camera, worldData, sun, hemi;

/* Dusk grade (reference mood pass): cool/darken per-world sky+fog, warm/dim sun. Constant tweaks only - same lights, same passes. */
const _duskHSL = {};
function duskCool(hex) { const c = new Color(hex); c.getHSL(_duskHSL); c.setHSL((_duskHSL.h + .045) % 1, Math.min(1, _duskHSL.s * .75), Math.max(.11, _duskHSL.l * .6)); return '#' + c.getHexString(); } // shift hue toward blue, moderate desat+darken (readability kept)
function duskWarm(hex) { return '#' + new Color(hex).lerp(new Color('#ffc98f'), .8).getHexString(); }
const DUSK_SKY = duskCool('#8fd3ee'), DUSK_FOG = duskCool('#a8dcee');
function applyDuskGrade(w) { w.sky = duskCool(w.sky || '#8fd3ee'); w.fog = duskCool(w.fog || '#a8dcee'); w.sun = w.sun ? [duskWarm(w.sun[0]), w.sun[1] * .9] : ['#ffc98f', 1.72]; return w; }
let player = null, playerVel = new Vector3();
const cam = { yaw: Math.PI, pitch: .42, dist: 8.2, fp: false, target: new Vector3() };
/* #1372 one bearing, one formula: the yaw that looks from the player at a point is computed here and nowhere else.
   Three places used to type Math.atan2(x - player.x, z - player.z) out by hand - the join link, the clue view and the
   "N m that way" line - so they agreed only because the three expressions happened to match. They now cannot drift. */
function bearingTo(x, z) { return Math.atan2(x - player.x, z - player.z); }
const keys = {};
const remotes = new Map();
const pickups = [];
let rainPts = null, birdsGrp = null;

const labelMeasure = document.createElement('canvas').getContext('2d');
function makeLabel(cls, html) {
  const el = document.createElement('div');
  el.className = 'lk-label3d ' + cls; el.innerHTML = html;
  $('labels').appendChild(el);
  labelMeasure.font = '700 14px system-ui, sans-serif';
  return { el, pos: new Vector3(), visible: true, width: Math.ceil(labelMeasure.measureText(el.textContent).width) + 26, height: 30, screen: null };
}
const _v = new Vector3();
function placeLabel(l, x, y, z, inset, occupied) {
  l.screen = null;
  _v.set(x, y, z).project(camera);
  if (_v.z > 1 || (inset && Math.abs(_v.x) > inset)) { l.el.style.display = 'none'; return; }
  const px=(_v.x*.5+.5)*innerWidth, py=(-_v.y*.5+.5)*innerHeight;
  const rect={left:px-l.width/2,right:px+l.width/2,top:py-l.height,bottom:py};
  if(occupied && (rect.left<8||rect.right>innerWidth-8||rect.top<8||rect.bottom>innerHeight-8||occupied.some(r=>rect.left<r.right+6&&rect.right>r.left-6&&rect.top<r.bottom+6&&rect.bottom>r.top-6))){l.el.style.display='none';return;}
  l.screen=rect;if(occupied)occupied.push(rect);
  l.el.style.display = 'block';
  l.el.style.left = ((_v.x * .5 + .5) * 100) + '%';
  l.el.style.top = ((-_v.y * .5 + .5) * 100) + '%';
}

function initThree() {
  const canvas = $('canvas');
  renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: new URLSearchParams(location.search).has('capture') }); // capture param: local capture builds only, lets tooling read canvas pixels
  /* #1424y THE SHADER CHECK IS A DEBUG FEATURE AND IT COSTS SECONDS ON A PHONE. three's WebGLProgram calls getProgramInfoLog on EVERY
     program when debug.checkShaderErrors is true, which is the default, and that call forces the link to complete synchronously on the
     main thread. Measured on the live build at 4x CPU: 2,992 ms and 2,157 ms of self time in getProgramInfoLog, blocks of up to
     2,985 ms after the join card had painted, and a tap on the card that waited 3,014 ms for its next frame. The log is only useful
     when a link has failed, so it is off by default and one query parameter brings it back for the day a shader actually breaks. */
  renderer.debug.checkShaderErrors = new URLSearchParams(location.search).has('shadercheck');
  if (new URLSearchParams(location.search).has('capture')) window.__game = { get state() { return state; }, get renderer() { return renderer; }, get scene() { return typeof scene !== 'undefined' ? scene : null; } }; // capture-only debug hook
  /* #1530 A CAPTURE-ONLY ROSTER SEAM, for the one surface a reply fixture cannot reach: the star is drawn in the voice roster, so it
     only exists inside a live voice session. This hook sets what the renderer reads and nothing else - it is inert without ?capture,
     it cannot send a request, write a row or start a connection, and it only exists so a screenshot can show the Requested, Friend
     and refused states that nobody has ever looked at. */
  if (new URLSearchParams(location.search).has('capture')) window.__captureRoster = (members) => {
    try {
      V.on = true; V.members = (members || []).map(m => ({ id: String(m.id), name: String(m.name || 'Player'), listenOnly: false, muted: false }));
      voiceRender();
      /* the roster lives in the live view, which is hidden until a session is: showing it is part of showing the state, and it is
         still capture-only, still sets nothing the app acts on */
      const live = $('voice-live'), intro = $('voice-intro');
      if (live) live.hidden = false; if (intro) intro.hidden = true;
      return true;
    } catch (e) { window.__captureRosterErr = String((e && e.message) || e); return false; }
  };
  /* #1533 A CAPTURE-ONLY SEAM FOR THE DAY'S GOAL MARKER. The marked row only exists while the HUD is holding a goal, which a reply
     fixture cannot produce - so the one row that says TODAY had never been photographed. This sets the held key and repaints the
     panel; inert without ?capture, it cannot write a row or send a request, and the HUD's own pick logic may clear the key again
     (it releases a held goal that is done or no longer offered), which is the behaviour being photographed rather than a bug. */
  if (new URLSearchParams(location.search).has('capture')) window.__captureGoal = (key) => {
    try { state._dailyKey = key ? String(key) : null; state._dailyKeyDay = key ? ((state._serverGoals && state._serverGoals.day) || null) : null; if (state.panel === 'goals') renderGoals(); return state._dailyKey; }
    catch (e) { window.__captureGoalErr = String((e && e.message) || e); return false; }
  };
  // Pause local simulation while the renderer has no usable graphics context.
  const recovery=document.createElement('section');recovery.id='graphics-recovery';recovery.hidden=true;recovery.setAttribute('role','status');recovery.setAttribute('aria-live','polite');
  recovery.innerHTML='<strong>Graphics paused</strong><p>Waiting for the picture to return. Movement is paused. Keep this tab open to keep session-only finds.</p>';
  document.body.append(recovery);
  const gfxNotice=createRecoveryNotice(()=>{recovery.hidden=false;document.body.classList.add('lk-graphics-down');},()=>{recovery.hidden=true;document.body.classList.remove('lk-graphics-down');}); /* #23: a drop that restores within ~1 s never shows the overlay; movement is paused at once either way */
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();state.graphicsDown=true;state._resetInput?.();$('play').inert=true;gfxNotice.lost();});
  canvas.addEventListener('webglcontextrestored',()=>{state.graphicsDown=false;state._resetInput?.();$('play').inert=false;gfxNotice.restored();sizeRenderer();});
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap; /* perf pass (Dec 1): PCF is ~2x cheaper than PCFSoft on mid phones, near-identical at this scene scale */
  renderer.outputColorSpace = SRGBColorSpace;

  scene = new Scene();

  scene.background = new Color(DUSK_SKY);
  scene.fog = new Fog(DUSK_FOG, 70, 320);

  camera = new PerspectiveCamera(55, 1, .1, 900);

  hemi = new HemisphereLight('#8ab2da', '#4e7a54', 1.05);
  scene.add(hemi);
  sun = new DirectionalLight('#ffc98f', 1.85);
  sun.position.set(-68, 64, -36);
  sun.castShadow = true;
  const SMALL_SCREEN=matchMedia('(max-width: 640px)').matches;
  sun.shadow.mapSize.set(SMALL_SCREEN ? 1024 : 2048, SMALL_SCREEN ? 1024 : 2048); // 4x fewer shadow texels on phones; softens shadow edges slightly
  sun.shadow.camera.left = -70; sun.shadow.camera.right = 70;
  sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70;
  sun.shadow.camera.far = 400; sun.shadow.bias = -.0004;
  scene.add(sun); scene.add(sun.target);

  worldData = applyDuskGrade(buildWorld(scene));
  mountLibraryArt(worldData, state.city);
  pruneSmallShadowCasters(scene); // #130: tiny props stop paying the sun shadow pass

  // rain (hidden until monsoon)
  const rainGeo = new BufferGeometry();
  const N = 1400, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pos[i * 3] = rand(-40, 40); pos[i * 3 + 1] = rand(0, 40); pos[i * 3 + 2] = rand(-40, 40); }
  rainGeo.setAttribute('position', new BufferAttribute(pos, 3));
  rainPts = new Points(rainGeo, new PointsMaterial({ color: '#cfe6f2', size: .14, transparent: true, opacity: .7 }));
  rainPts.frustumCulled = false; // recycled camera-local drops do not share a fixed world-space bound
  rainPts.visible = false; scene.add(rainPts);

  window.addEventListener('resize', sizeRenderer);
  sizeRenderer();
}
/* #52 low-memory default: phones that report 3 GB or less start on Battery saver graphics (render scale 1, slower LED screens); an explicit choice in Settings always wins */
/* #52 Low data: one saved switch (vagro.pref.lowdata, default off). On: world poll pauses while the tab is hidden and slows when you stand still, optional images are skipped, graphics use the Saver path. Voice never starts by itself (it only joins from the Voice panel). */
function lowData() { return prefGet('lowdata', '0') === '1'; }
function effQuality() { return lowData() ? 'saver' : prefGet('quality', defQuality()); }
function defQuality() { try { const m = navigator.deviceMemory; return (m && m <= 3) ? 'saver' : 'auto'; } catch { return 'auto'; } }
function prefGet(k, d) { try { return localStorage.getItem('vagro.pref.' + k) || d; } catch { return d; } }
function prefSet(k, v) { try { localStorage.setItem('vagro.pref.' + k, v); } catch { /* private mode: setting lasts this session only */ } }
/* #11 one short helper for reduced motion (was three scattered matchMedia checks) */
function reducedMotion() { try { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); } catch { return false; } }
function speedUnit() { return prefGet('speedunit', 'kmh') === 'mph' ? 'mph' : 'kmh'; } /* #125 display only: the speedometer converts km/h, gameplay speeds are untouched */
function applySpeedo() { const u = document.querySelector('#speedo .lk-spu'); if (u) u.textContent = speedUnit() === 'mph' ? 'mph' : 'km/h'; state._spV = undefined; document.body.dataset.speedo = prefGet('speedo', 'dark'); document.body.dataset.lefty = prefGet('lefty', '0'); syncSideHints(); } /* #238 */
function applyTextScale() { applySpeedo(); document.documentElement.style.setProperty('--ui-scale', prefGet('text', '1')); document.documentElement.style.fontSize = (Number(prefGet('text', '1')) * 100) + '%'; }
function renderSettings() {
  const q = prefGet('quality', defQuality()), t = prefGet('text', '1'), ds = prefGet('dragspeed', '1');
  { const su = speedUnit(); document.querySelectorAll('#panel-settings [data-su]').forEach(b => { const on = b.dataset.su === su; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); }); } /* Jason ST-1 */
  { const sp = prefGet('speedo', 'dark'); document.querySelectorAll('#panel-settings [data-sp]').forEach(b => { const on = b.dataset.sp === sp; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); }); }
  { const on = prefGet('shake', '1') === '1'; const b = $('st-shake'); if (b) { b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'On' : 'Off'; } }
  { const on = prefGet('ambience', '0') === '1'; const b = $('st-ambience'); if (b) { b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'On' : 'Off'; } } /* #197 */
  { const on = prefGet('music', '0') === '1'; const b = $('st-music'); if (b) { b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'On' : 'Off'; } }
  { const on = prefGet('engine', '1') === '1'; const b = $('st-engine'); if (b) { b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'On' : 'Off'; } }
  { const on = prefGet('steps', '1') === '1'; const b = $('st-steps'); if (b) { b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'On' : 'Off'; } }
  { const on = prefGet('lefty', '0') === '1'; const b = $('st-lefty'); if (b) { b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'On' : 'Off'; } }
  { const on = prefGet('clippreview', '0') === '1'; const b = $('st-clippreview'); if (b) { b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'On' : 'Off'; } }
  { const cs = prefGet('clipstyle', 'cine'); document.querySelectorAll('#panel-settings [data-cs]').forEach(b => { const on = b.dataset.cs === cs; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); }); }
  { const cl = prefGet('cliplen', '30'); document.querySelectorAll('#panel-settings [data-cl]').forEach(b => { const on = b.dataset.cl === cl; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); }); }
  document.querySelectorAll('#panel-settings [data-ds]').forEach(b => { const on = b.dataset.ds === ds; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
  document.querySelectorAll('#panel-settings [data-q]').forEach(b => { const on = b.dataset.q === q; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
  document.querySelectorAll('#panel-settings [data-t]').forEach(b => { const on = b.dataset.t === t; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
  { const on = lowData(); const b = $('st-lowdata'); if (b) { b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'On' : 'Off'; b.classList.toggle('is-on', on); } }
  const hb = $('st-hints'); if (hb) { const on = prefGet('hints', 'off') === 'on'; hb.textContent = on ? 'On' : 'Off'; hb.setAttribute('aria-pressed', String(on)); hb.classList.toggle('is-on', on); }
  const gb = $('st-pill'); if (gb) { const on = prefGet('goalpill', 'off') === 'on'; gb.textContent = on ? 'On' : 'Off'; gb.setAttribute('aria-pressed', String(on)); gb.classList.toggle('is-on', on); } /* #1465 */
  const s = $('st-sound'); s.textContent = state.muted ? 'Off' : 'On'; s.setAttribute('aria-pressed', String(!state.muted)); s.classList.toggle('is-on', !state.muted);
  { const v = prefGet('vol', VOL_DEFAULT); document.querySelectorAll('#panel-settings [data-vol]').forEach(b => { const on = b.dataset.vol === v; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); }); } /* #198 */
}
const GOAL_COUNT_WORDS = { 1: 'One', 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five' }; /* #1405 the panel's header counts the offered set in words */
/* #1462 the goal list and the "what next" line live in /next-thing.js, so the line can be tested without a browser and the test drives
   the same list the game does. #33 daily route challenge: distance on any ride, bike, car, boat or aircraft */
/* #1481 THE DAY IS THE SERVER'S. `new Date()` here keyed the day's goal counts to the device's own date while the streak and the
   pill used the server's, so a phone a day out wrote its counts under a day the server does not call today and the two answers
   described different days. The server's `today` is the answer once it has arrived; the device's date is only the first-frames
   fallback. See /server-day.js for the function and its test. */
function goalDay() { return goalDayFrom(state._todayDay); }
function goalState() { try { const s = JSON.parse(localStorage.getItem('vagro.goals') || '{}'); if (s.day === goalDay()) return s; } catch { /* fresh day */ } return { day: goalDay(), n: {}, cities: [] }; }
/* #1433 WHAT THIS SESSION WAS GIVEN, written once per event per page load. A real returning session left nothing to read about
   which goal it was offered or whether the greeting drew, so the report could only say what did NOT happen. One POST per event,
   fire and forget: a measurement never blocks the line, and a failed write is not retried, because a missing sample is better than
   a session that stutters on telemetry. */
const _sessGoalSent = new Set();
/* #1549 THE OFFER WAS LOGGED ONLY IF THE TOKEN WON THE RACE. This returned nothing and dropped the event whenever the token was
   not there yet, while the caller advanced its held goal regardless - so the draw that happened before the account arrived was
   never logged and never retried, and the session's offer was lost for good. Measured on the funnel: 2 sessions recorded an
   offer against 502 rows, while 89 of those rows recorded reaching a goal, which is the same route, the same token and the same
   helper. It now answers whether the event is recorded (true) or still owed (false), so the caller can hold its state and the
   next draw tries again. A write that LEFT and failed is still not retried: one missing sample beats a session that stutters on
   telemetry, and the distinction is whether the request was ever handed to api(). */
function logSessionGoal(field, goal, extra) {
  try {
    if (!state.account || !state.account.token) return false;
    const k = field + ':' + (goal || '');
    if (_sessGoalSent.has(k)) return true;
    _sessGoalSent.add(k);
    /* #1628 an optional third argument, merged into the body: the first-touch probe is a sample rather than a goal, but it is
       the same route and the same once-per-field guard, and a second hand-written POST would be a second place for the field
       name to drift out of the server's allow-list. */
    api('/players/' + state.account.playerId + '/session-goal', { method: 'POST', body: JSON.stringify(Object.assign({ field, goal: goal || null }, extra || {})) }).catch(() => {});
    return true;
  } catch (e) { return false; /* never let telemetry throw into the frame */ }
}
let _goalsFast = null, _goalsFastT = 0; /* #354 missionStep() runs every frame and now needs the collect count, so read the goals once per half second instead of once per frame */
/* #1477 DID A GOAL GET FINISHED IN THE PLAYER'S OWN DAY. The day's goal counts live in localStorage keyed by the local day
   (`goalState`), so this is the client's own answer to the question the streak rule asks, and it is the only thing the ping adds. */
function goalKeptToday() { try { const s = goalState(); const n = s && s.n ? s.n : {}; return Object.keys(n).some(k => (n[k] || 0) > 0); } catch { return false; } }
/* #1477d WHICH DAY THE SERVER COUNTS. `goalKeptToday` reads localStorage, which is one device's memory of one browser: a player who
   kept today on their phone opened the game on a laptop and saw the pill hollow while the number read kept, which is the retention
   signal failing exactly the player who came back. The server holds `last_day` - the last day that counted, in the player's own day -
   so it is sent with the join and with the ping that changes the streak, and it decides when it is known. */
/* #1477e BOTH SIDES OF THE COMPARISON COME FROM THE SERVER. `last_day` was being compared against the browser's date, so a device
   whose timezone disagreed with the stored offset could be a day out and read open on a day that was kept - the same wrong answer as
   the device split, by a different route. `today` is the server's own answer for this player. The local counts are an OPTIMISTIC
   ADD only: they can light the pill the moment a goal lands, and they can never put it out. */
/* #1479 THE SERVER'S RECORD DECIDES, AND THE LOCAL COUNT IS A BORROWED LIGHT WITH A SHORT FUSE.
   #1477e had it the other way round: `goalKeptToday()` returned true first, before any server value was consulted, so a collect the
   server REFUSED still read as a kept day for the rest of the day - the pill showed kept on a tap that was never awarded, and the
   same local count rode the next ping up as `kept: 1`, so the server kept the day too. The mechanic we shipped this morning says a
   day costs a goal; that defect let a refused tap pay for it.
   Now: `last_day === today` from the server is the only thing that can say a day is kept. The local count may light the pill
   optimistically between the tap and the award - that is the frame the mechanic exists for - but only inside a bounded window, and a
   refusal clears it immediately (see refuseCollectCredit below) rather than letting it age out with the day. */
const KEPT_OPTIMISTIC_MS = 20000;
let _keptOptimisticAt = 0;
function keptTodayNow() {
  const k = state._keptDay, t = state._todayDay;
  const known = typeof k === 'string' && typeof t === 'string' && !!k && !!t;
  if (known && k === t) return true;                                  /* the server says the day is kept */
  const fresh = _keptOptimisticAt && Date.now() - _keptOptimisticAt < KEPT_OPTIMISTIC_MS;
  return !!(fresh && goalKeptToday());                                /* a borrowed light, bounded, never the answer */
}
/* A REFUSED COLLECT PUTS THE DAY BACK. Called from the collect's own failure path for any status: the local count this collect
   moved is restored to what it was before the tap, the optimistic light goes out, and the pill repaints from the server's answer. */
/* #1487 THE PAINTED CLASS MUST NOT OUTLIVE THE PREDICATE. The class is written when a goal lands and again when a reply arrives, so
   with pings flowing it is right within a second. A backgrounded tab with no network has neither: the light would stay lit past the
   twenty seconds that justify it, which is the one case left where the pill promises something the server has not confirmed. Two
   repaints fix it without a timer per frame: one when the window becomes visible again, and one when the optimistic window expires. */
function repaintPillFromPredicate() { try { const sp = $('streak-pill'); if (sp && !sp.hidden) sp.classList.toggle('lk-pill-open', !keptTodayNow()); } catch (e) { /* paint only */ } }
try { document.addEventListener('visibilitychange', () => { if (!document.hidden) repaintPillFromPredicate(); }); } catch (e) { /* a listener is never worth a frame */ }
function refuseCollectCredit() {
  _keptOptimisticAt = 0;
  try { if (state._goalsBeforeCollect) { localStorage.setItem('vagro.goals', state._goalsBeforeCollect); state._goalsBeforeCollect = null; _goalsFast = null; } } catch (e) { /* a restore that fails must not fail the frame */ }
  try { const sp = $('streak-pill'); if (sp && !sp.hidden) sp.classList.toggle('lk-pill-open', !keptTodayNow()); } catch (e) { /* paint only */ }
}
function goalStateFast() { const t = Date.now(); if (!_goalsFast || t - _goalsFastT > 500) { _goalsFast = goalState(); _goalsFastT = t; } return _goalsFast; }
function bumpGoal(key, city, amt, opts) {
  try {
    const s = goalState(), g = GOALS.find(x => x[0] === key); if (!g) return false;
    if (!goalOffered(g)) return false; /* #1338 not in the set the player was given, so it cannot move the day */
    const before = s.n[key] || 0; if (before >= g[2]) return false;
    if (key === 'city') { if (!city || s.cities.includes(city)) return; s.cities.push(city); s.n.city = s.cities.length; } else s.n[key] = Math.min(g[2], before + (amt || 1));
    localStorage.setItem('vagro.goals', JSON.stringify(s)); _goalsFast = null;
    /* #1482 THE BORROWED LIGHT ONLY COMES FROM GOALS THE SERVER WILL CERTAINLY COUNT. #1479 lit the pill for twenty seconds from
       any local goal progress, and the server is now the only witness (#1480) - so a route goal finished across a connection gap
       (the server only counts distance between accepted steps within 250 m) or a city goal whose arrival the server had not accepted
       yet would light the pill and then put it out twenty seconds later. A reward that appears and is withdrawn reads as a bug or a
       cheat, and it lands on the player on the worst connection. So the light is only set by the three goals whose local count IS
       the server's count: collect, stamp and chat are written from the server's own answer, so the fifth collect that lights the
       pill is a collect the server paid for. Route and city light on the next ping instead, which is a second later - the mechanic
       still answers instantly where it can, and never promises what the server will refuse.
       THE TRADE ON THE ROUTE GOAL, stated so nobody reads "a player can lose a day" without the size of it: the route goal is one of
       five, the other four do not depend on movement at all, and a player who finishes all five still keeps the day on any of them. */
    if (key === 'collect' || key === 'stamp' || key === 'chat') { _keptOptimisticAt = Date.now(); setTimeout(repaintPillFromPredicate, KEPT_OPTIMISTIC_MS + 50); /* #1487 the light goes out on its own even if no ping ever arrives */ }
    state._goalProgressAt = Date.now(); /* #1462j the idle clock: progress resets it, so the card waits for a player who has stopped */
    logSessionGoal('reached', key); /* #1433 a goal that moved, on the session row */
    if (key === 'stamp') { state._fgStamp = (s.n.stamp || 0) >= 1; if (state._fgStamp) { prefSet('fgoal', '1'); state._fgNext = true; } }
    /* #1424zh EVERY goal change repaints the pill, not just the stamp. The collect step hides the pill (#337) and the 700 ms repaint
       below only ran while the pill was visible, so finishing the fifth item moved the mission to the traveler and left the pill
       hidden with a stale 'Stamp the landmark' label: nothing ever asked it to render again. Measured by ops/rig/collectgate.mjs. */
    syncFirstGoal(); /* #326 the pill cached _fgNext as false at the first sync of the session, so finishing the stamp left it reading "Done" with no next step: set it here, at the moment the stamp lands */ /* #163 #209 once stamped, the welcome goal never comes back */
    if (s.n[key] >= g[2]) { /* #249 a caller that shows the news itself (the arrival card) passes quiet, so the player sees one element instead of a card and a toast stacked under it */
      if (!(opts && opts.quiet)) { pushToast('Goal done: ' + g[1], 'goal'); sfxGoal(false); } /* #1325 the toast has words; this is the part that carries across the room. Quiet stays quiet: the caller is showing its own news and, for a stamp, its own cue. */
      if (goalsOffered().every(x => (s.n[x[0]] || 0) >= x[2])) {
        showNextThing('close'); /* #1462 the day is closed: offer the next thing rather than a toast that fades */
        /* #1362 the greeting is retired here, where the fact is known, not in the pill's render. #1361 set the mark inside
           syncFirstGoal, in a branch that needs the greeting to be on screen at the instant the day closes - and the one goal
           most likely to close the day last, "Travel 400 m on a vehicle", completes during a crossing, when the pill is hidden and the
           700ms interval skips the render entirely. So the mark was skipped on exactly the path it was written for.
           Consequence, deliberate: the mark is per session, so a tab left open across midnight gets no greeting for the new
           day while the slot and the panel reset to it. That is the second long-lived-tab consequence in two days, after the
           slot moving at midnight (#1348); both are "the session is the session" and both are written down where they happen. */
        if (state._returning) state._fgWelcomeDone = 1;
        setTimeout(() => { pushToast('All of today\'s goals done. See you tomorrow.', 'goal'); sfxGoal(true); }, 1200);
      }
      return true;
    }
  } catch { /* goals are cosmetic */ }
  return false;
}
/* #217 a returning player gets one line in the goal slot: welcome back, and how many of today's five goals are left.
   First visits never see it (state._returning is read before the first play), and it retires by itself once all five are done. */
function goalsLeft() {
  const st = goalState(); let n = 0;
  for (const g of goalsOffered()) if ((st.n[g[0]] || 0) < g[2]) n++; /* #1338 the same set the slot picks from */
  return n;
}
function fgWelcome() {
  if (!state._returning) return null;
  /* #1424h the answer can land late - opening the board resyncs, a collect success resyncs, the online event resyncs - and a
     "Welcome back" minutes into a session is the same small lie in the other direction as greeting a first-timer. After the
     first minute the greeting retires for the session, which keeps the rule the whole change is built on: missing is better
     than wrong. */
  if (state._fgBootAt == null) state._fgBootAt = Date.now();
  if (Date.now() - state._fgBootAt > 60000) { state._fgWelcomeDone = 1; return null; }
  /* #1361 a greeting retires for the session once the goals it counts are done. #1338 made the offered set grow when company
     arrives, so a player who finished their four goals alone could finish the day, read "All of today's goals done", and then
     see "Welcome back. 1 daily goal left" reappear the moment someone joined the city - the greeting for an arrival that had
     already been greeted. The slot still picks the newly offered goal; it just does not re-greet them. */
  if (state._fgWelcomeDone) return null;
  const left = goalsLeft();
  if (!left) {
    /* #1363 the day can close without a goal completing: when company leaves, the chat goal drops out of the offered set and
       the count reaches zero by subtraction. The mark has to be written wherever the zero is first seen, so it is written
       here as well as in bumpGoal - and BOTH are needed, which is why they are commented together. bumpGoal's line covers a
       completion that happens while the pill is hidden (a crossing, the trail line, the collect step); this line covers a
       shrink with no completion at all. Deleting either one puts back a path where the greeting returns for a day that
       already closed. */
    if (state._returning) state._fgWelcomeDone = 1;
    return null;
  }
  const nm = (state.account && state.account.name) || '';
  return { label: nm ? 'Welcome back, ' + nm + '.' : 'Welcome back.', count: left + (left === 1 ? ' daily goal left' : ' daily goals left') };
}
/* #214 the next step after the first stamp is a real one: another city. It retires when the player arrives somewhere that is not the city they stamped in. */
function fgNextActive() {
  if (prefGet('fgoalnext', '0') === '1') return false;
  const sc = prefGet('fgstampcity', '');
  if (sc && state.city && sc !== state.city) { prefSet('fgoalnext', '1'); return false; }
  return true;
}
/* #163 the hub has no items, so the first goal a new player can finish is the landmark stamp. On a phone that list sits inside Menu. One line, no points. */
let _travHelpT0 = 0; let _travHelpTimer = 0; let _travTick = 0; /* #252 module-scope so the 20 s clock survives anything that churns state */
/* #325 one instruction at a time. The first-visit steps run in a fixed order - stamp, traveler, collect - and
   only the active one is allowed on screen. Before this, finishing the stamp put two open tasks in front of the
   player at once, with different instructions and no priority: the goal pill said "find the little traveler" while
   the daily line said "collect 5 items", and the collectibles sit behind the spawn while the spire is ahead. */
/* #328 where the active objective actually is, in world coordinates, so the HUD can point at it. */
function missionTarget() {
  const step = missionStep();
  if (!step) return null;
  if (step === 'stamp') return { x: 0, z: -26, kind: 'stamp' };
  if (step === 'traveler' && state._trav) return { x: state._trav.x, z: state._trav.z, kind: 'traveler' };
  /* #325 the trail step is the one right after the stamp, and it had no target at all, so the chip fell back to the share
     line while the pill asked the player to visit another city. The trail's next stop is a city, not a point, so the target
     is the exit that leads out of this one: the road gate when the city has one. */
  /* #327 the trail's next stop is a city, so the target is the way out of this one: the NEAREST gate of the three, not the
     road gate. A coastal city's ferry is usually nearer and is often the only route to an overseas stop, and the three
     cities the Pacific trail ends in (Tokyo, Sydney, Auckland) have no road gate at all - they are coastal, so the nearest
     gate covers them. The target carries which gate it is, so the chip can name the pier, the airport or the gate. */
  if (step === 'trail') {
    /* #328 the nearest gate is only useful if its mode can actually reach the trail's next city. openGate filters the
       destination list by mode: road lists only ROAD_LINKS[city], sea lists coastal cities, air lists everything. In Paris
       with Berlin next, the road gate walks the player to a list Berlin is not in, and Berlin is not coastal either - only
       the airport lists it. So: road when the next city is on the road network from here, sea when it is coastal, air
       otherwise (and air is always included, because it lists every city). */
    const next = state._trailLine && state._trailLine.next;
    const canRoad = !!(next && (ROAD_LINKS[state.city] || []).includes(next));
    const canSea = !!(next && isCoastal(next));
    const gates = [...((worldData && (worldData.airports || (worldData.airport ? [worldData.airport] : []))) || []).map(a => ['air', a]),
                   ...(canSea ? [['sea', worldData && worldData.ferry]] : []),
                   ...(canRoad ? [['road', worldData && worldData.roadGate]] : [])];
    let best = null, bd = 1e9;
    for (const [k, g] of gates) if (g && Number.isFinite(g.x) && Number.isFinite(g.z)) { const d = Math.hypot(g.x - player.x, g.z - player.z); if (d < bd) { bd = d; best = { x: g.x, z: g.z, kind: 'trail', gate: k }; } }
    return best;
  }
  if (step === 'collect' && player) {
    let best = null, bd = 1e9;
    for (const q of pickups) { if (!q.alive) continue; const d = Math.hypot(q.x - player.x, q.z - player.z); if (d < bd) { bd = d; best = q; } }
    if (best) return { x: best.x, z: best.z, kind: 'collect' };
  }
  return null;
}
function missionStep() {
  if (!player || state.stage !== 'play' || state.transit) return null;
  /* #363 a label-only district has no landmark to stamp, so the queue cannot ask for a stamp there. Returning 'stamp'
     suppressed both the pill and the daily line, and a player who arrived was left with a place label and nothing to do.
     Null hands the screen to the daily goals, which pick a goal that can actually be finished where they stand. */
  if (state.city !== 'elysiumhub' && !LANDMARK_NAMES[state.city]) return null;
  if (!(state._passport && state._passport[state.city])) return 'stamp';
  /* #370 the queue is stamp, then collect, then the traveler, in every city. Collect is the one step that always has a
     direction - the chevron and the beam point at the nearest item - so a stranger should meet it second and the hunt
     last. It used to be stamp, traveler, collect, and in a city whose items sit 27 m away that put the hunt in front of
     the only step a player can always follow. */
  /* #441 after the stamp the next thing a player is told is the trail they are already on, not a chore about items:
     the landmark they just reached is one stop of a walk through the world, and that walk has a next city in it. */
  if (state._trailLine && state._trailCity === state.city) return 'trail';
  { const cg = GOALS.find(g => g[0] === 'collect'); if ((goalStateFast().n.collect || 0) < (cg ? cg[2] : 5)) return 'collect'; }
  if (state._trav && !(state._travFound && state._travFound[state.city])) {
    /* #370 the hunt must not hold the screen forever. The step gets its hint at 20 s (#252); if the traveler is still
       not found at 45 s the mission hands over - the pill goes back to the next thing, the traveler stays in the world
       to be found whenever, and the handover is remembered per city so it does not re-arm on the next frame. */
    if (state._travCity !== state.city) { state._travCity = state.city; state._travT0 = Date.now(); state._travGivenUp = null; }
    if (state._travGivenUp === state.city) return null;
    if (!state._travT0) state._travT0 = Date.now();
    if (Date.now() - state._travT0 > 45000) { state._travGivenUp = state.city; return null; }
    return 'traveler';
  }
  return null;
}
/* #296 the spire has to be on screen before the pill asks a new player to walk to it: a distance to something off
   frame is noise beside the one instruction already up. Projection only, no new state. */
const _fgV = new Vector3();
function landmarkOnScreen() {
  if (!camera) return false;
  _fgV.set(0, 5, -26).project(camera);
  if (_fgV.z > 1) return false;
  return Math.abs(_fgV.x) < 0.9 && Math.abs(_fgV.y) < 0.9;
}
/* #297 the first collect is the handover: before it the walk hint is the only instruction, after it the pill is. */
/* #340 the first instruction must not wait for the first collect. Measured on the live domain: thirty seconds into a new
   player's session, after a real drag, the walk card had retired and NOTHING had taken its place - no chip, no pill, no daily
   line, no city goal - until the player happened to walk into a gem. On a phone the pill is hidden by CSS (#187) and the chip
   is the instruction, but the chip was gated on the first collect (#302), so the world went wordless exactly when the player
   started moving. Both real players moved at 7-9 s and one of them then took three minutes to reach a stamp: that silence is
   where the three minutes went. The gate is now the first MOVE: one instruction on screen at all times, and its target is
   whatever the mission step is (the spire at spawn, the nearest gem once the stamp is done). */
function firstCollected() { return (state._collected || 0) >= 1 || !!state._mvSeen; }
/* #349 the spires this player has already stamped, seeded into the session passport from the login payload. Without it a returning
   player's mission asked them to walk to a spire they stamped yesterday, which pays nothing (#380): measured on the live domain, a
   second session resumed with the chip reading "Stamp · X Layer Spire · 9 m" for a city already in the stamps table. Never
   overwrites a city the session already has, and a payload without the list leaves the mission exactly as it was. */
function seedPassport(p) { try { if (p && Array.isArray(p.stamped)) { state._passport = state._passport || {}; for (const c of p.stamped) if (c && !state._passport[c]) state._passport[c] = 1; } } catch (e) { /* the mission still works without it */ } }
/* #298 first-touch times, measured on the client and sent as numbers: the server stores them once per session and never
   overwrites, so the funnel can say how long each step took, not only whether it happened. Milliseconds from the
   session start, which is the join. */
function touch(key) {
  /* #1563 THE STEP RIDES WITH THE MARK. The funnel knew when the first move, collect, stamp and playable frame happened, and not
     what the pill was telling the player at that moment - the surface that owns the first minutes. One line here, in the function
     that already writes the mark, so the two cannot describe different moments. `missionStep()` is the pill's own answer, and null
     means the pill had handed the screen to the daily goals. */
  try { logSessionGoal('step_' + String(key).replace(/^_/, ''), missionStep() || 'none'); } catch (e) { /* a measurement never breaks the mark */ }
  /* #310 the clock is the tap and only the tap. There is no fallback: a load that reached play without a tap (a future deep
     link, an auto-resume) records nothing rather than quietly measuring from play start and looking normal in the data. */
  /* #485 one ruler for every duration the funnel stores. These were wall-clock deltas (Date.now() minus Date.now()), which
     move if the device clock is adjusted or resynced, while the load sample and the tap mark are on the performance
     timeline (performance.now(), ev.timeStamp) and do not. A device clock jump could therefore make a duration negative or
     long, and nothing in the row said which ruler a number came from. Both ends are the monotonic clock now, so every
     stored duration in the funnel is on the same one and a jump cannot move any of them. */
  if (state._sessionT0 == null) return null;
  if (state[key] == null) state[key] = performance.now() - state._sessionT0;
  return state[key];
}
function firstTouches() {
  if (state._sessionT0 == null) return null;
  const out = {}, got = state._firstGot || (state._firstGot = {});
  /* #313 each key goes once the server says it has it. Before this the ping carried up to three no-op writes per player,
     per ping, for the life of the page. */
  if (state._firstMoveMs != null && !got.firstMoveMs) out.firstMoveMs = state._firstMoveMs;
  if (state._firstCollectMs != null && !got.firstCollectMs) out.firstCollectMs = state._firstCollectMs;
  if (state._firstStampMs != null && !got.firstStampMs) out.firstStampMs = state._firstStampMs;
  /* #385 the wait that answers the funnel's question: from the tap to the first frame the player can move. It is not a
     load time - on a cold arrival the world was already loading behind the card - so it is named for what it times. */
  if (state._firstPlayMs != null && !got.firstPlayMs) out.firstPlayMs = state._firstPlayMs;
  /* #371 the city-load sample goes once, on the next ping, and never in front of anything the player can feel */
  /* #1424zb the card's own cost goes on its own, not inside the load sample: on a cold arrival that sample is built at the first
     reveal, which happens before Play is tapped, so a value riding it would be null for the very session it is meant to describe. */
  if (typeof state._cardTapMs === 'number' && !got.cardTap) out.cardTapMs = state._cardTapMs;
  /* #1462ae a sample with no usable source is not sent: the server answers 'rejected', the client treats that as handled, and the
     session is then permanently without a load sample while both sides believe it was dealt with. */
  if (state._loadSample && !got.load && state._loadSampleUsable !== false) out.load = state._loadSample;
  return Object.keys(out).length ? out : null;
}
/* #296 the safety net: one plain instruction for a player who has walked for 30 s and picked nothing up. */
function showGemNudge() {
  const el = moveHintEl(); if (!el) return;
  const b = el.querySelector('b'); if (b) b.textContent = 'Walk into the gem.';
  el.dataset.nudge = '1'; el.hidden = false;
  setTimeout(() => { if (el.dataset.nudge === '1') { el.dataset.nudge = ''; el.hidden = true; } }, 7000);
}
/* #512 the clock has one starter. #511 armed _fgT0 on the movement edge, and the arm worked - measured live, the timestamp
   was set on the edge and climbed for nineteen seconds - but nothing consumed it: the only code that created the 1 s interval
   lived inside syncFirstGoal, and the two things that re-enter that function are the distance-change call site (dead once the
   rounded metre stops moving) and a 700 ms repaint gated on the pill being visible, and the pill is hidden at spawn in the hub.
   So the armed clock sat there with no reader. The interval is created here, once, and both the edge and syncFirstGoal call it,
   because a second copy of this setInterval is how the next one of these gets missed. */
function _fgTickStart() {
  try {
    if (state._fgTick) return;
    state._fgTick = setInterval(() => { try { syncFirstGoal(); } catch (e) {} }, 1000);
  } catch (e) {}
}
/* #1690 THE MISSION LINE: ONE SENTENCE, TOP OF THE HUD, VISIBLE WHILE MOVING.
   The walk card is gated on touch and the first movement hides it, so a player who moves immediately - which is most of them -
   has never been told what the game is for. The objective pill that would have said it is off by default because Glaqz asked
   for it to be (#1465). What he asked for instead, on 9 Dec: "hide most on-screen text, no small floating text - make it like
   mission, one line at the top". So this is one plain line, not a card: no background, no arrow, no dismissal, no setting, and
   it is not gated on touch, because a stranger on a laptop is as lost as a stranger on a phone.
   The words are the mission's own step, not a second description of it: the same missionStep() the pill and the cards read, so
   the line cannot drift from what the game actually wants. One job per step, and nothing at all when the step is done. */
function missionLineText(step, city, landmark) {
  if (step === 'stamp') {
    if (city === 'elysiumhub') return 'Stamp the spire';
    return landmark ? 'Stamp ' + landmark : 'Stamp the landmark';
  }
  if (step === 'collect') return 'Collect what is nearby';
  return '';
}
function syncMissionLine() {
  try {
    const el = $('mission-line'); if (!el) return;
    if (state.stage !== 'play' || state.transit || state.panel !== 'none') { el.hidden = true; return; }
    if (state._nextThingUp) { el.hidden = true; return; } /* #1462 one line at a time: a card that is up owns the screen */
    const step = missionStep();
    const text = missionLineText(step, state.city, landmarkPlaceName(LANDMARK_NAMES[state.city] || ''));
    if (!text) { el.hidden = true; el.textContent = ''; return; }
    if (el.textContent !== text) el.textContent = text;
    el.hidden = false;
  } catch (e) { /* a line of text is never worth breaking a frame */ }
}
function syncFirstGoal(dist) {
  const el = $('first-goal'); if (!el) return;
  /* #1465 GLAQZ, 8:30am 28 Dec: "Remove the arrow mark shit visit another city etc all shit make it like a setting turn off
     default shit". The pill that floats over the world - "Visit another city ›", and the mission steps it carries - is off by
     default and lives in Settings. His standing taste is one line and no pop-up text over the world; this was the one overlay
     that appeared unbidden and could not be turned off. Nothing is removed: the mission still runs, the map and the travel panel
     still work, the pill still appears for anyone who switches it on. */
  /* #1568 AND IT CARRIES NO TEXT WHILE IT IS OFF. The pill is off by default (#1465, his instruction), and this return used to
     leave whatever sentence it last held in the DOM - measured on the harness: "Stamp the spire" sitting in a hidden element long
     after the player had stamped. Nothing shows it today, so this is not a bug a player meets; it is a stale string that the next
     path to show the pill would show. Clearing it costs one assignment. */
  if (prefGet('goalpill', 'off') !== 'on') { if (!el.hidden) el.hidden = true; if (el.textContent) el.textContent = ''; return; }
  /* #378 the second nudge: a player who has not moved for 25 s gets the pill's count turned into a direction. 25 s is chosen
     against the two beats already on screen - the walk card changes its line at 8 s (#366) - so the hint gets ~17 s alone
     before the instruction escalates, and both fit inside the 45 s hunt handover. Movement clears it on the next pass. */
  { const now = Date.now(), px = player ? player.x : 0, pz = player ? player.z : 0;
    if (state._nudgeX == null || Math.hypot(px - state._nudgeX, pz - state._nudgeZ) > 0.35) { state._nudgeX = px; state._nudgeZ = pz; state._lastMoveAt = now; }
    state._stuck = (now - (state._lastMoveAt || now)) > 25000; }
  /* #304 the flag means "this player had already stamped a landmark before this session". It is initialised HERE, above the
     nudge that reads it: the early returns below (the collect step, the trail step, a label-only city) used to skip the
     init, so a returning player whose current step was collect walked in with _fgStamp still null, the fallback read that
     as "never stamped", and the beginner line fired at a player who had stamped days ago. */
  if (state._fgStamp == null) { try { state._fgStamp = (Number(state._stampsEver) || 0) >= 1; } catch { state._fgStamp = false; } }
  /* #1462m THE CARD OWNS THE INSTRUCTION, BUT NOT THE CLOCKS. This return used to sit at the top of the function, above the movement
     stamp and the stamp flag, so while a card was up _lastMoveAt stopped advancing and the idle clock (#1462j) that reads it was
     frozen by the very card it had just shown. It sits below both now: the card hides the pill, and nothing else stops. */
  if (state._nextThingUp) { el.hidden = true; return; }
  /* #296 the fallback fires once: 30 s since the player's FIRST STEP, nothing collected, nothing stamped yet. #313 the clock
     starts at that step, not at play start: it was armed on the first pass of this function, which runs the moment the world
     loads, so a player who read the walk card for ten seconds and then walked was already ten seconds in. It is not 30 s of
     walking - a player who takes one step and stands still still gets the card, which is the point of a fallback for
     someone stuck. */
  { if (state._moved && state._fgT0 == null) state._fgT0 = Date.now();
    /* #313 the fallback can only ever fire once, and only for a new player who has collected nothing. When it is dead the
       1 s clock has nothing left to watch, so it stops instead of running for the life of the page. */
    const fallbackDead = !!state._gemNudge || !!state._fgStamp || (state._collected || 0) >= 1;
    if (fallbackDead) { if (state._fgTick) { clearInterval(state._fgTick); state._fgTick = 0; } }
    /* #296 the fallback needs its own clock: syncFirstGoal otherwise runs on distance changes and during the traveler
       mission only, so a player walking with nothing collected could reach the mark without a single pass. */
    else if (state._fgT0 != null) _fgTickStart();
    /* #316 the card only speaks when the player can actually walk: not in a vehicle, not in the air, not sitting, not
       swimming, and not behind a panel, a card that owns the screen, or the journey overlay (#journey is inset:0 at z-60
       for 6-12 s during a trip and only toggles its own hidden attribute, so the card underneath still computes as visible). Telling a pilot to drag to walk is the same defect
       as an instruction that is clipped - it is on screen and it is not true. */
    const canSpeak = () => { try { const b = document.body;
      return state.panel === 'none' && !state.journey && !b.classList.contains('lk-card-up') && !b.classList.contains('lk-riding') &&
             !b.classList.contains('lk-flying') && !b.classList.contains('lk-sitting') && !b.classList.contains('lk-swimming'); }
      catch { return false; } };
    /* #508 the fallback fired at 30 s after the first step, and 30 s is past the point where the players we have a sample
       of are still deciding: Dinkan moved at 7.0 s and had a gem at 27.9 s, Explorer8092 moved at 8.9 s and collected at
       9.0 s, jabbar moved at 1.2 s and collected at 11.3 s. A nudge at 30 s reaches a player who is either already
       collecting or already gone. At 15 s it reaches one who has started walking and has not yet found anything, which is
       the only moment this line has to offer. It is 15 s of WALKING, not 15 s from spawn: the clock is armed by the first
       step (#313), and it cannot fire while the walk card is still up, because the card retires on that same step. */
    if (!fallbackDead && state._fgT0 != null) {
    }
    if (!fallbackDead && state._fgT0 != null && state.stage === 'play' && !state.transit && canSpeak() && (Date.now() - state._fgT0) > 15000) {
      try { showGemNudge(); } catch (e) {}
      /* #307 review: the fallback was spent the moment it was decided, even when the CSS had the card hidden, so a player
         who was in a menu at the 30 s mark lost the only text they were going to get. It is spent only once it is actually
         on screen; otherwise the clock keeps running and it fires the next time the player can see it. */
      let onScreen = false;
      try { const el2 = moveHintEl(); const cs = el2 && getComputedStyle(el2); onScreen = !!(el2 && !el2.hidden && cs && cs.visibility !== 'hidden' && cs.display !== 'none'); } catch {}
      if (onScreen) { state._gemNudge = true; if (state._fgTick) { clearInterval(state._fgTick); state._fgTick = 0; } /* it fired and was read; it never fires twice */ }
    } }
  if (el.dataset.stamp === '1') el.dataset.stamp = ''; /* #359 the chevron rule is per state, so clear it on every pass */
  if (el.dataset.trail === '1') el.dataset.trail = ''; /* #441 the trail pill may use the wider line; every other state goes back to the normal width */
  /* #1421 the greeting comes before the stand-down rules, not after them. It sat below the collect and transit returns, so
     on a returning session - whose mission step is usually collect - the function returned before reaching it and the one
     line written for a second session could not appear. The fact decides, not the surface: a returning player is owed the
     greeting whether or not the pill would otherwise stand down. It is an acknowledgement, not an instruction, so it does
     not compete with the daily line's collect step; it says its sentence once and retires (#217, #1361). */
  { const wb = fgWelcome(); if (wb) {
      logSessionGoal('greeted', null); /* #1433 the greeting drew: the event, not the mechanism */
      const wl = $('first-goal-label'), wn = $('first-goal-count');
      if (wl && wl.textContent !== wb.label) wl.textContent = wb.label;
      if (wn && wn.textContent !== wb.count) wn.textContent = wb.count;
      if (el.dataset.welcome !== '1') { el.dataset.welcome = '1'; el.dataset.next = ''; el.setAttribute('aria-label', wb.label + ' ' + wb.count + '. Opens daily goals.'); }
      el.classList.remove('is-done'); el.classList.add('is-live');
      if (el.hidden) el.hidden = false;
      return;
  } }
  /* #337 while the mission is on its collect step the daily line carries it, count and all, so the pill stands down:
     two instructions were back on screen the moment the traveler was found, the pill saying "visit another city"
     while the line said "collect 5 items". One at a time, as queued. */
  if (missionStep() === 'collect') { el.hidden = true; return; }
  if (state.stage !== 'play' || state.transit) { el.hidden = true; return; }
  if (state.city !== 'elysiumhub' && !LANDMARK_NAMES[state.city]) { el.hidden = true; return; } /* #184 label-only districts have no stamp to chase: never show a stale 'Stamp the ...' goal there */
  if (missionStep() === 'trail' && state._trailLine) {
    const L = state._trailLine, lab = $('first-goal-label'), num = $('first-goal-count');
    const nm = (CITY_DEFS[L.next] || {}).name || L.next;
    /* the pill's count slot carries the actionable half - where the walk goes next - because that is the one thing a player
       can act on; the count belongs in the label, where the pill already names its subject. */
    const n = L.name + ' ' + L.count + ' of ' + L.stops;
    if (lab && lab.textContent !== n) lab.textContent = n;
    const nextTxt = 'next ' + nm;
    if (num && num.textContent !== nextTxt) num.textContent = nextTxt;
    el.dataset.here = ''; el.dataset.next = ''; el.dataset.trav = ''; el.dataset.welcome = ''; el.dataset.stamp = '';
    el.dataset.trail = '1'; el.dataset.trailNext = L.next || ''; /* #554 the pill names a place, so it can open the panel on it */
    el.classList.remove('is-done'); el.classList.add('is-live');
    const al = L.name + ', ' + n + '. Next stop: ' + nm + '.';
    if (el.getAttribute('aria-label') !== al) el.setAttribute('aria-label', al);
    if (el.hidden) el.hidden = false;
    return;
  }
  /* #304 the phone stand-down sits HERE, below the nudge block and below the flag init: at the top of the function it
     returned before the 30-second gem nudge could ever arm, which killed the only text fallback a phone player had. */
  /* #307 the stand-down is keyed on the instruction this pill is carrying, not on whether the player has ever stamped: with
     lifetime stamps the pill came back after the first stamp, and on a phone two CSS rules then cancelled the pill AND the
     chip's text at once, so a returning player had no instruction at all. When the current step is "stamp this landmark",
     the phone chip carries it and the pill stands down. */
  { const phoneNow = window.matchMedia('(max-width: 520px)').matches;
    const stampInstruction = missionStep() === 'stamp' && !(state._passport && state._passport[state.city]);
    if (phoneNow && stampInstruction) { if (!el.hidden) el.hidden = true; return; } }
  /* #359 arriving in a city whose landmark is not stamped yet: the queue's next step speaks at once. #214 retires "Visit another city" after the player travels, but a retired instruction is not an empty screen - the stamp is a different instruction and it is standing right there. The chip stands down on its own because the pill now carries the same distance, and the chevron hides because the landmark is in view. */
  if (state._fgNext && missionStep() === 'stamp') {
    /* #296 two states, not three: before the first collect the screen carries the walk hint alone, and after it the
       pill only speaks once the spire is actually in frame. Returning players (already stamped) keep the old rule. */
    if (!state._fgStamp && (state._collected || 0) < 1) { if (!el.hidden) el.hidden = true; return; } /* #302 incident 1: the gate hid the whole instruction, so a player who collected a gem away from the spire was left with an empty screen. The instruction stands from the first collect; only its distance waits for the spire to be in view. */
    const lab = $('first-goal-label'), num = $('first-goal-count');
    const label = state.city === 'elysiumhub' ? 'Stamp the spire' : 'Stamp the landmark';
    const d = player ? landmarkMetres(player.x, player.z) : null;
    const ds = (d == null || !landmarkOnScreen()) ? '' : (state._stuck ? d + ' m that way' : d + ' m'); /* #378, #302 the number only when the spire is in frame */
    if (lab && lab.textContent !== label) lab.textContent = label;
    if (num && num.textContent !== ds) num.textContent = ds;
    el.dataset.here = state._stuck ? '1' : '';
    el.dataset.next = ''; el.dataset.trav = ''; el.dataset.welcome = ''; el.dataset.stamp = '1';
    el.classList.remove('is-done'); el.classList.add('is-live');
    const al = label + (ds ? ' ' + ds : '') + '. Walk up to the landmark to stamp it.';
    if (el.getAttribute('aria-label') !== al) el.setAttribute('aria-label', al);
    if (el.hidden) el.hidden = false;
    return;
  }
  if (el.dataset.welcome === '1') { el.dataset.welcome = ''; if (!el.hidden) el.hidden = true; return; } /* #217 all five done: the line retires */ /* #1362 the session mark is written where the day closes, not here */
  /* #214 after the first stamp the same pill points at the next real step, and retires when the player actually arrives somewhere new */
  if (state._fgNext == null) state._fgNext = prefGet('fgoal', '0') === '1';
  /* #251 second mission: find the little traveler already hiding beside the spire. In this city, finishable in under a minute, no new system. */
  if (state._trav && missionStep() === 'traveler') { /* #357 follow the same queue the marker follows: this branch used to test only "first mission done" and the traveler, never the passport, so arriving in a new city put "Find the little traveler" on the pill while missionStep() and the beam were still on the stamp, and the stamp never got its own pill in any city after the first */
    const lab = $('first-goal-label'), num = $('first-goal-count');
    const d = player ? Math.max(0, Math.round(Math.hypot(player.x - state._trav.x, player.z - state._trav.z))) : null;
    const ds = d == null ? '' : d + ' m';
    /* #252 the find stays a find (2.5 m, no permanent pointer), but a player who has not spotted them gets one short direction after 20 s: which side of the spire they are on. */
    /* #254 the pill only re-renders when the landmark distance changes, so the traveler distance froze while the player walked toward them. Keep it live while the mission is up. */
    if (!_travTick) _travTick = setInterval(() => { try { syncFirstGoal(); } catch (e) {} }, 500);
    if (!_travHelpT0) {
      _travHelpT0 = Date.now();
      /* #252b the pill only re-renders when the landmark distance changes, so a player standing still (exactly who this is for) would never see the direction. Wake it once at 20 s. */
      if (!_travHelpTimer) _travHelpTimer = setTimeout(() => { _travHelpTimer = 0; try { syncFirstGoal(); } catch (e) {} }, 20400);
    }
    const help = Date.now() - _travHelpT0 > 20000;
    const sameSide = player ? (player.x * state._trav.x + (player.z + 26) * (state._trav.z + 26)) > 0 : true;
    const label = 'Find the little traveler'; /* #325 one phrase per objective */
    if (lab && lab.textContent !== label) lab.textContent = label;
    /* #371 the 20-second hint was only ever in the aria-label, so a sighted player standing still got nothing at 20 s.
       Now the count slot says which side of the spire they are on - two words in a place the player already reads. */
    const hint = help ? (sameSide ? 'your side' : 'far side') : (state._stuck ? ds.replace(/ m$/, ' m that way') : ds); /* #378 the 20 s hint wins over the nudge: one direction at a time */
    if (!help) el.dataset.here = state._stuck ? '1' : '';
    if (num && num.textContent !== hint) num.textContent = hint;
    if (el.dataset.trav !== '1') { el.dataset.trav = '1'; el.dataset.next = ''; }
    { const al = 'Find the little traveler. They are hiding close to the spire.' + (help ? (sameSide ? ' They are on your side of the spire.' : ' They are on the far side of the spire.') : ''); if (el.getAttribute('aria-label') !== al) el.setAttribute('aria-label', al); }
    el.classList.remove('is-done'); el.classList.add('is-live');
    if (el.hidden) el.hidden = false;
    return;
  }
  if (el.dataset.here === '1') el.dataset.here = '';
  if (el.dataset.trav === '1') { el.dataset.trav = ''; if (el.dataset.next === '1') el.dataset.next = ''; _travHelpT0 = 0; if (_travHelpTimer) { clearTimeout(_travHelpTimer); _travHelpTimer = 0; } if (_travTick) { clearInterval(_travTick); _travTick = 0; } }
  /* #573 the first-session offer was the only case that ever named another city. A returning player who has stamped here and
     finished the local steps got a hidden pill and an empty corner: the answer to "is there anywhere else" was only in the
     menu, which is where a session goes to die. The offer now also stands when there is nothing local left to do. */
  /* #575 missionStep() is also null while the player does not exist yet, during a city load and during a crossing, so the
     condition has to say "in play and not travelling" rather than trusting the pill to be hidden for other reasons. */
  const nowhereLocal = (state.stage === 'play' && !state.transit && missionStep() == null && !!state._fgStamp);
  if ((state._fgNext && fgNextActive()) || nowhereLocal) {
    const lab = $('first-goal-label'), num = $('first-goal-count');
    if (lab && lab.textContent !== 'Visit another city') lab.textContent = 'Visit another city';
    if (num && num.textContent !== '') num.textContent = '';
    if (el.dataset.next !== '1') { el.dataset.next = '1'; el.setAttribute('aria-label', 'Visit another city. Opens the world map.'); }
    el.classList.remove('is-done'); el.classList.add('is-live');
    if (el.hidden) el.hidden = false;
    return;
  }
  if (el.dataset.next === '1') { if (!el.hidden) el.hidden = true; return; } /* #214 the next step is done: the pill has said everything it needs to, so it stays gone */
  if (state._fgStamp && !el.classList.contains('is-live')) { el.hidden = true; return; }
  if (prefGet('fgoal', '0') === '1' && !el.classList.contains('is-live')) { el.hidden = true; return; } /* #209 first session only: once the goal is stamped the pill has done its job for good, not just for today */
  /* #296 two states, not three: this is the branch a brand-new player sees, so it waits for the first collect and for
     the spire to be in frame. Nothing collected and nothing stamped means the walk hint has the screen to itself. */
  if (!state._fgStamp && (state._collected || 0) < 1) { if (!el.hidden) el.hidden = true; return; } /* #302 incident 1 */
  if (dist == null && player) dist = landmarkMetres(player.x, player.z);
  const label = state.city === 'elysiumhub' ? 'Stamp the spire' : 'Stamp the landmark';
  /* #378 the first-session pill carries the same nudge: this is the branch a brand-new player actually sees, because the
     stamp branch above only runs once the first mission is done. */
  const count = state._fgStamp ? 'Done' : ((dist == null || !landmarkOnScreen()) ? '' : (state._stuck ? dist + ' m that way' : dist + ' m')); /* #302 the distance waits for the spire; the instruction never does */
  el.dataset.here = state._stuck ? '1' : '';
  const lab = $('first-goal-label'), num = $('first-goal-count');
  if (lab && lab.textContent !== label) lab.textContent = label;
  if (num && num.textContent !== count) num.textContent = count;
  el.hidden = false;
  el.classList.add('is-live');
  el.classList.toggle('is-done', !!state._fgStamp);
  if (state._fgStamp && !el._bye) el._bye = setTimeout(() => { el.hidden = true; state._fgNext = true; syncFirstGoal(); }, 8000); /* outlasts the arrival card so Done is still there when it fades */
}
/* #256 the HUD always carries one unfinished daily goal, and it moves on the moment that goal completes. */
/* #581 the count without the direction is the bug, not the count. Measured on a fresh player at 393x873: from 37 s to the
   end of a six-minute session the only thing on screen was "Collect X Layer shard 2/5", while the player walked 85 m in a
   straight line to the map edge and the points froze. The mission pill retires after the first session (#209) and this line
   takes over, so a returning player got less direction than a first-timer. The nearest live item's distance goes in the
   count slot, from the same pickups array the world beam and the collect chip read, so the two cannot disagree. */
function nearestPickupPoint() {
  if (!player) return null;
  let best = null, bd = Infinity;
  for (const q of pickups) { if (!q.alive) continue; const d = Math.hypot(q.x - player.x, q.z - player.z); if (d < bd) { bd = d; best = q; } }
  return best ? { x: best.x, z: best.z, d: bd } : null;
}
function collectCountText(have, need) {
  let cs = have + '/' + need;
  const n = nearestPickupPoint();
  if (n) { const d = Math.round(n.d); if (d > 1) cs += ' · ' + d + ' m'; }
  return cs;
}
/* #1321 the share line gets the slot for six seconds, once per city per session, in the one lull where it is true and
   nothing else is asking: the player has stamped this city and the traveler step has been given up (missionStep() null).
   It was measured on the live build that the invite had never rendered at all - in that state the daily line is up, and
   the `.lk-chip` rule that stands the chip's text down whenever #daily-line is not [hidden] does it from CSS, while syncDailyLine always carries one
   unfinished goal (#256). So the line was written and never seen. This is the smallest thing that gives it the slot:
   one flag syncDailyLine reads, no second element, no scheduler, no toast. The daily line is only stood down while the
   slot is live and it recomputes its own goal afterwards, so nothing in it is reset. */
const SHARE_SLOT_MS = 6000, SHARE_PASS_MS = 3000; /* #1323 the pass interval syncDailyLine runs on */
const SHARE_SLOT_UNTIL_MS = SHARE_SLOT_MS - SHARE_PASS_MS / 2; /* #1323 4500, not 7500: the window closes on a PASS, so the
   deadline has to sit between the pass that should draw and the pass that should close. At 7500 the passes at 0, 3000 and 6000
   all drew and the daily line only came back at 9000 - nine seconds hidden, not six. At 4500 the passes at 0 and 3000 draw and
   the one at 6000 closes it, which is six seconds on the cadence, five on a throttled five-second one, never nine. */
function shareSeen(city) {
  /* #1323 the memory list is not a cache of the pref, it is the fallback: prefSet swallows a failed write (Safari private mode,
     a full quota, storage disabled), and a stored flag that fails open hides the daily line almost continuously and leaves the
     share line owning the slot for good. The session still remembers even when the store does not. */
  if (state._shareSeenMem && state._shareSeenMem.indexOf(city) >= 0) return true;
  try { const l = JSON.parse(prefGet('shareSeen', '[]')); return Array.isArray(l) && l.indexOf(city) >= 0; } catch (e) { return false; }
}
function markShareSeen(city) {
  if (!state._shareSeenMem) state._shareSeenMem = [];
  if (state._shareSeenMem.indexOf(city) < 0) state._shareSeenMem.push(city);
  try { const l = JSON.parse(prefGet('shareSeen', '[]')); const a = Array.isArray(l) ? l : []; if (a.indexOf(city) < 0) { a.push(city); prefSet('shareSeen', JSON.stringify(a.slice(-60))); } } catch (e) {}
}
/* #1322 the refusal list is closed against the ELEMENT, not against the cases we happened to find: the last entry asks
   whether #landmark-hint-text is actually holding the share line, so any other writer of that chip - the discovery hint,
   the hints line, the plain line, a writer added next month - refuses by construction. The goal pill is named because it
   stands the chip down from CSS (the `.lk-chip` rule that hides it while #daily-line is not [hidden]) without touching its text, so the element check cannot see it. */
function shareRefusals() {
  const fg = $('first-goal'), t = $('landmark-hint-text'), mh = moveHintEl();
  return [
    ['mission step', () => !!missionStep()],
    ['panel', () => !!(state.panel && state.panel !== 'none')],
    ['walk hint', () => !!(mh && !mh.hidden)],
    ['card', () => document.body.classList.contains('lk-card-up')],
    ['goal pill', () => !!(fg && !fg.hidden)],
    ['another writer', () => !(t && /Share this card\s*$/.test((t.textContent || '').trim()))],
  ];
}
function shareSlotLive(now) {
  try { if (now === undefined) now = Date.now(); /* #1323 not `now ||`: a simulated clock that starts at 0 is silently replaced by the real one */
    return !!(state._shareSlot && state._shareSlot.city === state.city && now < state._shareSlot.until); }
  catch (e) { return false; }
}
function armShareSlot(now) {
  if (now === undefined) now = Date.now();
  try {
    if (!state._passport || !state._passport[state.city]) return false; /* stamped in this city: the state the line is about */
    if (state._remember) return false;                       /* the return line still owns the slot */
    if (shareSeen(state.city)) return false;                 /* #1322 once per city, period: stored, not per page load */
    if (state._shareSlot && state._shareSlot.city === state.city && now < state._shareSlot.until) return false;
    for (const [, refuses] of shareRefusals()) { if (refuses()) return false; }
    state._shareSlot = { city: state.city, until: now + SHARE_SLOT_UNTIL_MS, rendered: false };
    return true;
  } catch (e) { return false; }
}
/* #1524 THE SET IS THE SERVER'S, AND NOTHING HERE SUBTRACTS A GOAL IT COUNTS. #1324 stopped offering "Say hello in chat" when
   the player was alone and #1426 stopped offering the stamp in the two label-only districts, so the client's set was smaller than
   the set `goalRows()` counts on the server (#1521) - and the all-done check and goalsLeft() both read the client's set. A solo
   player who finished the four they were shown was told "All of today's goals done. See you tomorrow." while the server still had
   the day open, so the streak was never kept and the panel disagreed with the rows it was drawn from. The panel has drawn the
   server's five rows since #1522; the set behind it now agrees with them.
   A goal is not hidden because company is missing. The chat line a solo player sends is stored and the next player reads it, which
   is what the server counts, so the row is true; what the panel says instead of hiding it is one sentence, from goalAloneNote().
   The stamp half goes the same way: the server accepts a stamp in any city the player is standing in, so the goal is reachable in
   a label-only district - it was the client's guidance that was missing, not the goal. */
function goalOffered() { return true; }
/* #1530 A DATE ON ONE LINE, IN WORDS. The panel printed the server's `2026-12-30` raw, and at phone width it broke after the second
   hyphen - "2026-12-" on one line, "30" on the next - which reads as a typo rather than a date. A day label is a thing a player
   parses, so it is written the way a player parses it, and the month name has no hyphen in it to break at. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function dayLabel(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || ''));
  return m && MONTHS[Number(m[2]) - 1] ? Number(m[3]) + ' ' + MONTHS[Number(m[2]) - 1] + ' ' + m[1] : String(d || '');
}
/* #1524 what the panel says instead of hiding the social row: the truth about the city, once, on the line under the rows. */
function goalAloneNote() {
  try { return (state._online || 1) >= 2 ? '' : ' Nobody else is in this city right now; a chat you send is still kept for the next player.'; }
  catch (e) { return ''; }
}
/* #1338 the property #1324 was half of: the goals a player can see, the goals they can complete, and the goals the day
   counts are one set, and it is computed here and nowhere else. The offer filter alone left goalsLeft() and the all-done
   check counting all five, so a solo player who finished the four they were offered never got the day to close, and a
   returning solo player read "1 daily goal left" for a goal that was never in the slot. bumpGoal also refuses to advance a
   goal that is not offered, so typing in chat cannot finish a goal the player was never given. */
function goalsOffered() { return GOALS.filter(goalOffered); }
function syncDailyLine() {
  /* #1566 SOMEONE STAMPED THIS PLACE. A visitor who arrives from a share card lands in the city the card was stamped in, facing
     the landmark - and until now nothing said why they were there. This is the game's own mission line, not a toast: one
     sentence, the existing slot, the existing type, gone after twelve seconds and then the mission takes the line back.
     NO NAME, on purpose: the card is shareable and the person who stamped it does not know who is arriving, so the line says
     "someone" and the only fact it carries is how long ago. A card with no stamp time (an old link) draws nothing rather than
     guessing. */
  if (state._cardLine == null) {
    try { state._cardLine = Number(sessionStorage.getItem('vagro_cardstamp') || 0) || 0; sessionStorage.removeItem('vagro_cardstamp'); } catch (e) { state._cardLine = 0; }
  }
  /* #1566 AND IT KEEPS THE SLOT WHILE IT IS UP. This function runs every 3 s and the mission branch below hides the line for
     every step that is not collect, so without this the sentence appeared and vanished inside one tick - measured on the stub
     rig: the text was set, the element was display:none, and the box was 0x0 eight seconds after the load. */
  if (state._cardLineShown) return;
  if (state._cardLine > 0) {
    const el0 = $('daily-line');
    const mins = Math.max(0, Math.round((Date.now() / 1000 - state._cardLine) / 60));
    const ago = mins < 1 ? 'just now' : mins < 60 ? mins + ' min ago' : mins < 1440 ? Math.round(mins / 60) + ' h ago' : Math.round(mins / 1440) + ' days ago';
    if (el0) {
      const lab = $('daily-label'), cnt = $('daily-count');
      if (lab) lab.textContent = 'Someone stamped this place';
      if (cnt) cnt.textContent = ago;
      el0.hidden = false;
    }
    state._cardLineShown = true;
    setTimeout(() => { state._cardLine = 0; state._cardLineShown = false; try { syncDailyLine(); } catch (e) {} }, 12000);
    return;
  }
  const el = $('daily-line'); if (!el) return;
  if (state.stage !== 'play' || state.transit) { el.hidden = true; return; }
  /* #1322 arm FIRST and draw in the same pass. The old order checked the live slot before arming, so the arming pass drew
     the daily line and only the next pass showed the chip: the window was one pass interval, about three seconds, and it
     closed on the pass that landed exactly on the deadline. The shot is spent when it renders, not when it arms, so a
     backgrounded tab or a slow frame gives the slot back instead of burning the city's one chance. */
  armShareSlot();
  if (shareSlotLive()) {
    if (!state._shareSlot.rendered) { state._shareSlot.rendered = true; markShareSeen(state.city); }
    el.hidden = true; return;
  }
  if (state._shareSlot && !state._shareSlot.rendered) state._shareSlot = null; /* a window that never drew is given back */
  /* #299 while the return line is up it owns this slot; opening a panel ends it, and it never comes back in this session */
  if (state._remember && state.panel && state.panel !== 'none') state._remember = null; /* #300 a panel ends it */
  /* #321 the return line is about the spire the player just stamped, not about the city they arrive in next. A player who
     travels inside the line's twelve seconds used to land with BOTH the pill (stand-down) and the chip (!_remember) hidden
     until it expired - up to about fifteen seconds with no instruction in a city they had never seen. Travelling ends it. */
  if (state._remember && state._remember.city && state._remember.city !== state.city) state._remember = null;
  if (state._remember && state._remember.shownAt && (Date.now() - state._remember.shownAt) > 12000) state._remember = null; /* #300 the twelve seconds run from when the line is actually on screen, not from the stamp: the arrival card covers this slot for the first seconds, and a clock started at the stamp had already run out before the card retired */
  /* #329 the return line is a sentence about the spire behind the player; the collect step is the gem in front of them. While the
     collect step has a live target this slot belongs to the direction, so the return line waits - and it can wait without losing
     its twelve seconds, because shownAt only starts once the line is actually on screen. Same rule as the chip and the daily line:
     one slot, one instruction, and the step with a target wins it. */
  const collectHasTarget = () => { try { return missionStep() === 'collect' && !!missionTarget(); } catch (e) { return false; } };
  /* #333 the wait above is capped. missionTarget() returns the nearest alive pickup whenever one exists, so in any city with a
     pickup alive the collect step has a target for as long as the player keeps one on the map: the line never got the slot,
     shownAt never started, the twelve seconds never ran and _remember stayed set - which also keeps the chip's stamped branch
     hidden. The return line is about what just happened, not a step in the mission, so after ten seconds of waiting it takes the
     slot, target or no target, and the collect line resumes when the line expires. */
  if (state._remember) {
    if (collectHasTarget()) { if (!state._remember.heldAt) state._remember.heldAt = Date.now(); } else state._remember.heldAt = 0;
  }
  const heldTooLong = !!(state._remember && state._remember.heldAt && (Date.now() - state._remember.heldAt) > 10000);
  if (state._remember && (!collectHasTarget() || heldTooLong)) { const rl = $('daily-label'), rc = $('daily-count'), t = rememberLine(state._streakN);
    if (rl && rl.textContent !== t) rl.textContent = t;
    /* #1424zh the count slot carries the mission while the return line holds the label. The return line is a sentence about the
       past and it owns this slot for up to 10 s of waiting plus its 12 s, and the slot used to go blank for that whole stretch -
       the one part of a first session with no instruction at all. The label says who was here; the count says where to walk. */
    let dir = '';
    try {
      if (missionStep() === 'collect') {
        const cg = GOALS.find(g => g[0] === 'collect');
        dir = collectCountText(goalStateFast().n.collect || 0, cg ? cg[2] : 5);
      }
    } catch (e) { dir = ''; }
    if (rc && rc.textContent !== dir) rc.textContent = dir;
    el.hidden = false;
    /* #336 the twelve seconds start when the line first CLAIMS the slot, not when it first happens to be laid out. While the goal
       pill has something to say, CSS #356 hides this line, so a clock keyed on a visible frame never started: _remember never
       expired, the return line never returned to the collect step, and the chip's stamped branch stayed hidden for as long as the
       pill was up. Measured on the live domain: 60 s after the traveler, text set, width 0, _remember still true. */
    if (!state._remember.shownAt) state._remember.shownAt = Date.now();
    return; }
  /* #334 the chain ends, the goals are done, and this slot goes dead: the last real arrival in this city is the one thing left
     worth saying. It is also the one sentence on screen that proves another person exists, and it used to live 3.4 s in a toast.
     Words first, then the tap that matches them - it opens the travel list, because going is what the line is about. No human
     arrival means no line at all: an empty slot is honest, a rig name would be a lie the game tells about itself. */
  const renderLastArrival = () => {
    const la = state._lastArrival;
    if (!la || !la.name || la.city !== state.city) { if (el.dataset.travel === '1') delete el.dataset.travel; return false; }
    const mins = Math.max(0, Math.round((Date.now() - la.at) / 60000));
    const when = mins < 60 ? mins + ' min ago' : (mins < 1440 ? Math.round(mins / 60) + ' h ago' : Math.round(mins / 1440) + ' days ago');
    const t2 = la.name + (la.country ? ', ' + la.country : '') + ' was here ' + when;
    const dl2 = $('daily-label'), dc2 = $('daily-count');
    if (dl2 && dl2.textContent !== t2) dl2.textContent = t2;
    if (dc2 && dc2.textContent !== '') dc2.textContent = '';
    if (el.dataset.travel !== '1') el.dataset.travel = '1';
    el.hidden = false; return true;
  };
  { const ms = missionStep(); if (ms) {
      if (ms !== 'collect') { if (!renderLastArrival()) el.hidden = true; return; } /* #325 the pill already carries the stamp or the traveler: a second line here is a second instruction */
      const cg = GOALS.find(g => g[0] === 'collect'), have = Math.min(goalState().n.collect || 0, cg ? cg[2] : 5);
      /* #1552 THE FIRST GOAL A PLAYER EVER SEES WAS THE ONE THAT WAS NEVER LOGGED. This branch draws the collect step and returns
         before the pick-and-log section below, and `missionStep()` answers 'collect' for a fresh player, so the offer for the
         first goal went unwritten on every session that had one - which is why `goal_offered` sat at 2 rows against 89 that
         recorded reaching a goal. Driven on the live domain: the line reads "Collect X Layer shard 0/5" for 38 s and not one
         session-goal POST leaves the page, while the stamp it finished still posted 'reached'. The hold is the same as the other
         site: only move it when the log landed, so an event the helper could not send yet is tried again in 3 s. */
      if (state._sessGoal !== 'collect') { if (logSessionGoal(state._sessGoal ? 'changed' : 'offered', 'collect')) state._sessGoal = 'collect'; }
      const dl = $('daily-label'), dc = $('daily-count');
      /* #571 say WHAT to collect, not only how many: a first-timer with nothing collected did not know what to look for.
         #1407 that noun is only true at zero. The fraction counts every pickup whatever its type, so "Collect X Layer shard
         2/5" told a player they had two shards when the two could be a shard and a flower - a true-looking number beside a
         noun that does not own it. The type is named while the count is 0, where the number cannot disagree with it and
         knowing what to look for is the whole problem; from the first item on the noun is what the fraction actually counts.
         Not fixed by counting only the named type: that would change what the goal is and tie it to how many of one type the
         world happens to spawn. */
      const near = (() => { const t = missionTarget(); if (!t || t.kind !== 'collect') return null; return pickups.find(q => q.alive && q.x === t.x && q.z === t.z) || null; })();
      const collectLabel = (have === 0 && near && near.type) ? 'Collect ' + itemLabel(near.type) : 'Collect items';
      if (dl && dl.textContent !== collectLabel) dl.textContent = collectLabel;
      const cntTxt = collectCountText(have, cg ? cg[2] : 5);
      if (dc && dc.textContent !== cntTxt) dc.textContent = cntTxt;
      el.hidden = false; return; } }
  const s = goalState(); let pick = null;
  /* #309 the HUD keeps the goal it first showed. It used to re-pick every 3 s from the goals that can be finished
     where the player is standing, so a new player who spawned on "Collect 5 items" and walked away from the pickups
     watched the line silently become "Say hello in chat" without finishing anything. One goal stays put until it is
     done or the player changes city; only then does the next one step up. */
  if (state._dailyCity !== state.city) { state._dailyCity = state.city; state._dailyKey = null; }
  /* #1348 the held goal is session state and nothing cleared it when the day rolled, so a tab left open past midnight kept
     yesterday's goal in the slot while the rotation - and therefore the panel - had already moved to today's. The hold is for
     one day, so it ends with the day. */
  if (state._goalDay !== s.day) { state._goalDay = s.day; state._dailyKey = null; state._dailyKeyDay = null; }
  /* #1338 company arriving has to change the slot, not only company leaving. _online is 1 before the first world poll, so a
     player who joins a city that already has people had chat filtered out of the pick before the poll came back and never
     saw it again. The held goal is released when the set changes only if the player has not started it - #309's rule that a
     goal does not move under someone mid-task still holds. */
  { const ok = goalsOffered().map(g => g[0]).join(',');
    if (state._offeredKey !== ok) {
      state._offeredKey = ok;
      const held0 = state._dailyKey && GOALS.find(g => g[0] === state._dailyKey);
      if (held0 && (s.n[held0[0]] || 0) === 0) state._dailyKey = null;
    } }
  if (state._dailyKey) {
    const held = GOALS.find(g => g[0] === state._dailyKey);
    if (held && (s.n[held[0]] || 0) < held[2] && goalOffered(held)) pick = held; else state._dailyKey = null; /* #1324 company leaving releases a chat goal rather than leaving it in the slot. #1343 this release does not look at
     progress, which is safe only because chat is the one filterable goal and it is binary: the day a filterable goal gets a
     partial count, this has to keep a started goal the way the arriving path does below */
  }
  /* #374 the day's featured goal rotates with the calendar, so a returning player is not handed the same task every
     day. The order is a rotation of the five goals by day number; the local check still decides what is finishable here. */
  const dayIdx = dayIndexFrom(state._todayDay, null, GOALS.length); /* #375 the day is the player's day: the same midnight the counters reset at */
  const order = GOALS.slice(dayIdx).concat(GOALS.slice(0, dayIdx));
  /* #374 the day's goal is the day's goal: the rotation decides, not what happens to be finishable on this corner. The
     local filter used to drop city and route, so every day landed on chat once the other two were done - the same task
     in different clothes. Every goal in the list is achievable anywhere, so the day picks it and the player does it. */
  if (!pick) { for (const g of order) if ((s.n[g[0]] || 0) < g[2] && goalOffered(g)) { pick = g; break; } if (pick) { state._dailyKey = pick[0]; state._dailyKeyDay = s.day; } } /* #1324 and the rotation never lands on a goal that needs company that is not there */
  if (!pick) { if (!renderLastArrival()) el.hidden = true; return; }
  const n = Math.min(s.n[pick[0]] || 0, pick[2]);
  /* #1433 the goal this session was given, and every change of it: `offered` keeps the latest goal, `changed` the last moment it
     moved. Written where the line is drawn, so what is logged is what was on screen. */
  /* #1549 the hold moves only when the log landed, so an event the helper could not send yet is offered again on the next
     draw instead of being marked as done. The label and the count are drawn either way: telemetry never holds the line. */
  if (state._sessGoal !== pick[0]) { if (logSessionGoal(state._sessGoal ? 'changed' : 'offered', pick[0])) state._sessGoal = pick[0]; }
  const lab = $('daily-label'), cnt = $('daily-count');
  if (lab && lab.textContent !== pick[1]) lab.textContent = pick[1];
  /* #581 the count without the direction is the bug, not the count. Measured on a fresh player: from 37 s to the end of a
     six-minute session the only thing on screen was "Collect X Layer shard 2/5", while the player walked 85 m in a straight
     line to the map edge and stopped collecting. The mission pill retires after the first session (#209) and this line takes
     over, so a player who comes back gets less direction than a first-timer - the wrong way round. The nearest item's
     distance goes in the same slot the count uses, so the two cannot disagree, and it is deliberately not gated on the
     first session: this is the line every player has. */
  const cs = pick[0] === 'collect' ? collectCountText(n, pick[2]) : n + '/' + pick[2];
  if (cnt && cnt.textContent !== cs) cnt.textContent = cs;
  el.hidden = false;
}
setInterval(() => { try { syncDailyLine(); } catch (e) {} }, 3000);
/* #1462j THE FOURTH MINUTE, WHICH THE CARD WAS BUILT FOR AND NEVER FIRED IN. showNextThing had one call site, inside bumpGoal,
   guarded by "every offered goal is complete" - so the card only ever appeared at day close, where nextThingNow() returns the
   streak branch and the Go button hides itself. The goal card, the one with a destination, was unreachable. This is its trigger:
   in the world, no panel open, at least one offered goal with work left, and NO MOVEMENT AND NO GOAL PROGRESS FOR 90 SECONDS.
   90 because the screen already has three beats of its own - the walk card changes its line at 8 s (#366), the nudge at 25 s
   (#377), the hunt handover at 45 s - and a fourth instruction before the third has finished is noise. The idle clock is driven by
   state._lastMoveAt (the game's own movement stamp, updated only when the player actually moves) and state._goalProgressAt, so it
   needs no new input plumbing. */
const NEXT_THING_IDLE_MS = 90000;
function maybeOfferNextThing() {
  try {
    if (state.stage !== 'play' || state.panel !== 'none' || state.transit) return;
    /* #1462z A CARD NOBODY SAW IS NOT A CARD SEEN. This tick keeps firing in a backgrounded tab, where stage is still 'play' and the
       idle clock has advanced because there is no input - so the card was shown, marked seen, and never offered again that day. */
    if (typeof document !== 'undefined' && document.visibilityState && document.visibilityState !== 'visible') return;
    const s = goalState();
    const left = goalsOffered().filter((g) => (Number(s.n[g[0]]) || 0) < g[2]);
    /* #1462w THE CLOSE CARD IS DELIVERED, NOT DROPPED. It fires from bumpGoal, where a panel may be open - the chat goal closes the
       day from inside the chat panel - and refusing there used to mean the card never came at all. It is offered here instead, on the
       first tick after the panel closes.
       #1462z AND THIS BRANCH SITS ABOVE THE IDLE GUARDS. Below them, the only player who ever reaches it is one who has NOT seen the
       idle card - so the deferred close card could not fire for the player the idle card exists for, which is exactly the case it was
       written for. */
    /* #1462ad THE MIDNIGHT EDGE IS A DECISION, NOT AN ACCIDENT. If the panel closes after midnight, goalState() has rolled to the
       new day, `left` is the new day's list, and this branch does not fire: the player gets the new day's idle card rather than
       yesterday's streak card. That is right - yesterday's streak is already banked and the new day is what they can act on - and it
       is written here so the next reader meets it as a choice rather than as a surprise. */
    if (!left.length) { showNextThing('close'); return; }
    if (state._nextThingShown && state._nextThingShown.idle) return;
    if (nextThingAlreadyShown('idle')) return;
    /* idle counts from the LAST thing that happened, not from the first tick that noticed: a player who moved five seconds before
       the first tick has been idle five seconds, not zero. The stamp only ever moves forward. */
    const activity = Math.max(state._lastMoveAt || 0, state._goalProgressAt || 0);
    const since = Math.max(activity, state._idleSince || 0) || Date.now();
    state._idleSince = since;
    if (Date.now() - since < NEXT_THING_IDLE_MS) return;
    showNextThing('idle');
  } catch (e) { /* a card is never worth breaking a frame */ }
}
setInterval(() => { try { maybeOfferNextThing(); } catch (e) {} }, 3000);
/* #1462q THE CARD INHERITED THE PILL'S JOB, SO IT INHERITS ITS LIVENESS. The card appears because the player STOPPED; the next
   thing they do is walk, and a distance measured once at show time stays 900 m while they close the gap. The pill recomputed on
   every sync - the card was a photograph of a number that used to be a measurement. Re-measured here, on the same kind of tick. */
setInterval(() => {
  try {
    if (!state._nextThingUp || !state._nextThingKey) return;
    const t = nextThingNow();
    if (t.key !== state._nextThingKey) return; /* the day moved on: the close card owns it now */
    const line = $('next-thing-line'), sub = $('next-thing-sub');
    if (line && line.textContent !== t.line) line.textContent = t.line;
    if (sub && sub.textContent !== (t.sub || '')) sub.textContent = t.sub || '';
  } catch (e) { /* never let a distance break a frame */ }
}, 1000);
setInterval(() => { try { const fg = $('first-goal'); if (fg) syncFirstGoal(); syncMissionLine(); } catch (e) {} }, 700); /* #1424zh the !fg.hidden guard meant a pill that stood down for the collect step could never come back: the mission moved on and the pill stayed hidden. Visibility is syncFirstGoal's to decide, so ask it every tick. */ /* #281 the pill only repainted when the landmark distance changed, so a stale count (a spawn showing 191 m instead of 9 m) could sit there indefinitely */
function renderGoals() {
  const ul = $('goal-list');
  /* #1522 ONE SOURCE: the rows the server counted, when it has answered. The client's own list is the fallback only for the window
     before the first ping reply, when there is nothing to be inconsistent with yet. */
  const srv = state._serverGoals;
  if (srv && Array.isArray(srv.rows) && srv.rows.length) {
    ul.replaceChildren();
    /* #1534 THE MARKER SAYS WHAT THE DAY IS ABOUT, SO IT NEVER SITS ON A FINISHED ROW. The HUD already releases a held goal the
       moment it is done (the pick clears `_dailyKey`), but the panel did not, so for the tick between finishing the day's goal and
       the HUD letting go, the last row of a finished day carried a struck-through label, an orange Done and an orange TODAY stacked
       in the same corner. Found by photographing the states no account reaches: the all-done day with the marker set. One rule, read
       in the same place the HUD reads it. */
    /* #1547 THE MARKER DOES NOT OUTLIVE ITS DAY. Found by driving the rollover: with a goal held from yesterday, the new day's panel
       drew TODAY on a row nobody had chosen for it, for as long as it took the HUD's tick to notice the day had moved. A held key is
       a decision about a particular day, so it carries that day with it and the panel marks nothing when they disagree. */
    const feat = (state._dailyKey && state._dailyKeyDay === srv.day && srv.rows.some(r => r.key === state._dailyKey && !r.done)) ? state._dailyKey : null;
    for (const g of srv.rows) {
      const li = document.createElement('li'); li.className = 'gl-item' + (g.done ? ' is-done' : '') + (g.key === feat ? ' is-today' : '');
      const t = document.createElement('span'); t.textContent = g.label;
      const c = document.createElement('b'); c.textContent = g.done ? 'Done' : g.n + '/' + g.need;
      const bar = document.createElement('i'); bar.style.setProperty('--p', Math.round((g.done ? g.need : g.n) / g.need * 100) + '%');
      li.append(t, c, bar); ul.append(li);
    }
    const sub = $('goals-sub');
    if (sub) sub.textContent = (srv.rows.length === 1 ? 'One goal today' : (GOAL_COUNT_WORDS[srv.rows.length] || String(srv.rows.length)) + ' goals today')
      + '. Counted on the server for ' + dayLabel(srv.day) + '. No points are paid for these, they are for fun.' + goalAloneNote();
    return;
  }
  const s = goalState(); ul.replaceChildren();
  /* #1343 the panel is the third surface of the same set. #1338 made bumpGoal refuse a goal that is not offered, so a row the
     panel still drew for chat sat there permanently at 0/1 with nothing saying why - the exact thing #1324 set out to stop, on
     a different screen. Every goal stays listed, because it is a real goal, but a goal that needs company says so instead of
     showing a count it cannot move, and it is never marked as the day's goal while it is not offered. */
  const offered = goalsOffered(), offeredKeys = new Set(offered.map(g => g[0]));
  const dayIdx = dayIndexFrom(state._todayDay, null, GOALS.length); /* #375 the player's own day */
  const order = GOALS.slice(dayIdx).concat(GOALS.slice(0, dayIdx));
  const pick = order.find(g => (s.n[g[0]] || 0) < g[2] && offeredKeys.has(g[0])); /* #374 the goal the day is about, chosen from the same rotation and the same set as the slot */
  /* #1348 the marker is the slot's own answer, not a second computation of it. The slot holds a goal (#309) and only falls back
     to the rotation, so recomputing here disagreed in the two cases that matter: a held goal with progress when company
     arrives, and a tab left open past midnight. Two surfaces describing the same day must not be able to disagree. */
  const heldGoal = state._dailyKey ? GOALS.find(g => g[0] === state._dailyKey) : null;
  const heldDone = !!(heldGoal && (Math.min(s.n[heldGoal[0]] || 0, heldGoal[2])) >= heldGoal[2]);
  const feat = (state._dailyKey && state._dailyKeyDay === s.day && !heldDone && offeredKeys.has(state._dailyKey)) ? state._dailyKey : (pick ? pick[0] : null); /* #1547 and never across a day boundary, on this branch either */ /* #1534 a finished row is never marked, on either branch */
  let drawn = 0; /* #1408 the header counts the rows this panel draws, not the offered set: a goal that is done keeps its row
     after company leaves (#1366), so the offered count and the list disagreed by one in exactly the state that rule exists for -
     four offered, five rows, "Four small things to do today" over a list of five. One number, written where the rows are. */
  for (const [k, label, need] of GOALS) {
    const on = offeredKeys.has(k), n = Math.min(s.n[k] || 0, need), done = n >= need;
    /* #1405 the row goes entirely when the goal cannot be done here, instead of staying at 0/1 under "Needs company": a
       first-timer in a quiet city read a permanent reminder that nobody was around, on a goal they could not move. A goal
       that is already done still draws, whatever the world looks like now, which is the #1366 lesson kept: finished work is
       never erased by company leaving. When company arrives the row appears - a goal appearing is a good moment rather than a
       standing absence. The chat button stays in the menu, so nothing is lost in discovery. */
    if (!on && !done) continue;
    const li = document.createElement('li'); li.className = 'gl-item' + (done ? ' is-done' : '') + (k === feat ? ' is-today' : '');
    const t = document.createElement('span'); t.textContent = label;
    /* #1366 "Needs company" is for a goal the player cannot do yet, not for one they have already done. The first version
       checked the offer before the result, so a player who said hello in chat and then found themselves alone again watched
       their finished goal turn back into "Needs company" - the panel forgetting work they had done. Done wins. */
    const c = document.createElement('b'); c.textContent = done ? 'Done' : n + '/' + need; /* #1405 an unoffered row is not drawn, so the cell only ever holds a count */
    /* #1367 the fill has to agree with the label. #1366 made a finished goal read Done whatever the world looks like now, and
       left the bar taking its width from the offer alone, so the same row said Done above an empty bar - the split #1366 set
       out to remove, moved from the text to the fill. Done fills it. */
    const bar = document.createElement('i'); bar.style.setProperty('--p', Math.round((done ? need : n) / need * 100) + '%');
    li.append(t, c, bar); ul.append(li); drawn++;
  }
  /* #1405 the panel's own total is the offered set, not a fixed five. The header said "Five small things to do today" over a
     list of four for every solo player - the same disagreement #1338 closed between the slot, the count and the all-done
     check, on the one surface that still carried a number of its own. One writer: this line is drawn here, from the same
     offered set the rows come from. */
  { const sub = $('goals-sub'); if (sub) {
      /* #1408 "to do" is dropped with the count fixed: the rows include ones already done, so the number is the list, not the
         work left. The count and the list are now the same variable. */
      sub.textContent = (drawn === 1 ? 'One goal today' : (GOAL_COUNT_WORDS[drawn] || String(drawn)) + ' goals today')
        + '. Progress is kept on this device and resets at midnight. No points are paid for these, they are for fun.' + goalAloneNote(); } }
}
/* Jason J-4: the Menu is taller than a phone screen, so a real fade marks the cut row and disappears at the end of the sheet. */
function menuFadeSync() {
  const mm = $('mmenu'), f = $('mmenu-fade'); if (!mm || !f) return;
  if (mm.hidden) { f.hidden = true; return; }
  const more = mm.scrollHeight - mm.scrollTop - mm.clientHeight > 4;
  if (!more) { f.hidden = true; return; }
  f.hidden = false;
  const place = () => { const r = mm.getBoundingClientRect(); f.style.top = Math.round(r.bottom - 34) + 'px'; f.style.left = Math.round(r.left) + 'px'; f.style.width = Math.round(r.width) + 'px'; };
  place(); requestAnimationFrame(place); /* the sheet can still be laying out when the menu opens */
}
function sizeRenderer() {
  const st = $('stage'); const w = (st ? st.clientWidth : 0) || innerWidth, h = (st ? st.clientHeight : 0) || innerHeight; /* Jason J-8: the fallback could never run because reading clientWidth on null threw first */
  const compact=w<=640||h<=500;
  const q=effQuality(),ratio=q==='saver'?1:q==='high'?Math.min(window.devicePixelRatio||1,2.5):Math.min(window.devicePixelRatio||1,compact?1.5:2,q==='auto'&&state._autoCap?state._autoCap:9);
  if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  applyShadowMode(q === 'saver' || (q === 'auto' && !!state._autoSaver));
}
/* #90 Battery saver: the sun shadow pass is switched off and a soft blob under the avatar replaces it */
let blobShadow = null;
function applyShadowMode(saver) {
  try {
    if (sun && sun.castShadow === saver) sun.castShadow = !saver;
    if (saver && !blobShadow && scene) {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(0,0,0,.62)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      const tex = new CanvasTexture(c); blobShadow = new Mesh(new PlaneGeometry(1.5, 1.5), new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })); blobShadow.rotation.x = -Math.PI / 2; blobShadow.renderOrder = 1; blobShadow.visible = false; scene.add(blobShadow);
    }
    if (blobShadow) blobShadow._on = saver;
  } catch { /* shadow mode is cosmetic: never break rendering */ }
}


/* ---------- pickups ---------- */
function pickupModel(type) {
  const g = new Group();
  const std = (c, o) => new MeshStandardMaterial(Object.assign({ color: c, flatShading: true, roughness: .7 }, o || {}));
  const ci = state.city === 'kerala' ? null : cityItem(type);
  if (ci && ci[1] !== 'flower') {
    const C = ci[2], G = { BoxGeometry, ConeGeometry, CylinderGeometry, Mesh, OctahedronGeometry, SphereGeometry, TorusGeometry };
    const add = (geo, col, f) => { const m = new G.Mesh(geo, std(col || C, { emissive: C, emissiveIntensity: .25 })); if (f) f(m); g.add(m); return m; };
    switch (ci[1]) {
      case 'disc': add(new G.CylinderGeometry(.42, .42, .16, 12)); add(new G.CylinderGeometry(.32, .32, .1, 12), '#ffffff', m => m.position.y = .12); break;
      case 'ring': add(new G.TorusGeometry(.34, .14, 7, 12), null, m => m.rotation.x = Math.PI / 2); break;
      case 'crescent': add(new G.TorusGeometry(.4, .15, 7, 10, 3.6)); break;
      case 'long': add(new G.CylinderGeometry(.13, .13, 1.1, 8), null, m => m.rotation.z = 1.1); break;
      case 'dome': add(new G.SphereGeometry(.45, 10, 6, 0, 6.28, 0, 1.57)); add(new G.CylinderGeometry(.45, .45, .1, 10), '#e8e0cf', m => m.position.y = -.05); break;
      case 'gem': add(new G.OctahedronGeometry(.48)); break;
      case 'cup': add(new G.CylinderGeometry(.36, .26, .5, 10)); add(new G.TorusGeometry(.2, .05, 5, 8), '#e8e0cf', m => { m.position.set(.38, 0, 0); }); break;
      case 'box': add(new G.BoxGeometry(.7, .5, .5)); add(new G.BoxGeometry(.72, .1, .1), '#ffffff', m => m.position.y = .1); break;
      case 'coin': add(new G.CylinderGeometry(.45, .45, .1, 14), null, m => m.rotation.x = Math.PI / 2); break;
      case 'cone': add(new G.ConeGeometry(.42, .8, 8)); break;
      case 'ball': add(new G.SphereGeometry(.42, 10, 8)); add(new G.CylinderGeometry(.05, .05, .2, 5), '#5b4326', m => m.position.y = .5); break;
      default: add(new G.SphereGeometry(.4, 8, 6));
    }
  } else if (ci && ci[1] === 'flower') {
    const stem = new Mesh(new CylinderGeometry(.05, .05, .9, 5), std('#3a8c46')); stem.position.y = -.45; g.add(stem);
    for (let i = 0; i < 5; i++) { const pt = new Mesh(new SphereGeometry(.18, 7, 6), std(ci[2], { emissive: ci[2], emissiveIntensity: .3 })); pt.position.set(Math.cos(i / 5 * 6.28) * .26, .05, Math.sin(i / 5 * 6.28) * .26); g.add(pt); }
    const c0 = new Mesh(new SphereGeometry(.17, 8, 6), std('#ffd23f', { emissive: '#ffd23f', emissiveIntensity: .5 })); c0.position.y = .1; g.add(c0);
  } else if (type.name === 'flower') {
    const stem = new Mesh(new CylinderGeometry(.05, .05, .9, 5), std('#3a8c46')); stem.position.y = -.45; g.add(stem);
    for (let i = 0; i < 5; i++) { const p = new Mesh(new SphereGeometry(.18, 7, 6), std('#ff8fb0', { emissive: '#ff8fb0', emissiveIntensity: .3 })); p.position.set(Math.cos(i / 5 * 6.28) * .26, .05, Math.sin(i / 5 * 6.28) * .26); g.add(p); }
    const c = new Mesh(new SphereGeometry(.17, 8, 6), std('#ffd23f', { emissive: '#ffd23f', emissiveIntensity: .5 })); c.position.y = .1; g.add(c);
  } else if (type.name === 'mango') {
    const m = new Mesh(new SphereGeometry(.4, 10, 8), std('#ffb43a', { emissive: '#ff9d2a', emissiveIntensity: .3 })); m.scale.set(.85, 1.05, .8); g.add(m);
    const l = new Mesh(new BoxGeometry(.3, .04, .16), std('#3a8c46')); l.position.set(.1, .42, 0); l.rotation.z = .5; g.add(l);
  } else if (type.name === 'jackfruit') {
    const m = new Mesh(new SphereGeometry(.45, 9, 7), std('#7fae3f', { emissive: '#5a8c2f', emissiveIntensity: .25 })); m.scale.y = 1.25; g.add(m);
    for (let i = 0; i < 8; i++) { const s = new Mesh(new ConeGeometry(.07, .16, 4), std('#5a8c2f')); const a = i / 8 * 6.28; s.position.set(Math.cos(a) * .45, (i % 3 - 1) * .3, Math.sin(a) * .45); s.rotation.set(Math.sin(a), 0, -Math.cos(a)); g.add(s); }
  } else if (type.name === 'umbrella') {
    const c = new Mesh(new ConeGeometry(.62, .5, 10), std('#e8452c', { emissive: '#c22a1a', emissiveIntensity: .3 })); c.position.y = .2; g.add(c);
    const tip = new Mesh(new CylinderGeometry(.03, .03, 1, 5), std('#5b4326')); tip.position.y = -.3; g.add(tip);
    const top = new Mesh(new SphereGeometry(.06, 6, 5), std('#ffd23f')); top.position.y = .5; g.add(top);
  } else { // banana
    const m = new Mesh(new TorusGeometry(.42, .15, 7, 10, 2.4), std('#ffd23f', { emissive: '#e8b23d', emissiveIntensity: .4 })); m.rotation.z = -.6; g.add(m);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  pruneSmallShadowCasters(g); // #130: the jackfruit spikes etc. are far below the shadow threshold
  return g;
}
function buildBalls() {
  for (const b of balls) { scene.remove(b.mesh); disposeVehicleModel(b.mesh); }
  balls = (worldData.beachBalls || []).map(d => { const mesh = beachBallModel(); mesh.position.set(d.x, worldData.groundY(d.x, d.z) + .5, d.z); scene.add(mesh); return { id: d.id, x: d.x, z: d.z, vx: 0, vz: 0, owner: null, claimT: 0, mesh }; });
}
function adoptBalls(list, recovering=false) { // 118v: server-relayed ball states; my own owned balls stay locally simulated
  const present=new Set(list.filter(row=>Array.isArray(row)&&row.length>=6).map(row=>row[0]));
  for(const b of balls)if(!present.has(b.id)&&(recovering||(b.owner!=='me'&&(b.owner||b.tx!==undefined)))){b.owner=null;b.vx=b.vz=0;delete b.tx;delete b.tz;delete b.tvx;delete b.tvz;}
  for (const row of list) { if (!Array.isArray(row) || row.length < 6) continue; const b = balls.find(b => b.id === row[0]); if (!b || (!recovering&&b.owner === 'me')) continue;
    if(recovering)b.owner=null;
    if (!recovering&&row[5] && state.account && row[5] === state.account.playerId) continue; // my other tab owns it
    b.owner = row[5] || null; b.tx = +row[1]; b.tz = +row[2]; b.tvx = +row[3]; b.tvz = +row[4]; }
}
function updateBalls(dt) {
  if(worldSnapshotStale)return;
  if (!balls.length || !worldData || !worldData.clampSwim || !worldData.inSwim) return;
  for (const b of balls) {
    if (b.owner !== 'me' && b.tx !== undefined) { // remote-owned: ease toward the reported state
      b.vx = b.tvx || 0; b.vz = b.tvz || 0;
      b.x += (b.tx - b.x) * Math.min(1, dt * 8); b.z += (b.tz - b.z) * Math.min(1, dt * 8);
    } else {
      b.x += b.vx * dt; b.z += b.vz * dt;
      const fr = Math.exp(-dt * (worldData.inSwim(b.x, b.z) ? 3.2 : 2.0)); b.vx *= fr; b.vz *= fr;
      if (Math.hypot(b.vx, b.vz) < .05) { b.vx = 0; b.vz = 0; }
      if (player && !player.vkind && state.stage === 'play') { // on-foot push (vehicles drive past: documented simplification)
        const dx = b.x - player.x, dz = b.z - player.z, d = Math.hypot(dx, dz);
        if (d < .95 && d > 1e-4) {
          const ps = player.moving ? ((keys['shift'] || state.runTouch) ? 8.4 : 5.4) : 0;
          b.vx += dx / d * (2.2 + ps * .9) * dt * 6; b.vz += dz / d * (2.2 + ps * .9) * dt * 6;
          b.x = player.x + dx / d * .95; b.z = player.z + dz / d * .95;
          b.owner = 'me'; b.claimT = Date.now();
        }
      }
      for (const cc of worldData.colliders) { // circle vs world: push out + soft bounce
        if (cc.wallEast || cc.off) continue;
        if (cc.hw !== undefined) { const dx = b.x - cc.x, dz = b.z - cc.z, px = cc.hw + .5 - Math.abs(dx), pz = cc.hd + .5 - Math.abs(dz);
          if (px > 0 && pz > 0) { if (px < pz) { b.x = cc.x + (dx >= 0 ? 1 : -1) * (cc.hw + .5); b.vx = -b.vx * .4; } else { b.z = cc.z + (dz >= 0 ? 1 : -1) * (cc.hd + .5); b.vz = -b.vz * .4; } } }
        else { const dx = b.x - cc.x, dz = b.z - cc.z, d = Math.hypot(dx, dz), m = cc.r + .5;
          if (d < m && d > 1e-4) { b.x = cc.x + dx / d * m; b.z = cc.z + dz / d * m; const dot = (b.vx * dx + b.vz * dz) / d; if (dot < 0) { b.vx -= 1.4 * dot * dx / d; b.vz -= 1.4 * dot * dz / d; } } }
      }
      if (worldData.inSeaOpen && worldData.inSeaOpen(b.x, b.z) && !worldData.inSea(b.x, b.z)) { // 148 soak zone: past the swim band, inside BALL_OUT - heavy drag + gentle onshore wash-back (surf.ori/at give the water axis + waterline; gameplay arrangement, not a current model)
        const sf = worldData.surf; if (sf) { const wl = sf.ori === 'e' || sf.ori === 'w' ? sf.at(b.z) : sf.at(b.x); const sg = (sf.ori === 'e' || sf.ori === 's') ? -1 : 1; // onshore direction along the water axis
          const dr = Math.exp(-dt * .8); b.vx *= dr; b.vz *= dr; // 148: light open-sea drag - a running push (~8-10 u/s at the band edge after the accepted in-band friction) carries ~4-5u out before the wash-back wins (probe148ball-tuned)
          if (sf.ori === 'e' || sf.ori === 'w') b.vx += sg * 3 * dt; else b.vz += sg * 3 * dt;
          const ax = (sf.ori === 'e' || sf.ori === 'w') ? 'vx' : 'vz'; if (Math.sign(b[ax]) === Math.sign(sg) && Math.abs(b[ax]) > 2.5) b[ax] = Math.sign(b[ax]) * 2.5; } } // 148: cap only the ONSHORE wash-back speed - a seaward entry keeps its carry (dbg148: an uncapped-axis 2.5 clamp killed the soak at the first step)
      const cl = worldData.clampBall ? worldData.clampBall(b.x, b.z) : worldData.clampSwim(b.x, b.z); b.x = cl[0]; b.z = cl[1]; // 148: balls soak past the swim band into the BALL_OUT zone (was: never past the swim band)
      if (b.owner === 'me' && Date.now() - b.claimT > 4000 && !b.vx && !b.vz) b.owner = null; // release a resting ball
    }
    const inW = worldData.inSwim(b.x, b.z) || (worldData.inSeaOpen && worldData.inSeaOpen(b.x, b.z)), bob = inW && !reducedMotion() ? Math.sin(performance.now() / 400 + b.x) * .06 : 0; // 148: float+bob in the open-sea soak zone too
    b.mesh.position.set(b.x, (inW ? .85 : worldData.groundY(b.x, b.z) + .5) + bob, b.z); // sea surface is y=1.0 (cities.js sea slab top); a floating ball rides ~2/3 emerged
    const sp = Math.hypot(b.vx, b.vz);
    if (sp > .01) { _v.set(b.vz / sp, 0, -b.vx / sp); b.mesh.rotateOnWorldAxis(_v, Math.min(.35, sp * dt / .5)); }
  }
}
let waves = [], surfT = 0; // 118x: surfT advances in BOTH the RAF frame and __lk.step so probes see true animation
function buildWaves() { // 118x: stylized surf - 3 foam ribbons per shore city on the swim band; ambient visual only
  for (const w of waves) { scene.remove(w.mesh); w.mesh.geometry.dispose(); w.mesh.material.dispose(); }
  waves = [];
  const sf = worldData && worldData.surf; if (!sf) return;
  const NS = 64;
  for (let k = 0; k < 3; k++) {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array((NS + 1) * 2 * 3), 3));
    const idx = [];
    for (let i = 0; i < NS; i++) { const o = i * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    geo.setIndex(idx);
    const mesh = new Mesh(geo, new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .3, depthWrite: false, side: DoubleSide }) /* DoubleSide: ribbon winding is orientation-dependent (east/north normals point down) */);
    mesh.renderOrder = 2; mesh.frustumCulled = false; // ribbon crosses the whole shore - skip culling
    scene.add(mesh);
    waves.push({ k, mesh, geo, NS });
  }
  updateWaves(0);
}
function updateWaves(dt) {
  if (!waves.length || !worldData || !worldData.surf) { if (waves.length && (!worldData || !worldData.surf)) for (const w of waves) w.mesh.visible = false; return; } // 195: hide stale ribbons on surf-less cities (they kept the PREVIOUS city's positions)
  surfT += dt;
  for (const w of waves) w.mesh.visible = true; // 195: a surf city restores them
  const sf = worldData.surf, dir = (sf.ori === 's' || sf.ori === 'e') ? 1 : -1, BASE = [2.0, 4.8, 7.6];
  for (const w of waves) {
    const ph = surfT * .9 + w.k * 2.1;
    const off0 = BASE[w.k] - 3.1 * (0.5 + 0.5 * Math.sin(ph));
    w.mesh.material.opacity = .14 + .34 * (0.5 + 0.5 * Math.sin(ph - .7));
    const p = w.geo.attributes.position.array;
    for (let i = 0; i <= w.NS; i++) {
      const l = -sf.lim + (2 * sf.lim) * i / w.NS, wl = sf.at(l);
      const hwl = .5 + .4 * (0.5 + 0.5 * Math.sin(l * 0.5 + ph * 2)); // patchy foam width
      const off = Math.max(off0 + 0.9 * Math.sin(l * 0.28 + ph * 1.3) + 0.45 * Math.sin(l * 0.11 - ph * 0.7), hwl); // scalloped crest; clamped so the WHOLE ribbon stays at/seaward of the waterline - it touches the beach and dissolves, never crosses it (Main pixel verdicts: low paved beach-access ramps share groundY with sand and cannot be told apart by elevation - containment wins over run-up)
      let landOff = off - hwl; // >= 0 by construction
      const waterOff = off + hwl;
      const lp = sf.ori === 's' ? [l, wl + landOff] : sf.ori === 'e' ? [wl + landOff, l] : sf.ori === 'w' ? [wl - landOff, l] : [l, wl - landOff];
      if (worldData.groundY(lp[0], lp[1]) > 0.98) landOff = 0.15; // raised/paved land at the waterline: start the foam just seaward, over the water surface
      let ax, az, bx, bz;
      if (sf.ori === 's') { ax = l; az = wl + landOff; bx = l; bz = wl + dir * waterOff; }
      else if (sf.ori === 'e') { ax = wl + landOff; az = l; bx = wl + dir * waterOff; bz = l; }
      else if (sf.ori === 'w') { ax = wl - landOff; az = l; bx = wl - dir * waterOff; bz = l; }
      else { ax = l; az = wl - landOff; bx = l; bz = wl - dir * waterOff; }
      const gyA = worldData.groundY(ax, az), gyB = worldData.groundY(bx, bz); const ya = Math.max(1.02, gyA + .04), yb = Math.max(1.02, gyB + .04); // land edge is AT the waterline now, over the slab: 1.02 floor everywhere // the y>=1.02 floor applies ONLY over the water slab (sea surface y=1.0, starts exactly at the waterline); on dry sand the wash HUGS the beach (was: floor floated foam .4u over low sand - Main 19:03 pixel verdict)
      const o = i * 6;
      p[o] = ax; p[o + 1] = ya; p[o + 2] = az; p[o + 3] = bx; p[o + 4] = yb; p[o + 5] = bz;
    }
    w.geo.attributes.position.needsUpdate = true;
  }
}
/* ---------- #16: boat wake — pooled foam puffs behind a moving boat ---------- */
const WAKE_N = 18, WAKE_LIFE = 1.4, WAKE_GAP = 1.2; // 18 puffs, 1.4s fade, a pair per 1.2u sailed
let wakePool = null, wakeNext = 0, wakeLX = null, wakeLZ = null;
function buildBoatWake() { // pool once: shared geometry, one material per puff (own opacity); nothing allocated per frame after this
  if (wakePool) return;
  wakePool = [];
  const geo = new CircleGeometry(.55, 12);
  for (let i = 0; i < WAKE_N; i++) {
    const m = new Mesh(geo, new MeshBasicMaterial({ color: '#e8fbff', transparent: true, opacity: 0, depthWrite: false, side: DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.renderOrder = 2; m.visible = false; scene.add(m);
    wakePool.push({ m, age: WAKE_LIFE });
  }
}
function resetBoatWake() { if (!wakePool) return; for (const p of wakePool) { p.age = WAKE_LIFE; p.m.visible = false; } wakeNext = 0; wakeLX = null; wakeLZ = null; }
function updateBoatWake(dt) {
  if (!wakePool) buildBoatWake();
  const onBoat = !!(player && player.vkind === 'boat' && !state.graphicsDown);
  const sp = onBoat ? Math.hypot(player._vx || 0, player._vz || 0) : 0; // physics velocity; coasting still counts, stopped does not
  if (onBoat && !reducedMotion() && sp > .8) {
    if (wakeLX === null) { wakeLX = player.x; wakeLZ = player.z; }
    else if (Math.hypot(player.x - wakeLX, player.z - wakeLZ) >= WAKE_GAP) { // distance-based: even spacing at any speed, no pile-up when slow
      wakeLX = player.x; wakeLZ = player.z;
      const fx = Math.sin(player.dir), fz = Math.cos(player.dir), px = -fz, pz = fx; // forward, then port/starboard axis
      const wy = 1.03 + ((worldData && worldData.boat && worldData.boat.dy) || 0); // sea 1.03, river 0.66 (dy -.37)
      for (let s = 0; s < 2; s++) {
        const side = s === 0 ? 1 : -1;
        const sx = player.x - fx * 2.6 + px * side * .95, sz = player.z - fz * 2.6 + pz * side * .95;
        const sf = worldData.surf; // foam only over water, never on sand: past the DRAWN waterline (inSeaOpen caps at 18u, boats sail to 60u)
        const wet = sf ? (sf.ori === 's' ? sz > sf.at(sx) : sf.ori === 'e' ? sx > sf.at(sz) : sf.ori === 'w' ? sx < sf.at(sz) : sz < sf.at(sx))
          : (worldData.inRiver ? worldData.inRiver(sx, sz) : false);
        if (!wet) continue;
        const p = wakePool[wakeNext]; wakeNext = (wakeNext + 1) % WAKE_N;
        p.age = 0;
        p.m.position.set(sx, wy, sz);
        p.m.visible = true;
      }
    }
  }
  for (const p of wakePool) {
    if (!p.m.visible) continue;
    p.age += dt;
    const k = p.age / WAKE_LIFE;
    if (k >= 1) { p.m.visible = false; continue; }
    p.m.scale.setScalar(.7 + k * 1.1); // grows .39 -> .99 radius as it fades
    p.m.material.opacity = .5 * (1 - k);
  }
}
/* ---------- #76: dust puffs — 10 flat sprites behind a runner on dry land ---------- */
const DUST_N = 10, DUST_LIFE = .6, DUST_GAP = .9; // fixed pool, 0.6s fade, about one puff per footfall
let dustPool = null, dustNext = 0, dustLX = null, dustLZ = null, dustFoot = 1;
function dustSuppressed() { // off for reduced motion, the Low data switch, and Battery saver (low data already forces saver)
  return reducedMotion() || lowData() || effQuality() === 'saver';
}
function dustDry(x, z) { // land only: sea, pool, river, Kerala lakes. Missing predicates are not water.
  const w = worldData;
  if (!w) return false;
  if (w.inSwim && w.inSwim(x, z)) return false;
  if (w.inRiver && w.inRiver(x, z)) return false;
  if (w.inWater && w.inWater(x, z)) return false;
  if (w.inSea && w.inSea(x, z)) return false;
  if (w.inPool && w.inPool(x, z)) return false;
  if (w.inSeaOpen && w.inSeaOpen(x, z)) return false;
  return true;
}
function buildDustPuffs() { // once: one shared quad and one soft disc; each puff keeps its own material for opacity
  if (dustPool) return;
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 15);
  gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(.5, 'rgba(255,255,255,.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
  const map = new CanvasTexture(c), geo = new PlaneGeometry(1, 1), pool = [];
  for (let i = 0; i < DUST_N; i++) {
    const m = new Mesh(geo, new MeshBasicMaterial({ map, color: '#d4894a', transparent: true, opacity: 0, depthWrite: false, side: DoubleSide, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.renderOrder = 2; m.frustumCulled = false; m.visible = false; scene.add(m);
    pool.push({ m, age: DUST_LIFE });
  }
  dustPool = pool;
}
function resetDustPuffs() {
  if (!dustPool) return;
  for (let i = 0; i < DUST_N; i++) { const p = dustPool[i]; p.age = DUST_LIFE; p.m.visible = false; }
  dustNext = 0; dustLX = null; dustLZ = null;
}
/* #101 goal celebration: fixed pool of 16 small sprites, 1.5 s, no RNG (fixed spread table), nothing stored or sent; off for reduced motion, Low data and saver */
const GB_N = 28, GB_LIFE = 2; let gbPool = null;
/* #121 net ripple: the goal net nearest the goal burst sways back and forth for 0.6 s then settles to its exact rest pose. Visual only: moves the existing net lines, no new assets, nothing stored. Skipped with the burst (reduced motion, Low data, saver). */
const NR_LIFE = .6; let nrNet = null, nrAge = NR_LIFE, nrBase = null, nrAxis = 'z';
function netRipple(x, z) {
  let best = null, bd = 1e9;
  scene.traverse(o => { if (o.name !== 'goal-net' || !o.geometry) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2, d = Math.hypot(cx - x, cz - z); if (d < bd) { bd = d; best = o; } });
  if (!best || bd > 6) return;
  if (nrNet && nrNet !== best && nrBase) nrNet.position.copy(nrBase);
  nrNet = best; nrBase = best.position.clone(); nrAge = 0;
  const bb = best.geometry.boundingBox; nrAxis = (bb.max.x - bb.min.x) > (bb.max.z - bb.min.z) ? 'z' : 'x'; // sway runs away from the goal mouth
}
function updateNetRipple(dt) {
  if (!nrNet || nrAge >= NR_LIFE) return;
  nrAge += dt;
  if (nrAge >= NR_LIFE || dustSuppressed()) { nrAge = NR_LIFE; nrNet.position.copy(nrBase); return; }
  const k = nrAge / NR_LIFE, a = Math.sin(k * Math.PI * 4) * (1 - k) * .3;
  nrNet.position.copy(nrBase); nrNet.position[nrAxis] += a;
}
function goalBurst(x, z) {
  if (dustSuppressed()) return;
  netRipple(x, z);
  if (!gbPool) {
    const geo = new PlaneGeometry(.35, .35), cols = ['#ffa65c', '#ff7a1f', '#fff1d6', '#ffd27a'];
    gbPool = [];
    for (let i = 0; i < GB_N; i++) {
      const m = new Mesh(geo, new MeshBasicMaterial({ color: cols[i % 4], transparent: true, opacity: 0, depthWrite: false, side: DoubleSide, toneMapped: false }));
      m.renderOrder = 3; m.frustumCulled = false; m.visible = false; scene.add(m); gbPool.push({ m, age: GB_LIFE, vx: 0, vy: 0, vz: 0 });
    }
  }
  for (let i = 0; i < GB_N; i++) {
    const a = i * 2.39996, r = 1 + (i % 4) * .45, q = gbPool[i]; // golden-angle spread, fixed
    q.vx = Math.cos(a) * r; q.vz = Math.sin(a) * r; q.vy = 3 + (i % 3) * .7; q.age = 0;
    q.m.position.set(x, worldData.groundY(x, z) + 2.4, z); q.m.visible = true;
  }
}
function updateGoalBurst(dt) {
  if (!gbPool) return;
  const off = dustSuppressed();
  for (let i = 0; i < GB_N; i++) {
    const q = gbPool[i]; if (q.age >= GB_LIFE) { q.m.visible = false; continue; }
    if (off) { q.age = GB_LIFE; q.m.visible = false; continue; }
    q.age += dt; q.vy -= 6 * dt; q.m.position.x += q.vx * dt; q.m.position.y += q.vy * dt; q.m.position.z += q.vz * dt;
    q.m.quaternion.copy(camera.quaternion); q.m.material.opacity = Math.max(0, 1 - q.age / GB_LIFE);
  }
}
let goalBannerT = 0;
function goalBurstEnd(f, sg) { if (!f || !sg) return; { const gb = document.getElementById('goal-banner'); if (gb) { gb.hidden = false; clearTimeout(goalBannerT); goalBannerT = setTimeout(() => { gb.hidden = true; }, 2000); } } goalBurst(f.along === 'x' ? f.x + sg * f.half : f.x, f.along === 'x' ? f.z : f.z + sg * f.half); } // #72: celebration for keeper and match goals, sign of the end crossed
function goalBurstAtEnd(f) { // the goal end the ball just crossed, read from the football snapshot (ball still at the line)
  const sn = football && football.snapshot; if (!sn || !f) return;
  const sg = f.along === 'x' ? Math.sign(sn.x - f.x) || 1 : Math.sign(sn.z - f.z) || 1;
  goalBurst(f.along === 'x' ? f.x + sg * f.half : f.x, f.along === 'x' ? f.z : f.z + sg * f.half);
}
/* #92 Kerala dusk fireflies: fixed pool of 12 tiny emissive sprites on fixed anchors along the Vembanad east bank (no RNG, no colliders, nothing stored). Kerala only, hidden in monsoon rain, and off for reduced motion, Low data and Battery saver. Each shows only within 70 m of the player. */
const FF_N = 12; let ffPool = null, ffT = 0;
function updateFireflies(dt) {
  const on = state.city === 'kerala' && state.stage === 'play' && !state.monsoon && !dustSuppressed() && worldData && worldData.groundY && player;
  if (!on) { if (ffPool) for (let i = 0; i < FF_N; i++) ffPool[i].m.visible = false; return; }
  if (!ffPool) {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 15);
    gr.addColorStop(0, 'rgba(255,250,200,1)'); gr.addColorStop(.3, 'rgba(255,196,60,.95)'); gr.addColorStop(1, 'rgba(255,140,20,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
    const map = new CanvasTexture(c), geo = new PlaneGeometry(.6, .6); ffPool = [];
    for (let i = 0; i < FF_N; i++) {
      const m = new Mesh(geo, new MeshBasicMaterial({ map, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      m.renderOrder = 3; m.frustumCulled = false; m.visible = false; scene.add(m);
      const z = 50 + i * (200 / 11); ffPool.push({ m, ax: shoreXAt(z) + LAKE.w1 - 1, az: z });
    }
  }
  ffT += dt;
  for (let i = 0; i < FF_N; i++) {
    const q = ffPool[i], x = q.ax + Math.sin(ffT * .5 + i * 1.7) * 2.2, z = q.az + Math.cos(ffT * .37 + i * 2.3) * 2.2;
    const near = Math.hypot(x - player.x, z - player.z) < 70; q.m.visible = near; if (!near) continue;
    q.m.position.set(x, Math.max(.9, worldData.groundY(x, z)) + .9 + Math.sin(ffT * .9 + i) * .45, z);
    q.m.quaternion.copy(camera.quaternion); q.m.material.opacity = .35 + .65 * (.5 + .5 * Math.sin(ffT * 1.6 + i * 1.3));
  }
}
function updateDustPuffs(dt) {
  updateGoalBurst(dt); updateNetRipple(dt);
  updateFireflies(dt);
  if (dustSuppressed()) {
    if (dustPool) { for (let i = 0; i < DUST_N; i++) { const p = dustPool[i]; p.m.visible = false; p.age = DUST_LIFE; } }
    dustLX = null; dustLZ = null;
    return;
  }
  if (!dustPool) buildDustPuffs();
  const running = !!(player && !player.vkind && !state._ride && !state.transit && !state.journey && state.stage === 'play' && player.moving && (keys['shift'] || state.runTouch) && !(player.alt > .05) && !state._swim && dustDry(player.x, player.z));
  if (running) {
    const traveled = dustLX === null ? DUST_GAP : Math.hypot(player.x - dustLX, player.z - dustLZ);
    if (traveled >= DUST_GAP) {
      dustLX = player.x; dustLZ = player.z;
      const fx = Math.sin(player.dir), fz = Math.cos(player.dir);
      dustFoot = -dustFoot;
      const sx = player.x - fx * .46 - fz * dustFoot * .18, sz = player.z - fz * .46 + fx * dustFoot * .18;
      if (dustDry(sx, sz)) {
        const p = dustPool[dustNext]; dustNext = (dustNext + 1) % DUST_N;
        p.age = 0;
        p.m.position.set(sx, worldData.groundY(sx, sz) + .07, sz);
        p.m.rotation.z = dustNext * .9;
        p.m.visible = true;
      }
    }
  } else { dustLX = null; dustLZ = null; }
  for (let i = 0; i < DUST_N; i++) {
    const p = dustPool[i];
    if (!p.m.visible) continue;
    p.age += dt;
    const k = p.age / DUST_LIFE;
    if (k >= 1) { p.m.visible = false; continue; }
    p.m.scale.setScalar(.42 + k * .36);
    p.m.material.opacity = .5 * (1 - k);
  }
}
function spawnPickup(spot, forcedType, slot, nonce) {
  /* #291 an item the server does not own is free points: it pays on collect and comes back on a timer. Only a slot from
     /players/<id>/pickups may become an item, so anything without one is refused here rather than drawn and forgotten. */
  if (slot === undefined || slot === null) { try { window.__pickupNoSlot = (window.__pickupNoSlot || 0) + 1; } catch (_) {} return null; }
  const total = ITEM_TYPES.reduce((s, t) => s + t.w, 0);
  let r = Math.random() * total, type = ITEM_TYPES[0];
  for (const t of ITEM_TYPES) { r -= t.w; if (r <= 0) { type = t; break; } }
  if (forcedType) type = forcedType;
  const model = pickupModel(type);
  model.position.set(spot.x, worldData.groundY() + 1.25, spot.z);
  scene.add(model);
  const label = makeLabel('lk-item-tag', itemLabel(type) + ' · <b>' + type.points + '</b>');
  const p = { model, label, type, x: spot.x, z: spot.z, t: rand(0, 9), alive: true, slot: slot === undefined ? null : slot, nonce: nonce || null }; /* #1412 the server's token for this slot, echoed on collect */
  pickups.push(p);
  return p;
}
/* #1666 TWO CLIENT FUNCTIONS THAT DESCRIBED A FEATURE THE PRODUCT DOES NOT HAVE, deleted rather than wired up. seedPickups and
   seedNearSpawn placed items around the spawn on the client; pickups became server-owned (#291, #1412 - the server sends the slots,
   their coordinates and a nonce the collect route will not pay without), and nothing has called either function since. They are gone
   because two owners of one fact is how the client and the server come to disagree about where an item is, and the server's answer is
   the one the collect route pays for. If you are here because the client used to seed pickups: it does not, and it must not. */
/* #1424y THE CHIP COUNTS TO THE RING, NOT TO THE CENTRE. The arrival that pays a stamp fires within 1.5 m of the landmark's base
   (gapToBase <= STAMP_RING), while the chip measured the distance to a point at the plaza centre - about six metres from that base
   in X Layer Hub. Measured with the stamp rig on a cold load: the card opened and paid 10 points while the chip still read 6 m, so
   the one number a new player is given never reached zero and the reward arrived with no visible cause. The chip now measures what
   the arrival tests, minus the ring, so it reads 0 exactly when the player can act. */
const STAMP_RING = 1.5;
function landmarkMetres(x, z) {
  const base = worldData && worldData.landmarkBase;
  if (!base) return Math.round(Math.hypot(x, z + 26)); /* no base in this world (transit, preview): the old centre estimate */
  return Math.max(0, Math.round(gapToBase(x, z, base) - STAMP_RING));
}

/* #258 a brand new player can pick something up without leaving the spot they started on: a few items on the plaza edge and along the walk in */
/* #1424y what stops a tap on Play from joining: the consent box first, then the name. Returns null when the card is complete, so the
   caller has one thing to check and the toast has one thing to name. */
function joinBlocker(adult, name) {
  if (!adult) return 'adult';
  return String(name == null ? '' : name).trim() ? null : 'name';
}

// Avatars own resources across separate builds; clones share only within one avatar.
function disposeModel(m) { disposeVehicleModel(m); }
function removePickup(p) { scene.remove(p.model); disposeVehicleModel(p.model); if (p.label && p.label.el) p.label.el.remove(); const i = pickups.indexOf(p); if (i >= 0) pickups.splice(i, 1); }
/* ---------- 118v: playable beach balls (push physics; sync via ping/poll relay) ---------- */
let balls = [];
function beachBallModel() {
  const std = (c, o) => new MeshStandardMaterial(Object.assign({ color: c, flatShading: true, roughness: .7 }, o || {})); // same idiom as pickupModel
  const g = new Group(), C = ['#e8452c', '#ffd23f', '#2f7bd9'];
  const base = new Mesh(new SphereGeometry(.5, 14, 12), std('#f4f4f4', { emissive: '#ffffff', emissiveIntensity: .15 })); base.castShadow = true; g.add(base);
  for (let i = 0; i < 3; i++) { const panel = new Mesh(new SphereGeometry(.505, 5, 12, i * 2.094, 1.05, 0, 6.283), std(C[i], { emissive: C[i], emissiveIntensity: .25 })); panel.castShadow = true; g.add(panel); }
  return g;
}
function slotSpot(sl) { return { x: sl.x, z: sl.z }; } // exact server-owned coordinates
// server decides what each pickup is worth; the client only places them. Falls back to local pickups if the server is unreachable.
let pickupSyncId = 0, pickupSetId = 0; //296 pending request ordering is separate from the last applied slot set
async function syncPickups() {
  if (!state.account || !state.account.token) { state._pickupsReady = true; return; }
  const mine = ++pickupSyncId, city = state.city, gen = state._cityGen, account=state.account;
  try {
    const r = await boundedRead('/players/' + account.playerId + '/pickups?city=' + encodeURIComponent(city));
    if (account!==state.account || mine !== pickupSyncId || city !== state.city || gen !== state._cityGen) return; // stale refresh: leave the new city's set and readiness alone
    pickupSetId = mine;
    for (const p of [...pickups]) removePickup(p);
    for (const sl of r.slots) { const t = ITEM_TYPES.find(x => x.name === sl.item); if (!t) continue;
      const spawn = () => { if (account===state.account && mine === pickupSetId && city === state.city && gen === state._cityGen) spawnPickup(slotSpot(sl), t, sl.id, sl.nonce); };
      if (Number.isFinite(sl.readyIn) && sl.readyIn > 0) setTimeout(spawn, sl.readyIn); else spawn(); //295 refresh must respect the server's remaining cooldown, not respawn an unavailable slot
    }
    state._pickupsReady = true;
    if(state._collectRecovery){state._collectRecovery=false;$('collect-recovery').hidden=true;pushToast('Collecting updated. Your login and saved points are kept.', 'collect', true);}
    return true;
  } catch { if (account===state.account && mine === pickupSyncId && city === state.city && gen === state._cityGen) state._pickupsReady = !state._collectRecovery; /* no legacy fallback while recovering an expired protocol */ return false; }
}
function respawnPickup(p) {
  const spot = worldData.itemSpots[Math.floor(Math.random() * worldData.itemSpots.length)];
  const j = state.city === 'kerala' ? 3 : 1; p.x = spot.x + rand(-j, j); p.z = spot.z + rand(-j, j);
  p.model.position.set(p.x, worldData.groundY() + 1.25, p.z);
  p.alive = true; p.popT = undefined; p.growT = 0; p.model.visible = true; p.model.scale.set(.25, .25, .25); p.label.el.style.display = 'block';
}

/* ---------- player ---------- */
/* #5 shared taxi (server flag SHARED_TAXI, off unless set): rider calls a driver, a player driving a taxi in the same city accepts, rider joins with Ride along. Free, nothing stored. */
var ST = { on: null, req: false, drvId: null, drvName: null, last: null, busy: false };
async function stApi(body) { const id = state.account.playerId; return body === undefined ? api('/players/' + id + '/taxi') : api('/players/' + id + '/taxi', { method: 'POST', body: JSON.stringify(body) }); }
async function stProbe() { if (ST.on !== null) return ST.on; if (!state.account) return false; try { const r = await stApi(); ST.on = !!(r && r.on); } catch { ST.on = false; } return ST.on; } /* #203: the server answers the probe with on:false when the feature is off, so the button stays hidden */
function lkAnnounce(text, owner) { let a = $('lk-announce'); if (!a) { a = document.createElement('div'); a.id = 'lk-announce'; a.className = 'lk-sr'; a.setAttribute('role', 'status'); a.setAttribute('aria-live', 'polite'); document.body.appendChild(a); } if (!text) { /* #202: only the thing that put a message there may clear it - the taxi poll used to wipe any other message within four seconds */ if (!owner || a.dataset.owner === owner) { if (a.textContent) a.textContent = ''; a.dataset.owner = ''; } return; } if (a.textContent !== text) { a.textContent = text; a.dataset.owner = owner || ''; } }
function stChip(text, btns) {
  /* #200 the chip used to be thrown away and rebuilt on every change, which dropped keyboard focus off its buttons at the exact moment they became useful. Update it in place instead. */
  let c = $('st-chip'); if (!text) { if (c) { const had = c.contains(document.activeElement); c.remove(); if (had) { /* #200 the chip is gone, so carry focus to where a player would continue: Ride if it is rendered, otherwise Menu */ const rb = $('btn-ride'), tgt = rb && rb.getBoundingClientRect().width > 0 ? rb : $('btn-menu'); tgt && tgt.focus({ preventScroll: true }); } } lkAnnounce('', 'chip'); return; }
  const want = btns.map(b => b[0]), key = text + '|' + want.join(',');
  if (c && c.dataset.k === key) return;
  if (!c) { c = document.createElement('div'); c.id = 'st-chip'; document.body.appendChild(c); }
  const t = c.querySelector('span'); if (t) t.textContent = text; else { const sp = document.createElement('span'); sp.textContent = text; c.insertBefore(sp, c.firstChild); }
  lkAnnounce(text, 'chip');
  const have = [...c.querySelectorAll('button')].map(b => b.textContent);
  if (have.join(',') !== want.join(',')) {
    const wasOn = c.contains(document.activeElement) ? document.activeElement.textContent : null;
    c.querySelectorAll('button').forEach(b => b.remove());
    for (const [label, fn] of btns) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = fn; c.appendChild(b); }
    if (wasOn) { const again = [...c.querySelectorAll('button')].find(b => b.textContent === wasOn); if (again) again.focus({ preventScroll: true }); }
  } else [...c.querySelectorAll('button')].forEach((b, i) => { b.onclick = btns[i][1]; });
  c.dataset.k = key;
}
async function stDone() { ST.req = false; ST.drvId = null; ST.drvName = null; stChip(null); try { await stApi({ op: 'cancel' }); } catch {} }
async function stCall() {
  if (!state.account) { refuse('Join first to call a driver.', 'taxi'); return; }
  if (!(await stProbe())) { refuse('Player taxis are not switched on yet.', 'taxi'); return; }
  try { await stApi({ op: 'request' }); } catch (e) { refuse(refusalText(e, 'Could not call a driver. Move a little and try again.'), 'taxi'); return; }
  ST.req = true; closeRideSheets(); pushToast('Calling a driver. Wait where you are.', 'taxi', true); stTick();
}
async function stTick() {
  if (ST.busy || !state.account || ST.on === false || !player) return;
  const drv = player.vkind === 'taxi';
  if (!ST.req && !drv && !ST.last) { stChip(null); return; }
  if (ST.on === null && !(await stProbe())) return;
  ST.busy = true;
  try {
    const d = await stApi();
    if (ST.req) {
      if (state._ride && state._ride === ST.drvId) { stChip(null); /* already riding: only the riding chip shows, not 'is coming' */ if (!d.mine) { ST.req = false; ST.drvId = null; rideStop(); pushToast('Ride finished.', 'taxi', true); } /* driver tapped Done: end the ride for the rider too */ }
      else if (!d.mine) { ST.req = false; ST.drvId = null; stChip(null); refuse('No driver came. Try again.', 'taxi'); }
      else if (d.mine.driver) { ST.drvId = d.mine.driver; ST.drvName = d.mine.driverName || 'Driver'; stChip(ST.drvName + ' is coming', [['Get in', () => { stChip(null); rideStart(ST.drvId, ST.drvName); }], ['Cancel', stDone]]); }
      else stChip('Waiting for a driver', [['Cancel', stDone]]);
    } else if (drv && d.assigned) { ST.last = d.assigned.rider; stChip('Pick up ' + d.assigned.name, [['Done', async () => { ST.last = null; stChip(null); try { await stApi({ op: 'done' }); } catch {} }]]); }
    else if (drv && d.open && d.open.length) { const o = d.open[0]; stChip(o.name + ' wants a ride · ' + o.m + ' m', [['Accept', async () => { try { await stApi({ op: 'accept', rider: o.rider }); ST.last = o.rider; } catch (e) { /* #1390 the route has three different answers here - the request is gone, you are not driving a taxi in this city, finish your current pickup first - and all three arrived as "That ride is gone". It was also a bare pushToast, so no refusal note: a driver whose accept was refused heard nothing at all. */ refuse(refusalText(e, 'That ride is gone.'), 'taxi'); } stTick(); }]]); }
    else { if (!d.assigned) ST.last = null; stChip(null); }
  } catch {} finally { ST.busy = false; }
}
setInterval(stTick, 4000);
function rideStop() {
  if (!state._ride) return;
  if (ST.req && ST.drvId) stDone(); state._ride = null; $('ride-chip')?.remove(); lkAnnounce('', 'chip');
  if (player) { player.group.visible = true; if (player.nameTag) player.nameTag.el.style.display = ''; }
}
function rideStart(id, name) {
  const rr = remotes.get(id);
  if (!rr || !rr.veh || FLYK.has(rr.vkind) || rr.vkind === 'boat') { refuse('They are not in a car right now.', 'ride'); return; }
  if (player.vkind) { refuse('Park your own vehicle first.', 'ride'); return; }
  if (Math.hypot(rr.group.position.x - player.x, rr.group.position.z - player.z) > 14) { refuse('Walk closer to their car first.', 'ride'); return; }
  specStop(); rideStop(); state._ride = id; state.panel = 'none'; setPanel('none');
  const c = document.createElement('div'); c.id = 'ride-chip'; c.className = 'lk-chip-live';
  const t = document.createElement('span'); t.textContent = 'Riding with ' + name; lkAnnounce('Riding with ' + name, 'chip');
  const bt = document.createElement('button'); bt.type = 'button'; bt.textContent = 'Get out'; bt.onclick = rideStop;
  c.append(t, bt); document.body.appendChild(c);
}
function specStop() {
  state._spec = null; $('spec-chip')?.remove();
}
function specStart(id, name) {
  if (!remotes.get(id)) { refuse('They are not in this city right now.', 'spec'); return; }
  specStop(); state._spec = id; closeRideSheets?.(); state.panel = 'none'; setPanel('none');
  const c = document.createElement('div'); c.id = 'spec-chip'; c.setAttribute('role', 'status');
  const t = document.createElement('span'); t.textContent = 'Watching ' + name;
  const bt = document.createElement('button'); bt.type = 'button'; bt.textContent = 'Stop'; bt.onclick = specStop;
  c.append(t, bt); document.body.appendChild(c);
}
/* #70 friends: a list kept on this device (id -> name). Online dot and city come from /api/near (seen in the last 5 minutes). No server storage. */
function friendsGet() { try { return JSON.parse(localStorage.getItem('lk.friends') || '{}') || {}; } catch { return {}; } }
function friendsSet(o) { try { localStorage.setItem('lk.friends', JSON.stringify(o)); } catch {} }
/* #1530 STARRED LIVES WITH THE PEOPLE, NOT WITH VOICE. It was drawn inside the Voice rooms panel, between the Global/Area tabs and
   the voice instructions - so the list of people you saved read as a voice feature, and a player looking for a person would not look
   there. The ruling: one place to look for a person. The Friends sheet now holds both lists, the server's above and this device's
   below, and the note under the head is what makes the difference obvious instead of hidden in another panel.
   THE ROWS KEEP REMOVE AND NOTHING ELSE: a row that was never a request gets no request button. The note stays even when the list is
   empty, because an empty Starred that says what it is beats an empty Starred that says nothing. */
async function starredRows(refresh) {
  const f = friendsGet(), ids = Object.keys(f);
  const rows = await Promise.all(ids.slice(0, 30).map(async id => { let r = null; try { r = await boundedRead('/near?id=' + encodeURIComponent(id)); } catch {} return [id, r && r.city ? r : null]; }));
  rows.sort((x, y) => (y[1] ? 1 : 0) - (x[1] ? 1 : 0));
  return rows.map(([id, r]) => {
    const row = document.createElement('div'); row.className = 'fr-row';
    const dot = document.createElement('i'); dot.className = 'fr-dot'; dot.textContent = '\u25CF'; dot.style.color = r ? '#3ddc84' : '#6b7077'; dot.setAttribute('aria-label', r ? 'online' : 'offline');
    const nm = document.createElement('span'); nm.textContent = f[id] + (r ? ' \u00B7 ' + (CITY_DEFS[r.city]?.name || r.city) : ' \u00B7 offline');
    const rm = document.createElement('button'); rm.type = 'button'; rm.className = 'lk-mini'; rm.textContent = 'Remove'; rm.setAttribute('aria-label', 'Remove ' + f[id]);
    rm.onclick = () => { const o = friendsGet(); delete o[id]; friendsSet(o); if (typeof refresh === 'function') refresh(); };
    row.append(dot, nm, rm); return row;
  });
}
/* Friend invite (session only, Option A): a code made on the server lives 10 minutes in memory. Peek shows only the inviter's name; Accept moves you next to them and uses the code up. Nothing is stored on either side. */
let _inviteLink = '';
function inviteSet(id, t) { const e = $(id); if (e) e.textContent = t; }
/* short, human error text for every invite failure path (offline, network, expired, server) */
function inviteErr(e, fallback) { if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'You are offline.'; const m = e && e.message ? String(e.message) : ''; if (!m || /failed to fetch|networkerror|load failed|abort|timeout|timed out|HTTP \d|^\d{3}/i.test(m)) return fallback || 'Network problem. Try again.'; return m.length > 80 ? (fallback || 'Something went wrong. Try again.') : m; }
let _inviteBusy = false;
function inviteBusy(on) { _inviteBusy = on; for (const id of ['invite-accept', 'invite-go']) { const b = $(id); if (b) b.disabled = on; } }
async function inviteOpen() {
  const panel = $('invite-panel'); if (!panel) return; panel.hidden = false; inviteSet('invite-code', '...'); inviteSet('invite-msg', ''); try { $('invite-close').focus({ preventScroll: true }); } catch {}
  if (!state.account?.playerId) { inviteSet('invite-code', 'Join first'); return; }
  try { const r = await api('/players/' + state.account.playerId + '/meet-invite', { method: 'POST', body: '{}' }); inviteSet('invite-code', r.code); _inviteLink = 'https://www.vagro.xyz/?invite=' + encodeURIComponent(r.code) + '&ref=' + encodeURIComponent(state.account.playerId); safeSfx(sfxInvite); } /* #519 the cue belongs to the moment the code arrives, not to the tap: the tap is answered by the panel opening */ /* #517 the link carries the inviter's id as well as the ten-minute code: the code gets a friend next to you now, the id is what the join is attributed to when they arrive later (#516 reads it) */
  catch (e) { inviteSet('invite-code', '-'); inviteSet('invite-msg', inviteErr(e, 'Could not make a code. Tap Invite to retry.')); }
}
async function inviteTeleport(r) {
  /* #1517 AN INVITE IS A JOURNEY, NOT A TELEPORT. This switched the city with `loadCity` and no server call, which is the same
     defect #1007 fixed on the travel panel: the client moved, the server did not, and the next ping was refused - so accepting an
     invite put the player in their friend's city for a moment and then had them pulled back, with the world moving under them.
     The promise of an invite is "come and find me", and the honest way to keep it is the same trip everybody else takes: book it,
     wait the journey, arrive. `beginJourney` is that path, so an invite costs the wait a trip costs and cannot outrun the gate. */
  if (r.city !== state.city) {
    const arrived = await beginJourney(r.city, (CITY_DEFS[r.city] || {}).name || r.city);
    if (!arrived) return false;
    /* the server has accepted the arrival, so the client follows it - the same two lines the travel panel uses, in the same order */
    const loaded = await loadCity(r.city);
    if (!loaded || state.city !== r.city) return false;
  }
  if (!player) return false;
  player.x = r.x + 2.5; player.z = r.z + 2; cam.target.set(player.x, 1.6, player.z);
  /* #1373 you arrive for a reason, so look at the reason. #1370 wrote that for the join link's own copy of this placement
     and missed this one, which is the copy the meet-invite accept uses - so a player who accepted an invite still landed
     beside their friend facing whatever the tab loaded with. The bearing is bearingTo's, the same one the clue view and the
     "N m that way" line use. */
  cam.yaw = bearingTo(r.x, r.z);
  return true;
}
let _inviteCode = '';
async function invitePeek(code) {
  code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length < 4) return false;
  try { const r = await boundedRead('/meet-invite?code=' + encodeURIComponent(code)); _inviteCode = code; inviteSet('invite-in-t', r.name + ' invited you'); inviteSet('invite-in-msg', ''); $('invite-incoming').hidden = false; return true; }
  catch (e) { const m = inviteErr(e, 'This invite has expired.'); inviteSet('invite-msg', m); inviteSet('invite-in-msg', m); return false; }
}
async function inviteAccept() {
  if (_inviteBusy) return; if (!_inviteCode) { inviteSet('invite-in-msg', 'This invite has expired.'); return; } inviteBusy(true); inviteSet('invite-in-msg', 'Joining...');
  try { const r = await boundedRead('/meet-invite?accept=1&code=' + encodeURIComponent(_inviteCode)); const ok = await inviteTeleport(r); if (ok) { $('invite-incoming').hidden = true; $('invite-panel').hidden = true; inviteSet('invite-msg', ''); pushToast('You joined ' + r.name + '.', 'invite', true); } else inviteSet('invite-in-msg', 'Could not reach them. Try again.'); }
  catch (e) { inviteSet('invite-in-msg', inviteErr(e, 'This invite has expired.')); }
  finally { inviteBusy(false); }
}
function inviteCloseFocus() { const p = $('invite-panel'); if (p) p.hidden = true; const t = $('btn-menu'); if (t && t.offsetParent !== null) t.focus({ preventScroll: true }); } /* #126 keyboard: Escape closes the invite card and focus goes back to the Menu button */
function inviteWire() {
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('invite-panel') && !$('invite-panel').hidden) { inviteCloseFocus(); e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  $('invite-close').onclick = inviteCloseFocus;
  $('invite-decline').onclick = () => { $('invite-incoming').hidden = true; _inviteCode = ''; };
  $('invite-accept').onclick = inviteAccept;
  $('invite-go').onclick = async () => { const v = $('invite-enter').value; inviteSet('invite-msg', ''); if (_inviteBusy) return; inviteBusy(true); const okp = await invitePeek(v); inviteBusy(false); if (!okp) { if (!$('invite-msg').textContent) inviteSet('invite-msg', 'Enter the 6 letter code.'); } else $('invite-enter').value = ''; };
  $('invite-copy').onclick = async () => { if (!_inviteLink) return; try { await navigator.clipboard.writeText(_inviteLink); inviteSet('invite-msg', 'Link copied.'); } catch { inviteSet('invite-msg', _inviteLink); } };
  $('invite-share').onclick = async () => { if (!_inviteLink) return; if (navigator.share) { try { await navigator.share({ title: 'Vagro', text: 'Join me in Vagro.', url: _inviteLink }); return; } catch (e) { if (e && e.name === 'AbortError') return; } } try { await navigator.clipboard.writeText(_inviteLink); inviteSet('invite-msg', 'Link copied.'); } catch { inviteSet('invite-msg', _inviteLink); } };
}
/* #559 an expired code is not a refusal. The link also carries &ref=<inviter id>, so a stranger who opens it a day later still
   lands in the city their friend was in, with one line saying what happened instead of an error panel. If the inviter is
   unknown, or has no city, we cannot place them - and there is no case where a clicked invite link ends in a refusal. */
async function inviteFallback() {
  let id = '';
  try { const q = new URLSearchParams(location.search); id = q.get('ref') || q.get('join') || ''; } catch { /* no url: nothing to resolve */ }
  if (!/^p_[a-z0-9]{6,40}$/i.test(id) || id === state.account?.playerId) { refuse('That invite has expired.', 'invite'); return; }
  try {
    const p = await boundedRead('/players/' + encodeURIComponent(id));
    const city = p && p.player && p.player.city;
    /* #561 only a city this build can actually load. loadCityBody releases the vehicle and clears the stage BEFORE the new
       city arrives and returns false if it does not, so calling it with a retired or unknown id leaves the player with no
       world while the toast says they are somewhere. An id that is not in CITY_DEFS is unresolved, and unresolved means
       the hub. */
    /* #562 the sentence has to be true: the city is the one in their record NOW, not one captured when the invite was made,
       so it says "last in <city>" rather than implying a fixed past spot. And a link that still reports where someone is
       months after they stopped playing is a window nobody asked for, so anyone not seen for 30 days is unresolved. */
    if (city && CITY_DEFS[city] && p.player.recent !== false) {
      /* #1517 AN EXPIRED LINK TELLS YOU WHERE THEY WERE; IT DOES NOT MOVE YOU THERE. This called `loadCity` and put the viewer in
         the inviter's city with no journey - a free city change, which is exactly what the travel gate exists to stop, and the
         next ping was refused for it. The sentence below was always true and is the whole promise of an expired link; the move
         was a second, false one. If they want that city, Travel books it like any other trip. */
      refuse('Their invite has expired. They were last in ' + ((CITY_DEFS[city] || {}).name || city) + '.', 'invite');
      return;
    }
  } catch { /* a failed lookup falls through to the hub, never to an error */ }
  refuse('That invite has expired. You are in the hub.', 'invite');
}
async function inviteFromUrl() { let c = ''; try { c = new URLSearchParams(location.search).get('invite') || ''; } catch {} if (c) { const ok = await invitePeek(c); if (!ok) { const pn = $('invite-panel'); if (pn) pn.hidden = true; await inviteFallback(); } } }
/* #76 invite link: vagro.xyz/?join=<inviter id> puts you next to the inviter if they were seen in the last 5 minutes. Any
   failure leaves the normal spawn. */
/* #1374 a join link is a handshake, not a leash. The link stays in the URL, so a page load after a successful join used to
   run this again and pull the player back to wherever their friend is now - a player who joined, walked 400 m and had their
   tab reloaded lost the walk. It was worse than the yank: it made a share link a way to cross a city without travelling,
   and the traversal is the game.
   The guard is per inviter, not per link: the same friend's link places you once, a different friend's link still works.
   The in-memory copy is the fast path within a load and sessionStorage is the copy that survives a reload - the same store
   the invite code uses, and for the same reason (it has to outlive a reload but not the tab). A lasting pref would be wrong
   here: the inviter id never changes, so a stored "joined this friend" would burn that friend's link permanently. */
let _inviteDone = '';
async function inviteJoin() {
  let id = ''; try { id = new URLSearchParams(location.search).get('join') || ''; } catch {}
  if (!/^p_[a-z0-9]{6,40}$/i.test(id) || id === state.account?.playerId) return;
  if (_inviteDone === id) return; /* already placed by this load */
  try { if (sessionStorage.getItem('vagro_joined_' + id) === '1') { _inviteDone = id; return; } } catch { /* storage blocked: the in-memory copy still covers this load */ }
  _inviteDone = id;
  try {
    const r = await boundedRead('/near?id=' + encodeURIComponent(id));
    if (!r || !r.city || !Number.isFinite(r.x) || !Number.isFinite(r.z)) { _inviteDone = ''; return; }
    /* #1373 one placement, not two: this used to repeat inviteTeleport's four lines, which is how #1370 came to turn the
       camera on this path and not on the accept path. The placement and the camera both live in inviteTeleport now. */
    if (!await inviteTeleport(r)) { _inviteDone = ''; return; }
    /* the mark is written where the fact is known - the player has been placed - not where the link was read */
    try { sessionStorage.setItem('vagro_joined_' + id, '1'); } catch { /* storage blocked: a reload will place them again, as it did before this guard */ }
    pushToast('You joined your friend here.', 'invite', true);
  } catch { _inviteDone = ''; }
}
/* #49 meet link: /play?city=<id>&at=<slug> travels to that city and points the map
   bearing at its landmark. Runs once per page load; a bad link is ignored whole
   and the game starts normally. */
/* #459 SPAWN_FRAMING moved to cities.js: the spawn probe has to know where the camera will actually rest in THIS city,
   and a copy in the page and a literal in the builder is how the probe came to clear a cylinder round the hub's camera in
   every city. */
const LABEL_ONLY_LANDMARKS = { lagosisland: 'Cathedral', bogotadowntown: 'Cathedral (Bogotá)' }; /* #394 plain nouns: neither of these is a named building I can point to a source for, so they do not wear an invented name */
const LABEL_ONLY_SHORT = { lagosisland: 'Cathedral', bogotadowntown: 'La Candelaria' }; /* #364 the compact phone chip needs a subject that fits: the full name ran 345 px wide and was clipped by the rail */ /* name pill at spawn only, see the landmark-hint code */
const MEET_LANDMARKS = {}; /* #205: filled on demand once the city data has loaded (fillMeetLandmarks), instead of reading city data at module-eval time */
function fillMeetLandmarks() { for (const id in CITY_DEFS) if (CITY_DEFS[id].landmark && LANDMARK_NAMES[id]) MEET_LANDMARKS[id] = CITY_DEFS[id].landmark; }
let _meetDone = false;
async function meetJoin() {
  if (_meetDone) return; _meetDone = true;
  await loadCities(); /* #205: the meet link matches against city landmark slugs, which arrive with the city data */
  fillMeetLandmarks();
  const link = parseMeetLink(location.search, MEET_LANDMARKS);
  if (!link) return;
  if (link.city !== state.city) await enterPlace(link.city, placeName(link.city));
  if (state.city !== link.city) return;
  if (link.at) {
    localMap.chooseTarget(link.city, MEET_SPOT); // landmark square (0,-26) is a map place: direct bearing + arrow
    pushToast('Meet at ' + LANDMARK_NAMES[link.city].replace(/ \([^)]*\)\s*$/, '') + ' — follow the bearing.', 'meet', true);
  }
}
/* #249 first run: the spire is described as where every explorer starts, so a new player starts at the edge of its stamp ring,
   a few metres out, and the first stamp lands within seconds of the world loading instead of 35 seconds of holding forward. */
/* #481 the field of view the camera aims at, in one place: the spawn solve and the per-frame ease both read it, so the distance
   the player spawns at and the fov they end up looking through cannot be solved for different numbers. */
function baseFov() { return 55; }
function firstRunSpawn(x, z) {
  try {
    if (state.city !== 'elysiumhub') return [x, z];
    const r = (worldData && worldData.landmarkArrivalR) || 0; /* #451 */
    if (!r) return [x, z];
    /* #475 the projection is one function now, shared with the spawn probe: 4 m outside the ring, the walk to it is a few
       seconds and the ring is already in view. Two copies of this is how the probe went back to testing a point nobody stands at. */
    const p = standingPoint(x, z, r + 4);
    return [p.x, p.z];
  } catch { return [x, z]; }
}
function spawnPlayer(x, z) {
  if (player) { scene.remove(player.group); disposeModel(player.group); if (player.nameTag) player.nameTag.el.remove(); }
  const group = buildAvatar(state.account ? state.account.look : null);
  group.position.set(x, worldData.groundY(), z);
  scene.add(group);
  player = { group, x, z, dir: cam.yaw, moving: false, nameTag: null }; /* #463 the spawn faces where the camera looks: dir was a hard 0, so the avatar faced +z whatever the camera did, and every city's first frame was the player looking at the lens with the city behind him */
  if (state.account) {
    const cn = countryName(state.account.district); // Dec 1: home country tag (English), any city
    player.nameTag = makeLabel('lk-nametag', esc(state.account.name) + (cn ? ' <span>(' + esc(cn) + ')</span>' : ''));
    /* #391 your own name tag never goes on screen, not even for the frame it takes the stylesheet to hide it: the label is
       created already hidden, so a player cannot catch their own name (or a made-up one) floating over their head on arrival. */
    if (player.nameTag && player.nameTag.el) player.nameTag.el.style.display = 'none';
  }
  cam.target.set(x, 1.6, z);
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- vehicles ---------- */
const FLY = { minStart: .12, minThrust: .35, taperBelow: .4, climbDrain: .045, hoverDrain: .012, fall: 3.5, refill: .06, reserve: .02 };
const VEH = { car: { speed: 15, label: 'Car', hide: true }, scooter: { speed: 10.5, label: 'Scooter', hide: false }, roadster: { speed: 20, label: 'Roadster-style car', hide: true }, supercar: { speed: 21, label: 'Wedge supercar', hide: true }, suv: { speed: 14, label: 'SUV', hide: true }, pickup: { speed: 13, label: 'Pickup truck', hide: true }, van: { speed: 12, label: 'Van', hide: true }, taxi: { speed: 13, label: 'Taxi (ride credits, no real money)', hide: true, color: '#f2c21b' }, bike: { speed: 17, label: 'Sport bike', hide: false }, bicycle: { speed: 8, label: 'Bicycle', hide: false }, boat: { speed: 9, label: 'Boat', hide: false }, flyster: { speed: 20, label: 'Sky Roadster-style (fictional)', hide: true, fly: true, color: '#22d3c5' }, plane: { speed: 24, label: 'Prop plane', hide: true, fly: true, color: '#e84a3a' }, heli: { speed: 18, label: 'Helicopter', hide: true, fly: true, color: '#f2a13a' } };
const VPHYS = { // Dec 4 arcade-car tuning (fictional): accel/brake in u/s2, drag while driving and coast drag after release in 1/s
  car: { accel: 9, brake: 16, drag: .35, coast: .8 }, suv: { accel: 8, brake: 15, drag: .35, coast: .8 },
  pickup: { accel: 8, brake: 15, drag: .35, coast: .8 }, van: { accel: 7.5, brake: 14, drag: .35, coast: .8 },
  taxi: { accel: 9, brake: 16, drag: .35, coast: .8 },
  roadster: { accel: 13, brake: 22, drag: .3, coast: .7 }, supercar: { accel: 14, brake: 24, drag: .3, coast: .7 },
  scooter: { accel: 7, brake: 12, drag: .3, coast: .8 }, bike: { accel: 11, brake: 18, drag: .3, coast: .7 },
  bicycle: { accel: 4.5, brake: 9, drag: .5, coast: 1.2 },
  boat: { accel: 3, brake: 5, drag: .25, coast: .35 } }; // boats: heavy push, long glide
const FLYK = new Set(['flyster', 'plane', 'heli']); // kinds that use the thrust-gas flight model (Dec 3: generalized from flyster-only for the prop plane + helicopter)
function buildVehicle(kind, color) {
  const g = new Group();
  const std = (c, o) => new MeshStandardMaterial(Object.assign({ color: c, flatShading: true, roughness: .6 }, o || {}));
  const add = (geo, c, f, o) => { const m = new Mesh(geo, std(c, o)); if (f) f(m); m.castShadow = true; g.add(m); return m; };
  const wheel = (x, y, z, r) => add(new CylinderGeometry(r, r, .28, 12), '#1c1c1c', m => { m.rotation.z = Math.PI / 2; m.position.set(x, y, z); });
  const GL = { roughness: .15, transparent: true, opacity: .42 };
  const cabin = (y, zf, zb, w) => { // seats + wheel visible through transparent glass
    add(new BoxGeometry(w, .5, .5), '#3a3f4a', m => m.position.set(-w * .65, y, zb));
    add(new BoxGeometry(w, .5, .5), '#3a3f4a', m => m.position.set(w * .65, y, zb));
    add(new BoxGeometry(w * 2.6, .35, .45), '#3a3f4a', m => m.position.set(0, y - .1, zb - .55));
    add(new TorusGeometry(.17, .03, 6, 10), '#15171c', m => { m.position.set(-w * .65, y + .25, zf); m.rotation.x = 1.1; });
    add(new BoxGeometry(w * 3, .18, .3), '#22262e', m => m.position.set(0, y + .05, zf + .3));
  };
  const lamp = (x, y, z, c) => add(new BoxGeometry(.4, .14, .08), '#fff7c2', m => m.position.set(x, y, z), { emissive: c || '#fff2a0', emissiveIntensity: .85 });
  const tail = (x, y, z) => add(new BoxGeometry(.4, .12, .06), '#ff3b30', m => m.position.set(x, y, z), { emissive: '#ff2a1a', emissiveIntensity: .7 });
  if (kind === 'flyster') { // fictional flying Roadster-style car: roadster body, perimeter thruster nozzles, tank behind the seat, glow underside
    const r = buildVehicle('roadster', color);
    const mk = (geo, c, f, o) => { const m = new Mesh(geo, new MeshStandardMaterial(Object.assign({ color: c, flatShading: true, roughness: .5 }, o || {}))); f(m); m.castShadow = true; r.add(m); };
    // thruster layout inspired by the public description (corner nozzles, front yaw nozzles, rear nozzles, gas tank behind the seat); fictional, no Tesla assets
    const glow = { emissive: '#4de8ff', emissiveIntensity: 1 };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      mk(new CylinderGeometry(.2, .26, .3, 8), '#2a2d34', m => m.position.set(sx * 1.0, .32, sz * 1.5));
      mk(new CylinderGeometry(.14, .14, .05, 8), '#7ff7ff', m => m.position.set(sx * 1.0, .16, sz * 1.5), glow);
    }
    for (const sx of [-1, 1]) mk(new BoxGeometry(.22, .14, .3), '#2a2d34', m => { m.position.set(sx * .55, .72, 1.95); m.rotation.y = sx * .5; });
    for (const sx of [-1, 1]) {
      mk(new CylinderGeometry(.24, .3, .5, 8), '#2a2d34', m => { m.rotation.x = Math.PI / 2; m.position.set(sx * .5, .62, -2.3); });
      mk(new CylinderGeometry(.17, .17, .05, 8), '#7ff7ff', m => { m.rotation.x = Math.PI / 2; m.position.set(sx * .5, .62, -2.58); }, glow);
    }
    mk(new CylinderGeometry(.34, .34, 1.1, 10), '#c9ced6', m => { m.rotation.z = Math.PI / 2; m.position.set(0, .98, -1.0); });
    mk(new BoxGeometry(1.4, .06, 2.6), '#7ff7ff', m => m.position.set(0, .22, 0), { emissive: '#4de8ff', emissiveIntensity: .6, transparent: true, opacity: .55 });
    return r;
  }
  if (kind === 'plane') { // Dec 3: high-wing prop plane, original stylized build (user order 12:52: "add airplane"); forward is +z (vehicle convention)
    add(new BoxGeometry(1.1, 1.0, 4.6), color, m => m.position.set(0, .95, 0)); // fuselage
    add(new CylinderGeometry(.28, .5, .8, 10), color, m => { m.rotation.x = Math.PI / 2; m.position.set(0, .95, 2.55); }); // tapered nose
    add(new BoxGeometry(1.02, .55, 1.3), '#9fd3f0', m => m.position.set(0, 1.35, 1.1), GL); // cabin glass
    add(new BoxGeometry(7.4, .14, 1.5), color, m => m.position.set(0, 1.78, .3)); // high wing
    add(new BoxGeometry(.16, .5, 1.5), color, m => m.position.set(-3.6, 1.55, .3)); // wing tips
    add(new BoxGeometry(.16, .5, 1.5), color, m => m.position.set(3.6, 1.55, .3));
    add(new BoxGeometry(.14, 1.1, .9), color, m => m.position.set(0, 1.85, -2.15)); // tail fin
    add(new BoxGeometry(2.6, .12, .9), color, m => m.position.set(0, 1.45, -2.15)); // stabilizer
    add(new BoxGeometry(.5, .16, .3), '#d8d8d8', m => m.position.set(0, 1.55, -2.6)); // tailcone light housing
    { const gear = new Group(); gear.name = 'gear'; g.add(gear); // tricycle gear: tucks away in flight
      for (const sx of [-1, 1]) for (const zz of [1.2, -1.0]) gear.attach(add(new BoxGeometry(.12, .5, .12), '#8a8f98', m => m.position.set(sx * .55, .35, zz))); // gear legs
      for (const [wx, wy, wz, wr] of [[-.55, .18, 1.2, .22], [.55, .18, 1.2, .22], [0, .16, 2.3, .18]]) gear.attach(wheel(wx, wy, wz, wr)); }
    add(new CylinderGeometry(.12, .12, .3, 8), '#2a2d34', m => { m.rotation.x = Math.PI / 2; m.position.set(0, .95, 2.9); }); // prop hub
    const prop = add(new BoxGeometry(.16, 2.2, .05), '#3a3f4a', m => m.position.set(0, .95, 3.02)); prop.name = 'prop';
    const prop2 = add(new BoxGeometry(.16, 2.2, .05), '#3a3f4a', m => { m.position.set(0, .95, 3.02); m.rotation.z = Math.PI / 2; });
    prop.attach(prop2); prop2.position.set(0, 0, 0); // cross blades spin as one
    tail(-.4, 1.5, -2.6); tail(.4, 1.5, -2.6);
    return g;
  }
  if (kind === 'heli') { // Dec 3: light helicopter, original stylized build (user order 12:52: "helicopter"); forward is +z
    add(new BoxGeometry(1.5, 1.1, 2.7), color, m => m.position.set(0, 1.0, .2)); // body
    add(new BoxGeometry(1.3, .75, 1.0), '#9fd3f0', m => m.position.set(0, 1.15, 1.35), GL); // nose glass
    add(new CylinderGeometry(.1, .2, 2.9, 8), color, m => { m.rotation.x = Math.PI / 2; m.position.set(0, 1.2, -2.3); }); // tail boom
    add(new BoxGeometry(.12, .9, .55), color, m => m.position.set(0, 1.5, -3.6)); // tail fin
    add(new BoxGeometry(1.7, .1, .4), color, m => m.position.set(0, 1.25, -3.3)); // tail stabilizer
    const tr = add(new BoxGeometry(.06, 1.1, .12), '#3a3f4a', m => m.position.set(.14, 1.5, -3.75)); tr.name = 'trotor'; // tail rotor
    add(new CylinderGeometry(.09, .11, .45, 8), '#2a2d34', m => m.position.set(0, 1.75, .2)); // mast
    const mr = new Group(); mr.name = 'rotor'; mr.position.set(0, 2.0, .2); g.add(mr); // main rotor hub
    const mk2 = (geo, c, f) => { const m = new Mesh(geo, std(c)); f(m); m.castShadow = true; mr.add(m); return m; };
    mk2(new BoxGeometry(5.8, .06, .3), '#2f333c', m => m.position.set(0, 0, 0));
    mk2(new BoxGeometry(.3, .06, 5.8), '#2f333c', m => m.position.set(0, 0, 0));
    mk2(new CylinderGeometry(.16, .16, .18, 8), '#4a4f58', m => m.position.set(0, 0, 0));
    for (const sx of [-1, 1]) { add(new BoxGeometry(.12, .12, 3.0), '#8a8f98', m => m.position.set(sx * .68, .12, .1)); for (const sz of [-.8, .9]) add(new BoxGeometry(.1, .45, .1), '#8a8f98', m => { m.position.set(sx * .68, .35, sz); m.rotation.z = sx * .25; }); } // skids + struts
    tail(-.4, 1.0, -1.25); tail(.4, 1.0, -1.25);
    return g;
  }
  if (kind === 'car') { // compact hatchback: short, upright, sloped rear glass
    add(new BoxGeometry(1.6, .6, 3.1), color, m => m.position.y = .62);
    add(new BoxGeometry(1.5, .5, 1.6), color, m => m.position.set(0, 1.12, -.2));
    add(new BoxGeometry(1.52, .38, 1.3), '#9fd3f0', m => m.position.set(0, 1.14, -.15), GL);
    add(new BoxGeometry(1.5, .45, .5), color, m => { m.position.set(0, 1.02, -1.1); m.rotation.x = -.5; });
    cabin(.95, .35, -.3, .35); lamp(-.5, .68, 1.56); lamp(.5, .68, 1.56); tail(-.55, .75, -1.57); tail(.55, .75, -1.57);
    [[-.85, .36, 1.0], [.85, .36, 1.0], [-.85, .36, -1.0], [.85, .36, -1.0]].forEach(w => wheel(w[0], w[1], w[2], .36));
  } else if (kind === 'roadster') { // open two-seater: long low hood, no roof, driver visible, light bar, swept fenders
    add(new BoxGeometry(1.85, .36, 4.1), color, m => m.position.y = .48);
    add(new BoxGeometry(1.5, .26, 1.5), color, m => { m.position.set(0, .7, 1.25); m.rotation.x = .06; });
    add(new BoxGeometry(1.7, .3, 1.0), color, m => m.position.set(0, .72, -1.5));
    add(new BoxGeometry(1.4, .3, .08), '#9fd3f0', m => { m.position.set(0, .98, .35); m.rotation.x = -.6; }, GL);
    add(new BoxGeometry(.5, .48, .45), '#2a2d34', m => m.position.set(-.4, .75, -.45));
    add(new BoxGeometry(.5, .48, .45), '#2a2d34', m => m.position.set(.4, .75, -.45));
    add(new BoxGeometry(.28, .42, .26), '#e8e2cf', m => m.position.set(-.4, 1.1, -.45));
    add(new BoxGeometry(.22, .22, .22), '#c98f6b', m => m.position.set(-.4, 1.42, -.45));
    add(new BoxGeometry(1.2, .06, .12), '#e8f6ff', m => m.position.set(0, .66, 2.04), { emissive: '#bfe8ff', emissiveIntensity: .9 });
    add(new BoxGeometry(1.7, .04, .4), '#1c1c1c', m => m.position.set(0, 1.0, -2.0));
    tail(-.7, .6, -2.06); tail(.7, .6, -2.06);
    [[-.95, .37, 1.3], [.95, .37, 1.3], [-.98, .4, -1.3], [.98, .4, -1.3]].forEach(w => wheel(w[0], w[1], w[2], w[2] > 0 ? .37 : .42));
  } else if (kind === 'supercar') { // low wedge, tilted nose, big rear wing, side intakes
    add(new BoxGeometry(1.95, .3, 4.3), color, m => m.position.y = .42);
    add(new BoxGeometry(1.8, .24, 1.7), color, m => { m.position.set(0, .56, 1.5); m.rotation.x = .22; });
    add(new BoxGeometry(1.5, .34, 1.6), '#9fd3f0', m => { m.position.set(0, .8, -.2); m.rotation.x = -.05; }, GL);
    add(new BoxGeometry(1.2, .1, 1.1), color, m => m.position.set(0, .98, -.35));
    add(new BoxGeometry(.5, .2, .9), '#15171c', m => m.position.set(-1.0, .5, -.9));
    add(new BoxGeometry(.5, .2, .9), '#15171c', m => m.position.set(1.0, .5, -.9));
    add(new BoxGeometry(2.0, .06, .55), '#15171c', m => m.position.set(0, 1.12, -2.0));
    add(new BoxGeometry(.08, .35, .3), '#15171c', m => m.position.set(-.7, .9, -1.95));
    add(new BoxGeometry(.08, .35, .3), '#15171c', m => m.position.set(.7, .9, -1.95));
    lamp(-.6, .52, 2.16, '#bfe8ff'); lamp(.6, .52, 2.16, '#bfe8ff'); tail(-.6, .62, -2.18); tail(.6, .62, -2.18);
    cabin(.68, 0, -.25, .3);
    [[-1.0, .38, 1.4], [1.0, .38, 1.4], [-1.05, .42, -1.35], [1.05, .42, -1.35]].forEach(w => wheel(w[0], w[1], w[2], w[2] > 0 ? .38 : .44));
  } else if (kind === 'taxi') {
    add(new BoxGeometry(1.75, .6, 3.8), color, m => m.position.y = .65);
    add(new BoxGeometry(1.55, .6, 1.9), color, m => m.position.set(0, 1.2, -.2));
    add(new BoxGeometry(1.58, .42, 1.6), '#9fd3f0', m => m.position.set(0, 1.22, -.2), GL); cabin(1.05, .45, -.3, .4);
    add(new BoxGeometry(.7, .2, .3), '#fff7c2', m => m.position.set(0, 1.6, -.2), { emissive: '#fff2a0', emissiveIntensity: .9 });
    add(new BoxGeometry(1.76, .12, 3.8), '#1c1c1c', m => m.position.y = .85);
    add(new BoxGeometry(.4, .2, .08), '#fff7c2', m => m.position.set(-.6, .7, 1.92), { emissive: '#fff2a0', emissiveIntensity: .8 });
    add(new BoxGeometry(.4, .2, .08), '#fff7c2', m => m.position.set(.6, .7, 1.92), { emissive: '#fff2a0', emissiveIntensity: .8 });
    [[-.9, .38, 1.2], [.9, .38, 1.2], [-.9, .38, -1.2], [.9, .38, -1.2]].forEach(w => wheel(w[0], w[1], w[2], .38));
  } else if (kind === 'bike') {
    add(new BoxGeometry(.5, .4, 1.9), color, m => m.position.y = .6);
    add(new BoxGeometry(.55, .45, .7), color, m => m.position.set(0, .95, .55));
    add(new BoxGeometry(.9, .07, .07), '#222', m => m.position.set(0, 1.2, .8));
    add(new BoxGeometry(.45, .1, .8), '#2a2a2a', m => m.position.set(0, .88, -.35));
    add(new BoxGeometry(.4, .3, .5), color, m => m.position.set(0, .9, -.95));
    wheel(0, .36, .85, .36); wheel(0, .36, -.85, .36);
    add(new BoxGeometry(.28, .2, .08), '#fff7c2', m => m.position.set(0, 1.0, 1.1), { emissive: '#fff2a0', emissiveIntensity: .9 });
  } else if (kind === 'bicycle') {
    add(new BoxGeometry(.08, .08, 1.5), color, m => m.position.y = .75);
    add(new BoxGeometry(.08, .7, .08), color, m => m.position.set(0, .7, .75));
    add(new BoxGeometry(.7, .05, .05), '#222', m => m.position.set(0, 1.1, .75));
    add(new BoxGeometry(.15, .05, .35), '#2a2a2a', m => m.position.set(0, 1.05, -.45));
    wheel(0, .4, .75, .4); wheel(0, .4, -.75, .4);
  } else if (kind === 'suv' || kind === 'van') {
    const van = kind === 'van', L = van ? 4.2 : 3.9, H = van ? 1.5 : 1.0;
    add(new BoxGeometry(1.9, .7, L), color, m => m.position.y = .8);
    add(new BoxGeometry(1.8, H * .75, van ? L - .7 : L * .62), color, m => m.position.set(0, 1.3 + (H - 1) * .3, van ? -.3 : -.5));
    add(new BoxGeometry(1.84, H * .4, van ? 1.2 : L * .5), '#9fd3f0', m => m.position.set(0, 1.45 + (H - 1) * .35, van ? .7 : -.4), GL);
    if (!van) { add(new BoxGeometry(.06, .08, L * .5), '#222', m => m.position.set(-.8, 1.95, -.4)); add(new BoxGeometry(.06, .08, L * .5), '#222', m => m.position.set(.8, 1.95, -.4)); add(new CylinderGeometry(.42, .42, .2, 10), '#1c1c1c', m => { m.rotation.x = Math.PI / 2; m.position.set(0, 1.1, -L / 2 - .12); }); }
    else { add(new BoxGeometry(.04, .8, 1.6), '#cfcab8', m => m.position.set(-.96, 1.35, -.9)); add(new BoxGeometry(1.6, .12, .12), '#e2a52b', m => m.position.set(0, 1.1, -L / 2 - .02)); }
    cabin(1.15, L * .12, -.2, .4);
    add(new BoxGeometry(.45, .2, .08), '#fff7c2', m => m.position.set(-.65, .85, L / 2 + .02), { emissive: '#fff2a0', emissiveIntensity: .8 });
    add(new BoxGeometry(.45, .2, .08), '#fff7c2', m => m.position.set(.65, .85, L / 2 + .02), { emissive: '#fff2a0', emissiveIntensity: .8 });
    [[-1, .45, L * .3], [1, .45, L * .3], [-1, .45, -L * .3], [1, .45, -L * .3]].forEach(w => wheel(w[0], w[1], w[2], .46));
  } else if (kind === 'pickup') {
    add(new BoxGeometry(1.9, .6, 4.4), color, m => m.position.y = .75);
    add(new BoxGeometry(1.8, .8, 1.5), color, m => m.position.set(0, 1.35, .7));
    add(new BoxGeometry(1.84, .4, 1.3), '#9fd3f0', m => m.position.set(0, 1.45, .75), GL); cabin(1.15, 1.1, .45, .4);
    add(new BoxGeometry(.06, .3, 1.8), '#3a3d44', m => m.position.set(-.9, 1.5, -1.25)); add(new BoxGeometry(.06, .3, 1.8), '#3a3d44', m => m.position.set(.9, 1.5, -1.25));
    add(new BoxGeometry(1.7, .35, 1.8), '#3a3d44', m => m.position.set(0, 1.18, -1.25));
    add(new BoxGeometry(.45, .2, .08), '#fff7c2', m => m.position.set(-.65, .85, 2.22), { emissive: '#fff2a0', emissiveIntensity: .8 });
    add(new BoxGeometry(.45, .2, .08), '#fff7c2', m => m.position.set(.65, .85, 2.22), { emissive: '#fff2a0', emissiveIntensity: .8 });
    [[-1, .46, 1.4], [1, .46, 1.4], [-1, .46, -1.4], [1, .46, -1.4]].forEach(w => wheel(w[0], w[1], w[2], .48));
  } else if (kind === 'boat') {
    add(new BoxGeometry(1.7, .6, 3.6), color, m => m.position.y = .2);
    add(new ConeGeometry(.85, 1.4, 4), color, m => { m.position.set(0, .2, 2.5); m.rotation.set(Math.PI / 2, Math.PI / 4, 0); });
    add(new BoxGeometry(1.2, .6, 1.2), '#f2f0e6', m => m.position.set(0, .8, -.6));
    add(new BoxGeometry(1.0, .3, .06), '#9fd3f0', m => m.position.set(0, .9, .02), { roughness: .15 });
  } else {
    add(new BoxGeometry(.5, .35, 1.7), color, m => m.position.y = .55);
    add(new BoxGeometry(.55, .5, .5), color, m => m.position.set(0, .8, .75));
    add(new BoxGeometry(.9, .08, .08), '#222', m => m.position.set(0, 1.25, .62));
    add(new BoxGeometry(.5, .12, .7), '#2a2a2a', m => m.position.set(0, .82, -.15));
    wheel(0, .33, .75, .33); wheel(0, .33, -.75, .33);
    add(new BoxGeometry(.25, .18, .08), '#fff7c2', m => m.position.set(0, .95, .98), { emissive: '#fff2a0', emissiveIntensity: .8 });
  }
  detailVehicle(g,kind);
  return g;
}
const VEH_COLORS = ['#d94b3d', '#2f7fd1', '#e8b923', '#2fa86a', '#8a4fc7'];
// Avatar, vehicle, pickup and beach-ball builders own their geometry/materials; parked models are reused until clearParked.
const TEX_SLOTS = ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap', 'bumpMap']; // envMap/lightMap excluded: scene-shared, never per-city
function disposeVehicleModel(root) {
  if (root.userData && root.userData.sharedAssets) return; // GLB kit instances share cached geometry/materials
  const geometries = new Set(), materials = new Set(), textures = new Set();
  root.traverse(o => { if(o.geometry)geometries.add(o.geometry); if(o.material)(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>materials.add(m)); });
  root.traverse(o => { if (o.isLight && o.castShadow && o.shadow && o.shadow.map) { o.shadow.map.dispose(); o.shadow.map = null; } }); // three.js never auto-frees light shadow maps
  for (const m of materials) { if (m.userData && m.userData.shared) { materials.delete(m); continue; } // material cached across city reloads (e.g. the London dial): leave it and its texture alone
    for (const s of TEX_SLOTS) if (m[s]) textures.add(m[s]); } // Dec 4: dispose generated CanvasTextures too - city hops used to leak GPU textures (Hub LED towers, sign meshes) until the phone lost its GL context
  geometries.forEach(g=>g.dispose()); materials.forEach(m=>m.dispose()); textures.forEach(t=>t.dispose());
}
function swapToGlb(holder, built, kind) {
  loadGlbVehicle(kind).then(model => { if (!model || holder.veh !== built || holder.vkind !== kind) return;
    scene.remove(built); disposeVehicleModel(built);
    model.position.copy(built.position); model.rotation.copy(built.rotation);
    holder.veh = model; scene.add(model); mountHeadlight(holder); });
}
const glbQueue = new Set(); let glbPumpT = null; // P2-7: remote GLB upgrades wait for idle time and a 160 u sight range
function deferRemoteGlb(holder, kind) { holder._glbKind = kind; glbQueue.add(holder); if (!glbPumpT) glbPumpT = setTimeout(() => { glbPumpT = null; pumpGlbQueue(); }, 1600); }
function pumpGlbQueue() {
  const run = () => {
    let n = 0;
    for (const h of [...glbQueue]) {
      if (!h.veh || h.vkind !== h._glbKind || !GLB_VEH[h.vkind]) { glbQueue.delete(h); continue; }
      if (Math.hypot(h.group.position.x - player.x, h.group.position.z - player.z) > 160) continue; // out of sight: a later idle pass retries
      if (n >= 2) break; // burst cap: at most two swaps per idle tick
      glbQueue.delete(h); n++; swapToGlb(h, h.veh, h.vkind);
    }
    if (glbQueue.size && !glbPumpT) glbPumpT = setTimeout(() => { glbPumpT = null; pumpGlbQueue(); }, 2500);
  };
  if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 3000 }); else run();
}
function setVehicle(holder, kind, seed, existingModel=null) {
  // holder: { group (avatar), veh (vehicle group or null), vkind }
  if (holder === player && holder.vkind !== kind) occRestore(); // 149: x-ray clones must not outlive the driven vehicle

  if (holder.vkind === kind && !(holder === player && holder.pk && !kind)) return;
  if (holder === player && holder.pk) releaseParked(kind);
  if (holder === player) {
    player.alt = 0;
    player._vx = player._vz = 0;
    player._px = player._pz = player._pd = undefined;
  }
  if (holder.veh) { scene.remove(holder.veh); disposeVehicleModel(holder.veh); holder.veh = null; }
  holder.vkind = kind || null;
  holder.group.visible = true;
  setRidePose(holder.group, !!(kind && VEH[kind] && !VEH[kind].hide));
  if (kind && VEH[kind]) {
    holder.veh = existingModel || buildVehicle(kind, VEH[kind].color || VEH_COLORS[Math.abs(seed | 0) % VEH_COLORS.length]);
    holder.veh.position.copy(holder.group.position); holder.veh.rotation.y = holder.group.rotation.y;
    scene.add(holder.veh);
    holder.group.visible = !VEH[kind].hide;
    if (!existingModel && GLB_VEH[kind]) { // detailed kit body replaces the placeholder when loaded
      if (holder === player) swapToGlb(holder, holder.veh, kind); // your own ride: right away
      else deferRemoteGlb(holder, kind); // remote rides: idle-time and only when near enough to see (P2-7 join payload)
    }
    mountHeadlight(holder);
  }
}
function mountHeadlight(holder) { // GTA-style night polish: a single warm beam from the player's own ride (4-wheelers only); remote rides stay unlit for perf
  if (holder !== player || !holder.veh) return;
  const kind = holder.vkind;
  if (!kind || ({ scooter: 1, bicycle: 1, boat: 1, flyster: 1, plane: 1, heli: 1 })[kind]) return;
  if (!holder.headlight) {
    const L = new SpotLight('#ffe6b3', 0, 26, .5, .55, 1.0);
    const tgt = new Object3D(); tgt.position.set(0, -.4, 9);
    L.target = tgt; holder.headlight = L; holder.headlightTgt = tgt;
  }
  holder.veh.add(holder.headlight); holder.veh.add(holder.headlightTgt);
  holder.headlight.position.set(0, .8, 1.35);
}
function syncVehicle(holder) {
  if (!holder.veh) return;
  const g = holder.group;
  holder.veh.position.set(g.position.x, g.position.y, g.position.z);
  holder.veh.rotation.y = g.rotation.y;
  const lean = holder._lean || 0; holder.veh.rotation.z = lean; g.rotation.z = lean; // bank rider and vehicle together into turns
  if (FLYK.has(holder.vkind)) { const alt = holder.alt || 0; g.position.y += alt; holder.veh.position.y = g.position.y; holder.veh.rotation.z = lean + Math.sin(performance.now() / 500) * .03 * (alt > .3 ? 1 : 0); const vv = holder._vvel || 0; holder.veh.rotation.x = Math.max(-.3, Math.min(.3, vv * .035)); } else if (holder.veh) holder.veh.rotation.x = 0; // nose follows the climb/dive, capped
  { const wt = holder._wheelAt ? (performance.now() - holder._wheelAt) / 900 : 2; const wp = (wt >= 0 && wt < 1 && holder.vkind === 'bike') ? Math.sin(wt * Math.PI) * -.5 : 0; if (holder.vkind === 'bike' && holder._wheelAt) { holder.veh.rotation.x = wp; g.rotation.x = wp; } } /* #29 wheelie pitch: nose up, back to level */
  if (holder.vkind === 'plane') { const pm = holder.veh.getObjectByName('prop'); if (pm) pm.rotation.z = performance.now() / ((holder.alt || 0) > .3 || holder.moving ? 18 : 90); const gr = holder.veh.getObjectByName('gear'); if (gr) gr.visible = (holder.alt || 0) < 2; } // prop: fast in flight, idle tick-over on the ground; gear tucks away above 2 u
  if (holder.vkind === 'heli') { const fast = (holder.alt || 0) > .3 || holder.moving; const rm = holder.veh.getObjectByName('rotor'); if (rm) rm.rotation.y = performance.now() / (fast ? 55 : 220); const tm = holder.veh.getObjectByName('trotor'); if (tm) tm.rotation.x = performance.now() / (fast ? 30 : 130); } // rotors: fast in flight, lazy idle on the ground
  if (holder.vkind === 'scooter' || holder.vkind === 'bike') g.position.y += .45;
  if (holder.vkind === 'bicycle') g.position.y += .5;
  if (holder.vkind === 'boat') { const bob = reducedMotion() ? 0 : Math.sin(performance.now() / 600) * .06, dy = (holder === player && worldData.boat && worldData.boat.dy) || 0; holder.veh.position.y = .85 + dy + bob; g.position.y = 1.15 + dy + bob; } /* #11 no boat bobbing under reduced motion; the boat sits at still-water level */
  if (holder.vkind === 'scooter' || holder.vkind === 'bike' || holder.vkind === 'bicycle') { // riding pose; bicycle pedals by distance
    const dx = g.position.x - (holder._ppx === undefined ? g.position.x : holder._ppx), dz = g.position.z - (holder._ppz === undefined ? g.position.z : holder._ppz);
    holder._ppx = g.position.x; holder._ppz = g.position.z;
    holder._ped = (holder._ped || 0) + Math.hypot(dx, dz) * 1.5;
    ridePose(g, holder.vkind, holder._ped);
  }
}
function idSeed(id) { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) | 0; return h; }
/* #20: the world edge on the land sides is backed by a sea-coloured band, so walkers stop at the edge with 'water' in view and no boat spot. Tell them where the real shore is, from the current camera. */
/* #20 on-screen wayfinding: an arrow chip that points at the water, or at the clear boulevard when a building blocks the straight line. Shown for 12 s after a failed Boat tap. Same probe as the toast. */
function shoreTarget(B) {
  const [sx, sz] = B.toWater(player.x, player.z);
  const H = worldData.harbour;
  if (!H || (H.ax !== 'z' && H.ax !== 'x')) return [sx, sz];
  const blockedAt = (x, z) => worldData.colliders.some(c => !c.off && !c.wallEast && (c.hw !== undefined ? Math.abs(x - c.x) < c.hw + .55 && Math.abs(z - c.z) < c.hd + .55 : Math.hypot(x - c.x, z - c.z) < c.r + .55));
  const clearPath = (x0, z0, x1, z1) => { const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 2)); for (let i = 1; i < n; i++) { if (blockedAt(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)) return false; } return true; };
  if (clearPath(player.x, player.z, sx, sz)) return [sx, sz];
  let best = null;
  for (const c of [-40, 0, 40]) {
    const [bx, bz] = H.ax === 'z' ? [c, player.z] : [player.x, c];
    const [tx, tz] = H.ax === 'z' ? [c, sz] : [sx, c];
    if (!clearPath(player.x, player.z, bx, bz) || !clearPath(bx, bz, tx, tz)) continue;
    const dd = Math.abs((H.ax === 'z' ? player.x : player.z) - c);
    if (!best || dd < best.dd) best = { dd, bx, bz };
  }
  if (!best) return [sx, sz];
  return best.dd > 6 ? [best.bx, best.bz] : [sx, sz]; /* walk across to the boulevard first, then along it */
}
let shoreGuideUntil = 0, shoreGuideTick = 0, shoreGuideTgt = null;
function shoreGuideShow() { shoreGuideUntil = performance.now() + 12000; shoreGuideTick = 0; }
function shoreGuideUpdate(now) {
  const el = $('shore-guide'); if (!el) return;
  const B = worldData && worldData.boat;
  if (!player || !B || now > shoreGuideUntil || state.stage !== 'play' || player.vkind === 'boat' || B.nearShore(player.x, player.z)) { if (!el.hidden) el.hidden = true; shoreGuideUntil = 0; return; }
  if (now - shoreGuideTick > 400) { shoreGuideTick = now; try { shoreGuideTgt = shoreTarget(B); } catch { shoreGuideTgt = null; } }
  if (!shoreGuideTgt) return;
  const f = camera.getWorldDirection(new Vector3()), dx = shoreGuideTgt[0] - player.x, dz = shoreGuideTgt[1] - player.z;
  const ang = Math.atan2(dx * -f.z + dz * f.x, dx * f.x + dz * f.z);
  const [sx, sz] = B.toWater(player.x, player.z), d = Math.round(Math.hypot(sx - player.x, sz - player.z));
  $('shore-guide-arrow').style.transform = 'rotate(' + ang.toFixed(2) + 'rad)';
  const t = 'Shore ' + d + ' m'; const lab = $('shore-guide-label'); if (lab.textContent !== t) lab.textContent = t;
  el.hidden = false;
}
function shoreHint(B) {
  try {
    const [sx, sz] = B.toWater(player.x, player.z), d = Math.round(Math.hypot(sx - player.x, sz - player.z));
    const v = new Vector3(sx, 1, sz), fwd = camera.getWorldDirection(new Vector3()), to = v.clone().sub(camera.position);
    const where = to.dot(fwd) < 0 ? 'behind you' : (() => { const x = v.clone().project(camera).x; return x < -.25 ? 'to your left' : x > .25 ? 'to your right' : 'straight ahead'; })();
    const base = 'Walk to the water to board a boat. The shore is ' + d + ' m ' + where + '.';
    /* Vesper via main 8-Dec: Dubai's center and east approaches to the water are walled (landmark collider at z~-19, tower at x=40/z=-7), so "straight ahead" sent walkers into a wall 74-131 m short. When the straight line is blocked, probe the boulevards and name the nearest clear one. */
    const H = worldData.harbour;
    if (!H || (H.ax !== 'z' && H.ax !== 'x')) return base;
    const blockedAt = (x, z) => worldData.colliders.some(c => !c.off && !c.wallEast && (c.hw !== undefined ? Math.abs(x - c.x) < c.hw + .55 && Math.abs(z - c.z) < c.hd + .55 : Math.hypot(x - c.x, z - c.z) < c.r + .55));
    const clearPath = (x0, z0, x1, z1) => { const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 2)); for (let i = 1; i < n; i++) { if (blockedAt(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)) return false; } return true; };
    if (clearPath(player.x, player.z, sx, sz)) return base;
    let best = null;
    for (const c of [-40, 0, 40]) {
      const [bx, bz] = H.ax === 'z' ? [c, player.z] : [player.x, c];
      const [tx, tz] = H.ax === 'z' ? [c, sz] : [sx, c];
      if (!clearPath(player.x, player.z, bx, bz) || !clearPath(bx, bz, tx, tz)) continue;
      const dd = Math.abs((H.ax === 'z' ? player.x : player.z) - c);
      if (!best || dd < best.dd) best = { c, dd };
    }
    const compass = H.ax === 'z' ? (H.sg < 0 ? 'north' : 'south') : (H.sg < 0 ? 'west' : 'east');
    if (!best) return 'Walk to the water to board a boat. The shore is ' + d + ' m ' + compass + '. The direct path is blocked - back up and follow a side road.';
    const road = best.c === 0 ? 'the center road' : H.ax === 'z' ? (best.c < 0 ? 'the west boulevard' : 'the east boulevard') : (best.c < 0 ? 'the north boulevard' : 'the south boulevard');
    return 'Walk to the water to board a boat. The shore is ' + d + ' m ' + compass + '. Straight ahead is blocked - take ' + road + '.';
  } catch { return 'Walk to the water to board a boat.'; }
}
function toggleRide(kind) {
  if (!player || state.transit) return; // 150: the route vehicle is the crossing
  if ((player.alt || 0) > .3) { refuse('Land first.', 'fly'); return; }
  if (state.taxi) {if(['drive','stopped'].includes(state.taxi.phase)){if(!endTaxiRide())return;}else cancelTaxi();}
  const next = player.vkind === kind ? null : kind;
  if(!next&&kind!=='boat'){if(parkCurrentVehicle()){closeRideSheets();ping();}return;}
  if(next&&next!=='boat'&&!player.vkind){const nearby=nearestParked();if(nearby?.kind===next){enterParked();closeRideSheets();return;}}
  if(next&&next!=='boat'&&parked.filter(p=>p.localDrop).length>=12){pushToast('There are 12 vehicles parked on this page. Get into one nearby instead.','park',true);return;}
  const B = worldData.boat;
  if (next === 'boat') {
    if (!B) { pushToast('Boats are in coastal, river and canal cities. Try New York, London, Amsterdam or Paris.'); return; }
    if (!B.nearShore(player.x, player.z)) { pushToast(shoreHint(B)); shoreGuideShow(); return; }
    [player.x, player.z] = B.toWater(player.x, player.z);
  } else if (player.vkind === 'boat') {
    if (!B || !B.nearShore(player.x, player.z)) { pushToast('Sail back to the shore to get off.'); return; }
    [player.x, player.z] = B.toLand(player.x, player.z);
  }
  if (next && next !== 'boat' && worldData.inSwim && worldData.inSwim(player.x, player.z)) { refuse('Climb out of the water first.'); return; } // 118t: no mounting vehicles while swimming (pool or sea)
  if(next&&next!=='boat'&&player.veh&&player.vkind!=='boat'&&!parkCurrentVehicle())return;
  setVehicle(player, next, idSeed(state.account ? state.account.playerId : 'x')); sfxMount(!!next); /* #198 batch 4 */
  document.querySelectorAll('#ride-menu [data-veh]').forEach(b => b.classList.toggle('is-on', b.dataset.veh === next)); $('btn-ride').classList.toggle('is-on', !!next); closeRideSheets();
  pushToast(next ? VEH[next].label + ' on. Tap it again to get off.' : 'On foot', null, true);
  ping();
}


let rideSheetVersion=0;
function closeRideSheets(){rideSheetVersion++;for(const id of ['ride-menu','taxi-panel'])$(id)?.classList.remove('open');document.body.classList.remove('lk-ride-open');$('btn-ride')?.setAttribute('aria-expanded','false');}
function openRideSheet(id){closeRideSheets();$(id).classList.add('open');document.body.classList.add('lk-ride-open');$('btn-ride').setAttribute('aria-expanded','true');state._resetInput?.();}

/* ---------- in-game taxi service (free, no fares, local visuals) ---------- */
function taxiPlaces() {
  const ps = (worldData.places || []).filter(p => p.name && p.name !== 'Pool' && !/^Harbour/.test(p.name));
  // Generated quarters can share a name. Compass labels distinguish stops without inventing local names.
  const counts = new Map(); for (const p of ps) counts.set(p.name, (counts.get(p.name) || 0) + 1);
  const sector = p => (p.z < 0 ? 'north' : 'south') + (p.x < 0 ? 'west' : 'east');
  return ps.map(p => ({ name: p.name, taxiLabel: p.name.replace(/ \(.*$/, '') + (counts.get(p.name) > 1 ? ' (' + sector(p) + ')' : ''), x: p.x, z: p.z, r: p.r || 0, d: Math.hypot(p.x - player.x, p.z - player.z) })).sort((u, v) => u.d - v.d);
}
function openTaxiPanel() {
  if (state.journey) return;
  closeRideSheets();
  if (!player) return;
  if ((player.alt || 0) > .3) { refuse('Land first.', 'fly'); return; }
  if (state.taxi) {if(['drive','stopped'].includes(state.taxi.phase))endTaxiRide();else cancelTaxi('Taxi cancelled.', 'info');return;}
  if (player.vkind === 'boat') { refuse('Come ashore first, taxis do not sail.', 'taxi'); return; }
  if (worldData.inPool && worldData.inPool(player.x, player.z)) { refuse('Climb out of the pool first.', 'taxi'); return; }
  const ps = taxiPlaces();
  if (!ps.length) { refuse('No taxi stops here yet.', 'taxi'); return; }
  const box = $('taxi-panel'),sourceWorld=worldData;box.replaceChildren();
  const title=document.createElement('div');title.className='lk-sub';title.textContent='Free taxi to...';
  stProbe().then(on=>{ if (on && box.isConnected && title.isConnected && !$('st-call')) { const sb=document.createElement('button'); sb.type='button'; sb.id='st-call'; sb.className='lk-ridebtn'; sb.textContent='Call a player driver'; sb.onclick=stCall; title.after(sb); } });
  const search=document.createElement('input');search.type='search';search.placeholder='Search all destinations';search.setAttribute('aria-label','Search taxi destinations');search.className='lk-taxisearch';
  const status=document.createElement('div');status.className='lk-sub';status.setAttribute('aria-live','polite');
  const list=document.createElement('div');list.className='lk-taxidestinations';
  const more=document.createElement('button');more.type='button';more.className='lk-ridebtn';more.textContent='Show more destinations';
  const c=document.createElement('button');c.type='button';c.className='lk-ridebtn';c.textContent='Cancel';c.onclick=closeRideSheets;
  box.append(title,search,status,list,more,c);
  $('btn-ride').setAttribute('aria-expanded','true');
  let limit=8,renderVersion=0;const drops=new Map(),bay0=taxiPickupBay();
  function renderStops(){
   if(worldData!==sourceWorld){closeRideSheets();return;}
   const version=++renderVersion,sheet=rideSheetVersion;
   const current=()=>version===renderVersion&&sheet===rideSheetVersion&&worldData===sourceWorld&&box.classList.contains('open');
   const q=search.value.trim().toLocaleLowerCase(),matches=ps.filter(p=>p.taxiLabel.toLocaleLowerCase().includes(q)),shown=matches.slice(0,limit);list.replaceChildren();
   const summary=matches.length?'Showing '+shown.length+' of '+matches.length+' destinations'+(q?' matching your search':', nearest first')+'.':'No destinations match. Try another name.';
   const pending=[];
   function update(p,b,drop){b.textContent=p.taxiLabel+' · '+Math.round(p.d)+' m from you'+(!drop?' · no road route':drop.walk>6?' · taxi drops ~'+drop.walk+' m from the stop':'');b.disabled=!drop;}
   for(const p of shown){
    const b=document.createElement('button');b.type='button';b.className='lk-ridebtn';
    if(drops.has(p))update(p,b,drops.get(p));else{b.disabled=true;b.textContent=p.taxiLabel+' · checking road route...';pending.push([p,b]);}
    b.onclick=()=>{if(!current()||b.disabled)return;closeRideSheets();startTaxi(p);};list.append(b);
   }
   status.textContent=summary+(pending.length?' Checking road routes...':'');more.hidden=shown.length>=matches.length;
   // Paint the sheet and let input/cancel run between route checks instead of blocking on all eight stops.
   function next(){requestAnimationFrame(()=>setTimeout(()=>{
    if(!current())return;
    const entry=pending.shift();if(!entry){status.textContent=summary;return;}
    const[p,b]=entry,drop=bay0?taxiDropoff(p.x,p.z,p.r||0,bay0.x,bay0.z):null;
    drops.set(p,drop);update(p,b,drop);
    if(pending.length)next();else status.textContent=summary;
   },0));}
   if(pending.length)next();
  }
  search.oninput=()=>{limit=8;renderStops();};
  more.onclick=()=>{limit+=8;renderStops();};
  openRideSheet('taxi-panel');renderStops();
}
function startTaxi(p) {
  state._taxiFrom={x:player.x,z:player.z}; /* #32 fare distance */
  const bay = taxiPickupBay(); // the cab only uses the road network - pickup happens at a legal roadside bay
  if (!bay) { refuse('No clear roadside pickup here. Step closer to a road and try again.', 'taxi'); return; }
  const drop = taxiDropoff(p.x, p.z, p.r || 0, bay.x, bay.z); // reachability is bay->curb: the player walks to the bay, the cab drives the roads
  if (!drop) { refuse('No clear road for a taxi to ' + p.name.replace(/ \(.*$/, '') + ' right now. Try walking or another stop.', 'taxi'); return; }
  const horiz = bay.ax ? bay.ax === 'z' : (bay.z === 0 || bay.z === 40 || Math.abs(Math.abs(bay.z) - 78) < .01);
  const approach=chooseTaxiApproach(bay,horiz,(x,z,m)=>worldData.roadAsphalt(x,z,m),taxiBlockedAt,(x0,z0,x1,z1)=>taxiClearLine(x0,z0,x1,z1,2.4));
  const {x:ax,z:az,heading}=approach;
  // Only replace the current ride after a valid pickup and destination have been planned.
  if(player.veh&&player.vkind!=='boat'&&!state.taxi&&!parkCurrentVehicle())return;
  if(state.taxi)cancelTaxi(); // one successful hail owns one cab
  if (player.vkind) setVehicle(player, null, 0);
  document.querySelectorAll('#ride-menu [data-veh]').forEach(b => b.classList.remove('is-on'));
  const car = buildVehicle('taxi', VEH.taxi.color);
  car.position.set(ax, worldData.groundY(), az); car.rotation.y = heading; scene.add(car);
  state.taxi = { phase: 'arrive', bay, target: p, drop, car, stuckT: 0, lastD: 1e9 };taxiControl();
  pushToast(bay.walk > 8 ? 'Taxi coming to the roadside ~' + bay.walk + ' m from you. Meet it there - free, no fare.' : 'Taxi on the way to you. Free, no fare.', 'taxi', true);
  sfxTaxi('hail'); /* #198 batch 5 */
}
function taxiControl(){const b=$('btn-endtaxi'),t=state.taxi;b.hidden=!t;b.textContent=t&&t.phase==='stopped'?'Try exit':t&&t.phase==='drive'?'End ride':'Cancel taxi';b.setAttribute('aria-label',t&&t.phase==='stopped'?'Try exiting the stopped taxi':t&&t.phase==='drive'?'End taxi ride here':'Cancel taxi pickup');}
function taxiPlanDistance(t) {
 if(!t?.route?.length)return null;
 let d=Math.hypot(t.route[0][0]-player.x,t.route[0][1]-player.z);
 for(let i=1;i<t.route.length;i++)d+=Math.hypot(t.route[i][0]-t.route[i-1][0],t.route[i][1]-t.route[i-1][1]);
 return Math.ceil(d/10)*10;
}
let taxiStatusEl=null,taxiStatusKey='';
function taxiStatus(){
 const t=state.taxi;
 if(!t){if(taxiStatusEl)taxiStatusEl.hidden=true;taxiStatusKey='';return;}
 if(!taxiStatusEl){taxiStatusEl=document.createElement('section');taxiStatusEl.id='taxi-status';taxiStatusEl.setAttribute('aria-label','Current free game taxi');const label=document.createElement('span'),note=document.createElement('small'),map=document.createElement('button');map.type='button';map.onclick=()=>{if(state.taxi)setPanel('localmap');};const resume=document.createElement('button');resume.type='button';resume.textContent='Continue ride';resume.onclick=()=>{if(state.taxi?.phase==='stopped'){const t=state.taxi;if(t.finish?.arrival){t.target={x:t.bay.x,z:t.bay.z,name:'Pickup roadside',taxiLabel:'Pickup roadside'};t.drop={x:t.bay.x,z:t.bay.z,walk:0};}t.phase='drive';t.finish=null;t.route=null;t.bx=player.x;t.bz=player.z;for(const k of ['stuckT','driveT','totalT','progT','blockedN','avoidI','avoid','marginI'])t[k]=0;t.progD=null;t.rerouted=false;t.crawl=false;state._resetInput?.();taxiControl();taxiStatus();}};taxiStatusEl.append(label,note,map,resume);document.body.append(taxiStatusEl);}
 const name=t.target.taxiLabel||t.target.name.replace(/ \(.*$/,''),distance=t.bay?Math.round(Math.hypot(t.bay.x-player.x,t.bay.z-player.z)):0;
 const plan=t.phase==='drive'?taxiPlanDistance(t):null,walk=t.drop?.walk||0;
 const remaining=Math.max(0,Math.ceil(120-(t.waitT||0))),key=JSON.stringify([t.phase,name,distance,remaining,plan,walk]);
 taxiStatusEl.hidden=false;if(key===taxiStatusKey)return;taxiStatusKey=key;
 const canReturn=!t.finish?.arrival||Math.hypot(t.bay.x-player.x,t.bay.z-player.z)>8;
 taxiStatusEl.children[3].hidden=t.phase!=='stopped'||!canReturn;taxiStatusEl.children[3].textContent=t.finish?.arrival?'Return to pickup':'Continue ride';
 taxiStatusEl.children[0].textContent=t.phase==='stopped'?'Taxi stopped':t.phase==='arrive'?'Taxi coming for '+name:t.phase==='wait'?'Taxi waiting · '+remaining+' s left':'Riding to '+name;
 taxiStatusEl.children[1].textContent=t.phase==='stopped'?(t.finish?.arrival?(canReturn?'At the destination, but no clear exit here. Try exit again, or return to the pickup roadside.':'No clear exit here at the pickup roadside. Try exit again when the way is clear, or use Travel to leave.'):'No clear exit here. Try exit again, or continue to open ground.'):t.phase==='drive'?(plan===null?'Planning road route':('~'+plan+' game units on current plan'))+(walk>6?' · then ~'+walk+' on foot':'')+' · Free ride · End ride stops here':distance+' game units to pickup, direct · '+(t.phase==='wait'?'walk to the cab to board':'meet the cab at the roadside');
 taxiStatusEl.children[2].hidden=false;taxiStatusEl.children[2].textContent=['drive','stopped'].includes(t.phase)?'Ride map':'Pickup map';
}
function disposeTaxiCar(car) {
  scene.remove(car); disposeVehicleModel(car);
}
function cancelTaxi(msg, kind) {
  const t = state.taxi; if (!t) return;
  if (t.car) { disposeTaxiCar(t.car); t.car = null; }
  state.taxi = null;taxiControl();taxiStatus();
  if (player.vkind === 'taxi') setVehicle(player, null, 0);
  $('btn-ride').classList.remove('is-on');
  /* #1351 every ride failure in the game ends here, and the message arrives as a variable, so no scan of literal text could
     see any of them. One line and the whole family speaks, in the one refusal note: the player asked for a ride and there is
     no ride. */
  /* #1354 the message this carries is not always bad news. #1351 wired every one of them to the refusal note, so arriving at
     your destination, or being dropped off near it, sounded like being turned down - the same mistake as #1350 in the other
     direction: the cue followed the place the line was printed rather than what happened. Arrivals already ring the door chime
     (sfxTaxi('end')), so they are information and say so at the call site. */
  /* #1357 the default is "heard", not "silent", and that is a bet on the next call site: most of the ways a ride ends are
     failures, so an unlabelled message is assumed to be one. A future cancelTaxi(someSuccessMessage) with no kind would play
     the door-shut note - the exact bug #1354 fixed. Pass 'info' on anything that is not bad news. */
  if (msg) { if (kind === 'info') pushToast(msg, 'taxi'); else refuse(msg, 'taxi'); }
}
// Every occupied ride ending uses a clear pedestrian exit, including automatic arrivals.
function finishTaxiRide(msg,arrival=false,kind){
 const t=state.taxi;if(!['drive','stopped'].includes(t?.phase))return false;
 const exit=vehicleExitPoint();
 if(!exit){t.finish={msg,arrival};t.phase='stopped';state._resetInput?.();taxiControl();taxiStatus();refuse('Taxi stopped. No clear place to get out here.','taxi');return false;}
 cancelTaxi(msg, kind || (arrival ? 'info' : 'refusal'));player.x=exit.x;player.z=exit.z;state._resetInput?.(); sfxTaxi('end'); /* #198 batch 5 */ /* #1354 an arrival is not a refusal */
 if(arrival&&t.drop?.walk>6)localMap.chooseTaxiArrival(state.city,t.target);
 if(arrival&&state._taxiFrom){/* #1399 the toast is a fare receipt, not a ledger. Decision (main, 7:55am): the balance keeps
   accumulating in lk.ride.credits and is NOT shown, because there is nowhere to read it and a number on screen with no
   home is decoration; a menu row for credits that buy nothing was the alternative and it was refused. What the player
   reads is what the ride cost, which is true and useful. Reopen this only if the economy proposal is answered: at that
   point the balance gets a home, and the receipt becomes a receipt plus a balance. */ const fare=Math.max(1,Math.round(Math.hypot(player.x-state._taxiFrom.x,player.z-state._taxiFrom.z)/40));let tot=0;try{tot=(+localStorage.getItem('lk.ride.credits')||0)+fare;localStorage.setItem('lk.ride.credits',String(tot));}catch{}pushToast('Ride cost '+fare+' ride credit'+(fare===1?'':'s')+' \u00b7 free, separate from season points','taxi') /* #1371 the number after "Rides so far" was the sum of every fare, not a count of rides: a player with three rides read "Rides so far: 37" and had no way to tell that was a balance rather than a tally. The line says what the number is. */;}
 return true;
}
function endTaxiRide(){const f=state.taxi?.finish;const m=f?.msg||'Taxi ride ended here.';return finishTaxiRide(m,!!f?.arrival,'info');} /* #1354 the player ending a ride is not a refusal */
/* taxi waypoint routing: A* over a coarse occupancy grid so rides do not get stuck on buildings */
function taxiBlockedAt(x, z, m) {
  if (worldData.plaza && Math.hypot(x - worldData.plaza.x, z - worldData.plaza.z) < worldData.plaza.r + m) return true; // the landmark plaza is for walking: taxis detour, never cut across
  if (poolRectHit(x, z, Math.max(m, 2.19))) return true; // taxi corner sweep 2.19 (hx 1.04, hz 1.93): no heading can overhang water
  if (onStageRect(x, z, m)) return true;
  const [cx, cz] = worldData.clamp(x, z); if (Math.abs(cx - x) > .01 || Math.abs(cz - z) > .01) return true;
  for (const c of worldData.colliders) { if (c.off || c.wallEast) continue;
    if (c.hw) { if (Math.abs(x - c.x) < c.hw + m && Math.abs(z - c.z) < c.hd + m) return true; continue; } // box footprint, same axes as physics pushout
    if (Math.hypot(x - c.x, z - c.z) < c.r + m) return true; }
  return false;
}
function taxiClearLine(x0, z0, x1, z1, m) {
  if (taxiBlockedAt(x0,z0,m) || taxiBlockedAt(x1,z1,m)) return false;
  // Continuous expanded footprints: free cell centres alone can miss a thin obstacle between them.
  for (const c of worldData.colliders) {
    if(c.off||c.wallEast)continue;
    if(c.hw!==undefined){
      let lo=0,hi=1;const bounds=[[x0,x1-x0,c.x-c.hw-m,c.x+c.hw+m],[z0,z1-z0,c.z-c.hd-m,c.z+c.hd+m]];
      let hit=true;for(const[p,d,min,max]of bounds){if(Math.abs(d)<1e-12){if(p<min||p>max){hit=false;break;}}else{let a=(min-p)/d,b=(max-p)/d;if(a>b)[a,b]=[b,a];lo=Math.max(lo,a);hi=Math.min(hi,b);if(lo>hi){hit=false;break;}}}if(hit)return false;
    }else if(Number.isFinite(c.r)){
      const dx=x1-x0,dz=z1-z0,l=dx*dx+dz*dz,t=l?clamp(((c.x-x0)*dx+(c.z-z0)*dz)/l,0,1):0;
      if(Math.hypot(x0+t*dx-c.x,z0+t*dz-c.z)<=c.r+m)return false;
    }
  }
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d/.25));
  for (let i = 1; i < n; i++) { const t = i / n; if (taxiBlockedAt(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, m)) return false; }
  return true;
}
const TAXI_MARGINS = [2.2, 1.6, 1.45]; // cleanest-first; bottom stays above the 1.35 vehicle body margin
/* curbside drop-off: a named stop is the PLACE; the taxi stops at the nearest point that has a
   clear full footprint (>= taxi corner sweep 2.19 + epsilon) AND is reachable at the cleanest
   route margin, and the player walks the rest. The car never enters dense plaza furniture. */
function taxiClearanceAt(x, z) {
  let cl = 6;
  for (const c of worldData.colliders) { if (c.off || c.wallEast) continue; const d = Math.hypot(x - c.x, z - c.z) - c.r; if (d < cl) cl = d; }
  return cl;
}
function invalidateTaxiNavigation(){if(!worldData)return;delete worldData._taxiG;delete worldData._curbs;if(state.taxi?.phase==='drive')state.taxi.route=null;}
function taxiGrid(margin) {
  const cache = worldData._taxiG || (worldData._taxiG = {});
  return cache[margin] || (cache[margin] = (() => {
    const CS = 2;
    const minX = worldData.clamp(-1e9, 0)[0], maxX = worldData.clamp(1e9, 0)[0];
    const minZ = worldData.clamp(0, -1e9)[1], maxZ = worldData.clamp(0, 1e9)[1];
    const w = Math.max(2, Math.ceil((maxX - minX) / CS)), h = Math.max(2, Math.ceil((maxZ - minZ) / CS));
    const blocked = new Uint8Array(w * h), road = new Uint8Array(w * h);
    for (let gz = 0; gz < h; gz++) for (let gx = 0; gx < w; gx++) {
      const cx = minX + (gx + .5) * CS, cz = minZ + (gz + .5) * CS;
      if (taxiBlockedAt(cx, cz, margin)) blocked[gz * w + gx] = 1;
      if (worldData.roadAsphalt && worldData.roadAsphalt(cx, cz, -1.4)) road[gz * w + gx] = 1; else blocked[gz * w + gx] = 1; // HARD RULE: the cab occupies asphalt only - fields/plazas are ineligible, not merely expensive
    }
    return { minX, minZ, w, h, blocked, road, CS };
  })());
}
function taxiCellOf(G, x, z) { return [Math.min(G.w - 1, Math.max(0, Math.floor((x - G.minX) / G.CS))), Math.min(G.h - 1, Math.max(0, Math.floor((z - G.minZ) / G.CS)))]; }
function taxiFree(G, gx, gz) { return gx >= 0 && gz >= 0 && gx < G.w && gz < G.h && !G.blocked[gz * G.w + gx]; }
function taxiNearestFree(G, gx, gz) { if (taxiFree(G, gx, gz)) return [gx, gz];
  for (let r = 1; r < 12; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dz)) === r && taxiFree(G, gx + dx, gz + dz)) return [gx + dx, gz + dz]; }
  return null; }
function taxiCurbPoints() { // legal taxi stops: road centre-line points with a clear whole-car footprint, cached per city
  if (worldData._curbs) return worldData._curbs;
  const pts = [];
  if (worldData.roadAsphalt && worldData.roads) {
    const minX = worldData.clamp(-1e9, 0)[0] + 2, maxX = worldData.clamp(1e9, 0)[0] - 2;
    const minZ = worldData.clamp(0, -1e9)[1] + 2, maxZ = worldData.clamp(0, 1e9)[1] - 2;
    for (const rd of worldData.roads) {
      if (rd.pts) { // 176: real-network cities (Prague) carry road polylines, not axis segments - sample along the arc, same legal-stop tests; ax follows the dominant axis for the bay-orientation heuristic
        for (let i = 0; i + 1 < rd.pts.length; i++) { const [x1, z1] = rd.pts[i], [x2, z2] = rd.pts[i + 1]; const L = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.ceil(L / 2));
          for (let k = 0; k <= n; k++) { const x = x1 + (x2 - x1) * k / n, z = z1 + (z2 - z1) * k / n; if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
            if (worldData.roadAsphalt(x, z, -1.4) && !taxiBlockedAt(x, z, 2.4)) pts.push([x, z, Math.abs(x2 - x1) > Math.abs(z2 - z1) ? 'z' : 'x']); } }
        continue;
      }
      const lo = Math.max(rd.from, rd.ax === 'z' ? minX : minZ), hi = Math.min(rd.to, rd.ax === 'z' ? maxX : maxZ);
      for (let t = lo; t <= hi; t += 2) { const x = rd.ax === 'z' ? t : rd.c, z = rd.ax === 'z' ? rd.c : t;
        if (worldData.roadAsphalt(x, z, -1.4) && !taxiBlockedAt(x, z, 2.4)) pts.push([x, z, rd.ax]); }
    }
  }
  return worldData._curbs = pts;
}
function taxiPickupBay() { // where the taxi legally waits for THIS hail: nearest clear roadside point to the player
  let best = null, bd = 1e18;
  for (const [x, z, ax] of taxiCurbPoints()) { if(taxiBlockedAt(x,z,2.4)||!worldData.roadAsphalt?.(x,z,-1.4))continue; const d = Math.hypot(x - player.x, z - player.z); if (d < bd) { bd = d; best = { x, z, ax }; } }
  return best ? { x: best.x, z: best.z, ax: best.ax, walk: Math.round(bd) } : null;
}
const TAXI_DIRS=[[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,Math.SQRT2],[1,-1,Math.SQRT2],[-1,1,Math.SQRT2],[-1,-1,Math.SQRT2]];
function taxiEdgeClear(G,cx,cz,di,margin){
  const[dx,dz,cost]=TAXI_DIRS[di],nx=cx+dx,nz=cz+dz;
  if(!taxiFree(G,nx,nz)||dx&&dz&&(!taxiFree(G,cx+dx,cz)||!taxiFree(G,cx,cz+dz)))return false;
  const edges=G.edges||(G.edges=new Uint8Array(G.w*G.h*8)),key=(cz*G.w+cx)*8+di;
  if(!edges[key]){
    const x=G.minX+(cx+.5)*G.CS,z=G.minZ+(cz+.5)*G.CS;
    let clear=taxiClearLine(x,z,x+dx*G.CS,z+dz*G.CS,margin);const n=Math.ceil(G.CS*cost/.25);
    for(let k=1;clear&&k<n;k++)if(worldData.roadAsphalt&&!worldData.roadAsphalt(x+dx*G.CS*k/n,z+dz*G.CS*k/n,-1.4))clear=false;
    edges[key]=clear?1:2;edges[(nz*G.w+nx)*8+(di<4?di^1:di^3)]=edges[key];
  }
  return edges[key]===1;
}
function taxiReachable(G,start,margin){
  // Cache just the latest pickup component, bounded to one grid-sized bitmap per margin.
  const key=start[1]*G.w+start[0];if(G.reachable&&G.reachable[key])return G.reachable;
  const seen=new Uint8Array(G.w*G.h),queue=new Int32Array(G.w*G.h);let head=0,tail=1;queue[0]=key;seen[key]=1;
  while(head<tail){const p=queue[head++],x=p%G.w,z=Math.floor(p/G.w);for(let di=0;di<8;di++){const[dx,dz]=TAXI_DIRS[di],nx=x+dx,nz=z+dz;if(nx<0||nz<0||nx>=G.w||nz>=G.h)continue;const q=nz*G.w+nx;if(!seen[q]&&taxiEdgeClear(G,x,z,di,margin)){seen[q]=1;queue[tail++]=q;}}}
  G.reachable=seen;return seen;
}
function taxiDropoff(tx, tz, r, fromX, fromZ) {
  // curbside drop-off: the taxi stops ON the road network at the clear point nearest the stop;
  // the last walk from curb to the stop is disclosed in the panel and on arrival
  const margin=TAXI_MARGINS[0],G=taxiGrid(margin),cell=taxiCellOf(G,fromX,fromZ),start=taxiNearestFree(G,...cell);
  if(!start)return null;
  const connected=taxiReachable(G,start,margin);
  const cands = taxiCurbPoints().map(([x, z]) => ({ x, z, d: Math.hypot(x - tx, z - tz) })).sort((u, v) => u.d - v.d);
  for (const c of cands) {
    if(taxiBlockedAt(c.x,c.z,2.4)||!worldData.roadAsphalt?.(c.x,c.z,-1.4))continue;
    const cell=taxiCellOf(G,c.x,c.z),free=taxiNearestFree(G,...cell);
    if(!free||!connected[free[1]*G.w+free[0]])continue;
    if(taxiRoute(fromX,fromZ,c.x,c.z,margin,5))return {x:c.x,z:c.z,walk:Math.round(c.d)};
  }
  return null; // no reachable curbside on asphalt: the ride is declined honestly
}
function taxiRoute(fx, fz, tx, tz, margin, arriveR) {
  margin = margin || TAXI_MARGINS[0];
  const G = taxiGrid(margin);
  const s0 = taxiCellOf(G, fx, fz), g0 = taxiCellOf(G, tx, tz);
  const S = taxiNearestFree(G, s0[0], s0[1]);
  if(!S)return null;
  const reachable=taxiReachable(G,S,margin);
  // goal: any free cell inside the arrival ring counts (large stops can have a blocked center);
  // pick the ring candidate nearest the start, fall back to nearest free cell to the center
  let T = null, goalPt = null;
  if (arriveR) {
    const rr = Math.max(4, arriveR - 2);
    let best = 1e18;
    for (let a = 0; a < 24; a++) {
      const px = tx + Math.sin(a / 24 * 2 * Math.PI) * rr, pz = tz + Math.cos(a / 24 * 2 * Math.PI) * rr;
      // The exact ring point is appended to the route, not its snapped grid centre.
      // A free cell can straddle an asphalt edge: reject that off-road terminal point.
      if (taxiBlockedAt(px, pz, margin) || (worldData.roadAsphalt && !worldData.roadAsphalt(px, pz, -1.4))) continue;
      const [gx, gz] = taxiCellOf(G, px, pz);
      if (taxiFree(G, gx, gz) && reachable[gz*G.w+gx]) { const dd = Math.hypot(px - fx, pz - fz); if (dd < best) { best = dd; T = [gx, gz]; goalPt = [px, pz]; } }
    }
  }
  if (!T) {
    // Same bounded goal search as nearest-free, but do not select a different island.
    for(let r=0;r<12&&!T;r++)for(let dz=-r;dz<=r&&!T;dz++)for(let dx=-r;dx<=r;dx++){
      if(Math.max(Math.abs(dx),Math.abs(dz))!==r)continue;
      const gx=g0[0]+dx,gz=g0[1]+dz;
      if(taxiFree(G,gx,gz)&&reachable[gz*G.w+gx]){T=[gx,gz];if(gx!==g0[0]||gz!==g0[1])goalPt=[G.minX+(gx+.5)*G.CS,G.minZ+(gz+.5)*G.CS];break;}
    }
  }
  if (!S || !T) return null;
  const W = G.w, H = G.h, idx = (x, z) => z * W + x;
  const dist = new Float64Array(W * H).fill(Infinity), prev = new Int32Array(W * H).fill(-1), closed = new Uint8Array(W * H);
  dist[idx(S[0], S[1])] = 0;
  const heap = [[0, S[0], S[1]]]; // [f, gx, gz] binary min-heap
  const push = e => { heap.push(e); for (let i = heap.length - 1; i > 0;) { const j = (i - 1) >> 1; if (heap[j][0] <= heap[i][0]) break; [heap[j], heap[i]] = [heap[i], heap[j]]; i = j; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let i = 0;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const heur = (x, z) => { const dx = Math.abs(x - T[0]), dz = Math.abs(z - T[1]); return (dx + dz) + (Math.SQRT2 - 2) * Math.min(dx, dz); };
  const DIRS = TAXI_DIRS;
  let found = false, guard = W * H * 2, pops = 0;
  while (heap.length && guard-- > 0) {
    const [, cx, cz] = pop(); const ci = idx(cx, cz); pops++;
    if (closed[ci]) continue; closed[ci] = 1;
    if (cx === T[0] && cz === T[1]) { found = true; break; }
    for (let di=0;di<DIRS.length;di++) {
      const [dx,dz,cost]=DIRS[di];
      const nx = cx + dx, nz = cz + dz;
      if (!taxiFree(G, nx, nz)) continue;
      if (dx && dz && (!taxiFree(G, cx + dx, cz) || !taxiFree(G, cx, cz + dz))) continue; // no corner cutting
      if(!taxiEdgeClear(G,cx,cz,di,margin))continue;
      const ni = idx(nx, nz), nd = dist[ci] + cost; // only asphalt cells are expandable (see taxiGrid): the taxi drives the roads, hard constraint
      if (nd < dist[ni]) { dist[ni] = nd; prev[ni] = ci; push([nd + heur(nx, nz), nx, nz]); }
    }
  }
  if (!found) return null;
  const cells = []; for (let ci = idx(T[0], T[1]); ci >= 0; ci = prev[ci]) cells.push([ci % W, (ci / W) | 0]);
  cells.reverse();
  const pts = cells.map(([gx, gz]) => [G.minX + (gx + .5) * G.CS, G.minZ + (gz + .5) * G.CS]);
  pts[0] = [fx, fz]; // anchor smoothing at the car's TRUE position, not the snapped free cell centre:
                     // the drive heads straight from the car to route[0], so the first leg must be the
                     // one clear-line covers - a snapped centre can sit past a pool/stage corner and
                     // strand the car reverting at the water edge (sydney old town square refusal)
  pts.push(goalPt || [tx, tz]);
  // Quarter-unit probes keep smoothing and corner relocation from skipping short asphalt gaps.
  const roadLine = (x0, z0, x1, z1) => { if (!worldData.roadAsphalt) return true;
    const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d / .25));
    for (let k = 0; k <= n; k++) { const t = k / n; if (!worldData.roadAsphalt(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, -1.4)) return false; }
    return true; };
  const out = [pts[0]]; let a = pts[0], i = 1;
  while (i < pts.length) { let j = pts.length - 1, tried = 0;
    for (; j > i; j--) { if (taxiClearLine(a[0], a[1], pts[j][0], pts[j][1], margin) && roadLine(a[0], a[1], pts[j][0], pts[j][1])) break; if (++tried >= 30) { j = i; break; } } // road-true shortcuts are found near the far end; don't quadratic-scan field cuts
    out.push(pts[j]); a = pts[j]; i = j + 1; }
  out.shift();
  out.unshift([fx, fz]); // keep the true start as route[0]: when the shortcut pass collapses the entry segment, the first drive target is a real corner whose incoming arm is the car's actual approach - it must be flaggable too
  for (let k = 1; k < out.length - 1; k++) { // sharp corners get a tight-approach flag ONLY where a pivot-in-place fits the asphalt (body diagonal 2.19); at narrow junctions it cannot, so the natural early-shift arc through the junction box is the feasible turn
    const a1 = Math.atan2(out[k][0] - out[k - 1][0], out[k][1] - out[k - 1][1]), a2 = Math.atan2(out[k + 1][0] - out[k][0], out[k + 1][1] - out[k][1]);
    let da = Math.abs(a2 - a1); if (da > Math.PI) da = 2 * Math.PI - da;
    if (da <= .45 || !worldData.roadAsphalt) continue;
    const fits = (cx, cz) => { // body-diagonal pivot disc must sit fully on asphalt
      if (!worldData.roadAsphalt(cx, cz, 0)) return false;
      for (let q = 0; q < 8; q++) if (!worldData.roadAsphalt(cx + Math.sin(q / 8 * 2 * Math.PI) * 2.19, cz + Math.cos(q / 8 * 2 * Math.PI) * 2.19, 0)) return false;
      return true; };
    let bp = fits(out[k][0], out[k][1]) ? out[k] : null; // corner cuts across a junction box are unsteerable: shift the turn point to the wide side so the body aligns before entering the new arm
    for (let q = 0; q < 8 && !bp; q++) for (const rr of [1.5, 3]) { const cx = out[k][0] + Math.sin(q / 8 * 2 * Math.PI) * rr, cz = out[k][1] + Math.cos(q / 8 * 2 * Math.PI) * rr;
      if (fits(cx, cz) && taxiClearLine(out[k - 1][0], out[k - 1][1], cx, cz, margin) && taxiClearLine(cx, cz, out[k + 1][0], out[k + 1][1], margin) && roadLine(out[k - 1][0], out[k - 1][1], cx, cz) && roadLine(cx, cz, out[k + 1][0], out[k + 1][1])) { bp = [cx, cz]; break; } }
    if (bp) out[k] = [bp[0], bp[1], 'c']; }
  // Validate every final leg, including adjacent fallback, true start/terminal and relocated turns.
  for(let k=1;k<out.length;k++)if(!taxiClearLine(out[k-1][0],out[k-1][1],out[k][0],out[k][1],margin)||!roadLine(out[k-1][0],out[k-1][1],out[k][0],out[k][1]))return null;
  return out.length ? out : null;
}
function taxiStep(dt) {
  const t = state.taxi; if (!t) return null;
  if (state.stage !== 'play') { cancelTaxi(); return null; }
  if(t.phase==='stopped')return [0,0];
  if (t.phase === 'arrive') { // roll in to the roadside bay along the corridor
    const goal = t.bay || player;
    const dx = goal.x - t.car.position.x, dz = goal.z - t.car.position.z, d = Math.hypot(dx, dz);
    if (d < 1.2) { if(!taxiApproachClear(t.car.position.x,t.car.position.z,goal.x,goal.z,(x,z,m)=>worldData.roadAsphalt(x,z,m),taxiBlockedAt,.5,(x0,z0,x1,z1)=>taxiClearLine(x0,z0,x1,z1,2.4))){cancelTaxi('The roadside approach is blocked. Try another pickup point.');return null;} t.car.position.set(goal.x, t.car.position.y, goal.z); t.phase = 'wait'; t.waitT = 0; sfxTaxi('arrive'); /* #198 batch 5 */
      if (Math.hypot(player.x - goal.x, player.z - goal.z) >= 2.6) pushToast('Your taxi is waiting at the roadside' + (t.bay && t.bay.walk > 8 ? ', ~' + t.bay.walk + ' m from you' : '') + '.', 'taxi', true);
      return null; }
    const s = Math.min(d, 13 * dt),nx=t.car.position.x+dx/d*s,nz=t.car.position.z+dz/d*s;
    if(!taxiApproachClear(t.car.position.x,t.car.position.z,nx,nz,(x,z,m)=>worldData.roadAsphalt(x,z,m),taxiBlockedAt,.5,(x0,z0,x1,z1)=>taxiClearLine(x0,z0,x1,z1,2.4))){cancelTaxi('The roadside approach is blocked. Try another pickup point.');return null;}
    t.car.position.x += dx / d * s; t.car.position.z += dz / d * s; t.car.rotation.y = Math.atan2(dx, dz);
    t.stuckT += dt; if (t.stuckT > 8) cancelTaxi('The taxi could not reach the roadside. Try again.');
    return null;
  }
  if (t.phase === 'wait') { // parked at the bay; the player walks the last steps to the cab
    const d = Math.hypot(player.x - t.car.position.x, player.z - t.car.position.z);
    const boardingClear = d < 2.6 && clearVehicleExit(worldData, player.x, player.z, t.car.position.x, t.car.position.z, null, .45);
    if (d < 2.6 && !boardingClear && !t.boardBlocked) { t.boardBlocked = true; pushToast('Walk around the obstacle to board the taxi.', 'taxi', true); }
    if (d >= 2.6) t.boardBlocked = false;
    if (boardingClear) { // board at the cab only across a clear short pedestrian segment
      player.x = t.car.position.x; player.z = t.car.position.z; player.dir = t.car.rotation.y;
      const boardedCar=t.car; t.car = null; setVehicle(player, 'taxi', 0, boardedCar); $('btn-ride').classList.add('is-on'); t.phase = 'drive';state._resetInput?.();taxiControl(); sfxTaxi('in'); /* #198 batch 5 */
      pushToast('Hop in: heading to ' + (t.target.taxiLabel || t.target.name.replace(/ \(.*$/, '')) + '.', 'taxi', true); return null; }
    t.waitT = (t.waitT || 0) + dt; if (t.waitT > 120) cancelTaxi('Your taxi waited and left.');
    return null;
  }
  const goal = t.drop || t.target;
  const ddx = goal.x - player.x, ddz = goal.z - player.z, d = Math.hypot(ddx, ddz);
  const arriveR = t.drop ? 5 : Math.max(8, (t.target.r || 0) + 5);
  if (d < arriveR) { const n = t.target.taxiLabel || t.target.name.replace(/ \(.*$/, '');
    return finishTaxiRide(t.drop && t.drop.walk > 6 ? 'Dropped off near ' + n + '. The last ~' + t.drop.walk + ' m are on foot.' : 'Arrived at ' + n + '. Free ride, no fare.',true)?null:[0,0]; }
  const moved = Math.hypot(player.x - (t.bx == null ? player.x : t.bx), player.z - (t.bz == null ? player.z : t.bz));
  t.bx = player.x; t.bz = player.z;
  // stuck = not actually MOVING - a detour route legitimately drives away from the goal for a while
  if (moved < .02) t.stuckT += dt; else t.stuckT = Math.max(0, t.stuckT - dt * 2);
  if (t.stuckT > 2.5) {
    if ((t.marginI || 0) < TAXI_MARGINS.length - 1 || !t.rerouted) {
      if ((t.marginI || 0) < TAXI_MARGINS.length - 1) t.marginI = (t.marginI || 0) + 1; else t.rerouted = true;
      t.route = null; t.stuckT = 0; t.lastD = 1e9; t.progD = null; return null;
    }
    return finishTaxiRide('The taxi could not get closer. Dropped you here.')?null:[0,0];
  }
  t.driveT = (t.driveT || 0) + dt; // absolute budget: replan looser, then give up, so a ride can never wander forever
  if (t.driveT > 25 && (t.marginI || 0) < TAXI_MARGINS.length - 1) { t.marginI = (t.marginI || 0) + 1; t.route = null; t.driveT = 0; t.stuckT = 0; t.lastD = 1e9; t.progD = null; return null; }
  if (!t.route) { t.route = taxiRoute(player.x, player.z, goal.x, goal.z, TAXI_MARGINS[t.marginI || 0], arriveR);
    if (!t.route) { return finishTaxiRide('No clear road route from here - the cab stays on asphalt. Dropped you here.')?null:[0,0]; } }
  while (t.route.length > 1 && Math.hypot(t.route[0][0] - player.x, t.route[0][1] - player.z) < (t.route[0][2] === 'c' ? 0.5 : 1.6)) t.route.shift();

  // progress-aware give-up: margin replans reset driveT, so a genuinely long but steadily approaching
  // route (a quarter reachable only by a perimeter road) outlived the old flat cap and was cancelled
  // metres short with a misleading "no clear way". Runs AFTER the route exists and is shifted, so the
  // baseline is planned-route remaining (a detour following its plan counts even while it drives away
  // from the goal), falling back to goal distance. Cancel only when the last 12s brought no advance,
  // or at a hard total cap - stuck detection (stuckT) is unchanged and still fires first.
  t.totalT = (t.totalT || 0) + dt;
  let adv;
  if (t.route && t.route.length) { adv = Math.hypot(t.route[0][0] - player.x, t.route[0][1] - player.z);
    for (let i = 1; i < t.route.length; i++) adv += Math.hypot(t.route[i][0] - t.route[i - 1][0], t.route[i][1] - t.route[i - 1][1]); }
  else adv = Math.hypot(goal.x - player.x, goal.z - player.z);
  if (t.progD == null || adv < t.progD - 8) { t.progD = adv; t.progT = t.totalT; }
  if ((t.totalT > 40 && t.totalT - (t.progT || 0) > 12) || t.totalT > 150) { return finishTaxiRide('The taxi could not find a clear way there. Dropped you here.')?null:[0,0]; }
  // blocked-frame recovery (taxi-local steering; physics unchanged): if revert physics stopped us,
  // probe escalating heading offsets around the desired heading, then replan once offsets run out
  if (moved < .02) {
    t.blockedN = (t.blockedN || 0) + 1;
    if (t.blockedN > 4) {
      const seq = [.5, -.5, 1.0, -1.0, 1.6, -1.6, 2.3, -2.3];
      t.avoidI = (t.avoidI || 0) + 1; t.blockedN = 0;
      if (t.avoidI > seq.length) { t.avoidI = 0; t.avoid = 0; t.route = null; }
      else t.avoid = seq[t.avoidI - 1];
    }
  } else { t.blockedN = 0; t.avoidI = 0; t.avoid = 0; }
  if (!t.route) { t.route = taxiRoute(player.x, player.z, goal.x, goal.z, TAXI_MARGINS[t.marginI || 0], arriveR); // the avoid-probe replan path used to fall through to a null deref
    if (!t.route) { return finishTaxiRide('No clear road route from here - the cab stays on asphalt. Dropped you here.')?null:[0,0]; } }
  const dx = t.route[0][0] - player.x, dz = t.route[0][1] - player.z, dw = Math.hypot(dx, dz) || 1;
  const hd = Math.atan2(dx / dw, dz / dw) + (t.avoid || 0);
  const dYaw = Math.abs(((hd - player.dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  t.crawl = !!(t.route[0][2] === 'c' && dw < 1.8) || !!(t.crawl && dYaw > 0.22); // crawl from a flagged sharp corner until the body has finished the yaw swing - at full speed the lerp slews the body diagonally into the new arm and a corner leaves the asphalt near the edge
  return [Math.sin(hd), Math.cos(hd)];
}

/* ---------- remotes ---------- */
let worldConnection=null,worldSnapshotStale=false;
function worldConnectionStatus(stale){
 if (stale !== worldSnapshotStale) { try { sfxNet(!stale); } catch (e) {} } /* #1327 only a real change speaks: the banner also toggles with stage and transit, and a cue on every call would fire on entering a panel */
 worldSnapshotStale=stale;
 for(const R of remotes.values()){R.tag.el.innerHTML=R.base+(stale?' <span>· last known</span>':R.emote?' <span class="lk-emote">· '+EMO[R.emote]+'</span>':'');}
 if(!worldConnection){worldConnection=document.createElement('aside');worldConnection.id='world-connection';worldConnection.setAttribute('role','status');const text=document.createElement('span');text.textContent='Nearby players are not updating. Their positions may be old. Shared beach balls are paused. What you do now may not be saved. You can keep exploring.'; /* #330 the banner told the player about everyone else and never about their own move: a dead connection that looks alive is the one thing they cannot diagnose, and this is the sentence that says it */const retry=document.createElement('button');retry.type='button';retry.textContent='Retry connection';retry.onclick=async()=>{retry.disabled=true;try{await ping();await pollWorld();}finally{retry.disabled=false;}};worldConnection.append(text,retry);document.body.append(worldConnection);}
 worldConnection.hidden=!stale||state.stage!=='play'||!!state.transit;
}
let worldPollSeq=0,worldPollApplied=0; //303 older overlapping responses cannot rewind a newer applied snapshot
async function pollWorld() {
  if (state._cityBusy) return;
  if (!state.account || state.apiDown) return;
  if (state.transit) return; // 150: no origin-room remotes rendered in the transit scene, no cross-mutation
  const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),10000);
  const _ps=++worldPollSeq, _pg = state._cityGen, _pc = state.city; // 150f: lifecycle pin - see guard after the await
  try {
    const _t0 = Date.now(); const r = await api('/world?city=' + state.city + '&near=' + encodeURIComponent(state.account.playerId),{signal:abort.signal}); if (state.transit || _pg !== state._cityGen || _pc !== state.city) { window.__lkStalePoll = (window.__lkStalePoll || 0) + 1; return; } // 150e+f/170: a poll from an earlier scene/mode (pre-transit, pre-abort, pre-arrival, pre-travel, pre-preview) must never repaint the current one - no origin remotes, no stale presence count
    if(_ps<worldPollApplied)return;worldPollApplied=_ps;const recoveringBalls=worldSnapshotStale;worldConnectionStatus(false);{const nb=document.getElementById('net-banner');if(nb&&!nb.hidden)nb.hidden=true;} /* #11 a successful snapshot proves we are online: clear an offline banner whose online event never fired */ // only successful snapshots advance applied order; a newer failed request does not discard useful recovery
    if (r.now) syncBeat(r.now, _t0, Date.now());
    const seen = new Set();
    for (const rp of r.players) {
      if (state.account && rp.id === state.account.playerId) { state.selfPv = (!player || !player.pk) && Date.now() > (state.selfPvIgnore || 0) ? (rp.pos.pv || null) : null; continue; }
      seen.add(rp.id);
      let R = remotes.get(rp.id);
      const cn = countryName(rp.district); // Dec 1: country id -> English name
      if (!R) {
        const group = buildAvatar(rp.look);
        group.position.set(rp.pos.x || 0, worldData.groundY(rp.pos.x || 0, rp.pos.z || 0), rp.pos.z || 0);
        scene.add(group);
        const base = esc(rp.name) + (cn ? ' <span>(' + esc(cn) + ')</span>' : '');
        R = { base, emote: null, group, veh: null, vkind: null, tag: makeLabel('lk-nametag lk-nametag-remote', base), tx: rp.pos.x || 0, tz: rp.pos.z || 0, dir: rp.pos.dir || 0, moving: !!rp.pos.moving };
        remotes.set(rp.id, R);
        /* #237 the name tag is the door: tap someone you meet to open their card and add them */
        { const t = R.tag && R.tag.el; if (t) { const nm = String(rp.name || 'Player'); t.dataset.pid = rp.id; t.classList.add('lk-tag-tap'); t.setAttribute('role', 'button'); t.tabIndex = 0; t.setAttribute('aria-label', 'Open ' + nm + "'s card");
          const op = () => openPlayerCard(rp.id, nm); t.addEventListener('click', op); t.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); op(); } });
          /* #1424y THE REASON THIS BUG EXISTED AT ALL: two of the five returns in placeNameTag are about the body (off screen, feet off
             screen) and three are about the plate (the 48px edge clamp, the HUD band's full hide, lane exhaustion). One function
             answering both questions is what let the door be deleted along with the plate - a name that vanished took the only way
             to open that player's card with it, and nothing in a frame could show it. Do not merge them back together.
             The door must not be the plate. placeNameTag hides the plate for layout reasons - the clamp, a lane already
             taken, the HUD band - while the body under it is plainly on screen, and while it is hidden the only way to open this
             player's card is gone for that frame. This element carries the same handler and is placed at the body's projected
             head only when the plate is suppressed for a LAYOUT reason; when the body itself is off screen placeNameTag hides
             it too, because then there is nothing to tap. Two properties, deliberately not one rule: the name is visible exactly
             when the thing it names is visible, and the body is tappable exactly when it is visible. */
          const hit = document.createElement('div');
          hit.className = 'lk-tag-hit'; hit.setAttribute('role', 'button'); hit.tabIndex = 0; hit.dataset.pid = rp.id;
          hit.setAttribute('aria-label', 'Open ' + nm + "'s card");
          $('labels').appendChild(hit);
          /* #1424y A CLICK NEVER ARRIVES. The game's own pointer handling on the canvas suppresses the compatibility click, so a real
             tap on this element fires nothing even though elementFromPoint returns it - measured: a synthetic .click() opens the card,
             a real pointer tap at the same point does not. So the door listens to the pointer itself, stops the game from also treating
             the touch as a look-drag, and opens on pointerup inside the target. */
          /* #1424y THE PRESS IS CAPTURED, THE RELEASE IS TAKEN FROM THE WINDOW. A click needs the same element under the pointer at
             press and release, and this element is re-placed every frame and hidden whenever the lane flips - so the click lands on
             the common ancestor (#labels) and the door never hears it. Measured: elementFromPoint at the point returns the element,
             pointer-events compute to auto, and a synthetic .click() opens the card, so the handler is fine and the DELIVERY is not.
             Catching pointerdown here and listening for the release on the window means the door works even if the element vanishes
             between the two - which is exactly the state it exists for. */
          hit.addEventListener('pointerdown', ev => {
            ev.stopPropagation(); ev.preventDefault();
            const sx = ev.clientX, sy = ev.clientY, pid = ev.pointerId;
            const up = u => { if (u.pointerId !== pid) return; window.removeEventListener('pointerup', up, true);
              if (Math.hypot(u.clientX - sx, u.clientY - sy) < 12) op(); };
            window.addEventListener('pointerup', up, true);
          });
          hit.addEventListener('click', op); hit.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); op(); } });
          R.hit = hit; R.tag.hit = hit; /* placeNameTag holds the tag, not the remote: the hit must be reachable from the tag it belongs to */ } }
      } else {
        const nx = rp.pos.x || 0, nz = rp.pos.z || 0, nowT = Date.now();
        { // remote run derivation: the protocol carries no run flag, so measure target displacement
          // between world polls. Walk 5.4 vs run 8.4 units/sec separates cleanly at the ~3.5s poll
          // cadence; EMA + hysteresis keeps the classification stable through stop/start mixes.
          if (R.posT) { const dtp = (nowT - R.posT) / 1000;
            if (dtp > .25) { const inst = Math.hypot(nx - R.tx, nz - R.tz) / dtp;
              if (inst > 30) { R.spd = undefined; R.run = false; } // teleport/travel jump, not motion: re-init next poll
              else { R.spd = R.spd === undefined ? inst : R.spd + (inst - R.spd) * .4;
                R.run = R.run ? R.spd > 6.2 : R.spd > 7.0; } } }
          R.posT = nowT; }
        R.tx = nx; R.tz = nz; R.dir = rp.pos.dir || 0; R.moving = !!rp.pos.moving;
        const lk = JSON.stringify(rp.look || null);
        if (R.lk !== lk) { // the player changed their look: rebuild their avatar in place so everyone sees it
          const old = R.group, ng = buildAvatar(rp.look);
          ng.position.copy(old.position); ng.rotation.y = old.rotation.y; ng.visible = old.visible; setRidePose(ng, !!(R.vkind && VEH[R.vkind] && !VEH[R.vkind].hide));
          scene.add(ng); scene.remove(old); disposeModel(old); R.group = ng; R.lk = lk;
        }
      }
      if (R.lk === undefined) R.lk = JSON.stringify(rp.look || null);
      R.name = rp.name;
      R.pv = rp.pos.pv || null; R.alt = rp.pos.y || 0;
      setVehicle(R, rp.pos.veh && VEH[rp.pos.veh] ? rp.pos.veh : null, idSeed(rp.id));
      if ((rp.emote || null) !== R.emote) { R.emote = rp.emote || null; R.tag.el.innerHTML = R.base + (R.emote ? ' <span class="lk-emote">· ' + EMO[R.emote] + '</span>' : ''); }
    }
    for (const [id, R] of remotes) {
      if (!seen.has(id)) { if (R.veh) { scene.remove(R.veh); disposeVehicleModel(R.veh); } scene.remove(R.group); disposeModel(R.group); R.tag.el.remove(); if (R.hit) R.hit.remove(); /* #1424y the door goes with the player: a hit element outliving its remote is an invisible target that opens a card for someone who is not there */ remotes.delete(id); }
    }
    /* #600 two players arriving in the same city used to stand on the identical spawn point: the first second of a meeting was
       one body with a stranger's name on it. A player who has not moved yet steps aside once, and only the larger id steps, so one
       of the pair moves and neither client can chase the other. The first arrival keeps the point the spawn probe cleared. */
    if (!state._spawnNudged && !state._moved && player) {
      const others = [];
      for (const rp of r.players) { if (!rp.pos || (state.account && rp.id === state.account.playerId)) continue; others.push({ id: rp.id, x: rp.pos.x || 0, z: rp.pos.z || 0 }); }
      const aside = stepAside(player, others, state.account && state.account.playerId);
      if (aside) { state._spawnNudged = 1; player.x = aside.x; player.z = aside.z; if (player.group) player.group.position.set(player.x, worldData.groundY(player.x, player.z), player.z); }
    }
    state._online = r.online || 1; /* #212 how many explorers are in this city right now: the meet link only makes sense with company */
    $('presence-num').textContent = r.online || 1;
    /* #367 never advertise an empty world: when the only person here is the one reading the number, the chip goes away
       entirely rather than saying "1 online". Same chip, same place, and it comes back unchanged from two upwards. */
    { const pp = $('presence-pill'); if (pp) pp.hidden = (r.online || 1) < 2; }
    /* #250 the city goal counts what everyone collects here, so a fresh player's first stamp is not contradicted by a 0/500 bar:
       show it only once the round has points or the player has collected something themselves */
    if (r.goal) { let mine = 0; try { mine = goalState().n.collect || 0; } catch { mine = 0; }
      document.body.classList.toggle('cg-idle', !(r.goal.points > 0 || mine > 0));
      /* #384 an empty city says so in one line instead of a bar at zero */
      /* #397 the bar wraps at the target, so a city that has already finished a round landed on zero and said "no score yet" - a zero that was not true.
         A city that has collected says which round it is on instead; only a city with nothing collected says there is no score. */
      $('goal-num').textContent = r.goal.points > 0 ? (r.goal.points + '/' + r.goal.target)
        : (r.goal.rounds > 0 ? ('round ' + (r.goal.rounds + 1)) : 'no score yet'); $('goal-bar').style.width = Math.min(100, r.goal.points / r.goal.target * 100) + '%'; if (state._round !== undefined && r.goal.rounds > state._round && state._roundCity === state.city) { pushToast('City goal reached! ' + ((CITY_DEFS[state.city] || {}).name || 'Kerala') + ' collected 500 points together', null, true); chime([523, 659, 784, 1047], .5); } state._round = r.goal.rounds; state._roundCity = state.city; }
    if(recoveringBalls)for(const b of balls){b.owner=null;b.vx=b.vz=0;delete b.tx;delete b.tz;delete b.tvx;delete b.tvz;}
    if (Array.isArray(r.bb) && r.city === state.city) adoptBalls(r.bb,recoveringBalls); // 118v
  } catch {if(_pg===state._cityGen&&_pc===state.city&&_ps>=worldPollApplied&&!state.transit)worldConnectionStatus(true);} finally {clearTimeout(timeout);}
}
const TAB_ID = Math.random().toString(36).slice(2, 12);
let parkPingSeq556=0,parkPingApplied556=0;
/* #1650 WHAT THE TAB WAS DOING WHEN THE SESSION WENT QUIET. A session with no position rows for a minute has three possible
   reasons - the tab was in the background, the player was in a ride, or they left - and the rows could not tell them apart, so
   every session-length number carried that doubt. Three facts ride the ping the client already sends: how many times the tab was
   hidden, how long in total, and when it last came back. Cumulative, so a ping that arrives late cannot walk them back. */
const _vis = (typeof window !== 'undefined' && (window.__lkVis = window.__lkVis || { n: 0, ms: 0, since: 0, back: 0 }));
try {
  document.addEventListener('visibilitychange', () => {
    const now = Date.now();
    if (document.visibilityState === 'hidden') { if (!_vis.since) _vis.since = now; }
    else if (_vis.since) { _vis.ms += Math.max(0, now - _vis.since); _vis.n++; _vis.since = 0; _vis.back = now; }
  });
} catch (e) { /* a browser without the event writes zeros, which is the honest answer */ }
async function ping() {
  if (state._cityBusy) return; // #171: city id changes before the new spawn exists; a ping in that gap would publish the old coordinates in the new city
  if (!state.account || !state.account.token || !player) return;
  const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),10000);
  const account = state.account;
  const parkSeq556=++parkPingSeq556;
  /* #1571 EVERY REPORT OF THE COLLECT COUNT CARRIES ITS OWN SEQUENCE. Pings are separate requests and can commit out of order
     (a retry, a second tab), so the server cannot tell a stale report from a correction - both are simply a smaller number, and
     the correction is a designed event (refuseCollectCredit rolls the client's optimistic collect back). A counter on the report
     is what separates them: highest sequence wins, whatever the value. */
  const colseq = (state._colSeq = (state._colSeq || 0) + 1);
  const g = state._cityGen, c = state.city, pk = player.pk, entry = player._parkEntry; // a ping sent before travel must never ack the new city
  try {
    const pr = await api('/players/' + state.account.playerId + '/ping', {
      method: 'POST',signal:abort.signal,
      /* #1512 THE PING NO LONGER READS A PROPERTY NOTHING ASSIGNS. `state._protoSnap` is set nowhere in this file; the branch that
         read it was gated on a flag that was assigned once, to false, so the branch
         could not run - a dead branch guarded by a constant, in the one request the whole game depends on. Flip that flag and the
         ping throws on `.x` inside its own catch: the session would never ping and would never say so. The broadcast during a
         journey stays the frozen departure snapshot (#150/170), which is what `state.transit` alone already means. */
      body: JSON.stringify(state.transit
        ? { x: +state.transit.snap.x.toFixed(1), z: +state.transit.snap.z.toFixed(1), dir: +state.transit.snap.dir.toFixed(2), moving: false, movedEver: !!state._moved, first: firstTouches(), founderCue: !!state._founderCuePending, city: state.city, veh: null, pv: null, tab: TAB_ID, y: 0, screen: screenName(), collected: state._collected || 0, colseq, fcm: state._firstCollectM == null ? undefined : state._firstCollectM, vis: { n: _vis.n, ms: _vis.ms, back: _vis.back || null }, tz: -new Date().getTimezoneOffset() }
        : { x: +player.x.toFixed(1), z: +player.z.toFixed(1), dir: +player.dir.toFixed(2), moving: player.moving, movedEver: !!state._moved, first: firstTouches(), founderCue: !!state._founderCuePending, city: state.city, screen: screenName(), veh: player.vkind || null, pv: player.pk&&!player.pk.localDrop ? player.pk.id : null, tab: TAB_ID, y: +(player.alt || 0).toFixed(1), bb: !worldSnapshotStale&&balls.length ? balls.filter(b => b.owner === 'me').map(b => [b.id, +b.x.toFixed(1), +b.z.toFixed(1), +b.vx.toFixed(1), +b.vz.toFixed(1)]) : undefined, steps: (state._steps && state._steps.size) ? [...state._steps] : undefined, collected: state._collected || 0, colseq, fcm: state._firstCollectM == null ? undefined : state._firstCollectM, vis: { n: _vis.n, ms: _vis.ms, back: _vis.back || null }, tz: -new Date().getTimezoneOffset() }), // 118v / #312 funnel steps ride the existing ping
    });
    /* #492 the drop is handled BEFORE the early return: a ping whose position was rejected still awards the drop server-side in
       the same request, so returning first meant the points arrived on the next resync with nothing announcing them - no toast
       and no sound. The hole predates this cue; the sound inherits it, which is why it moves. */
    /* #493 the once-ever cue: the server says whether this ping was the one that set the founder key, so a reload, a second
       device or a rejoin all stay silent. */
    /* #495 presence means answered, so one reply ends the ask whatever the answer was; only a true answer plays the cue. Clearing
       on truth alone meant a dropped response retried a question that can never succeed again, for the life of the page. */
    /* #1522 THE PANEL DRAWS WHAT THE SERVER COUNTED. #1521 made `goal_done` the server's answer from `kept_days` against a fixed set;
       the panel still drew the client's own list, so a player could be shown a goal the server was not counting - the two-surface
       divergence moved rather than removed. The rows arrive with every ping, so the panel has one source and it is the same one the
       funnel row is written from. */
    if (state.account === account && pr && pr.goals && Array.isArray(pr.goals.rows)) {
      state._serverGoals = pr.goals;
      try { if (state.panel === 'goals') renderGoals(); } catch (e) { /* a panel is never worth a frame */ }
    }
    if (state.account === account && pr && 'founderCueFirst' in pr) { state._founderCuePending = false; if (pr.founderCueFirst) sfxFounder(); }
    /* #1477 THE STREAK CAN NOW CHANGE MID-SESSION, so the reply that changed it says so. Before this rule the number only ever moved
       on a join, so the pill was written once per page load and nothing else had to know. `showVisit` stays the one writer of the
       pill: it owns the day count, the cue and the hidden state, and a second writer is how a pill ends up showing a number the
       game does not hold. */
    /* #1481 THE DAY ARRIVES WITH EVERY PING, and it is stored even when the number did not move: the day's goal counts are keyed to
       it, so a client that only heard the day on the ping that changed the streak would file the new day's goals under the old one.
       The pill is repainted here for the same reason - a new day makes yesterday's kept day not today's. */
    if (state.account === account && pr && typeof pr.today === 'string') { state._todayDay = pr.today; if (typeof pr.keptDay === 'string') state._keptDay = pr.keptDay; try { const sp = $('streak-pill'); if (sp && !sp.hidden) sp.classList.toggle('lk-pill-open', !keptTodayNow()); } catch (e) { /* paint only */ } }
    if (state.account === account && pr && Number.isFinite(Number(pr.streak)) && Number(pr.streak) !== (state._streakN || 0)) { try { showVisit({ streak: Number(pr.streak), keptDay: pr.keptDay, today: pr.today }); } catch (e) {} }
    if (state.account === account && pr && pr.dropClaimed) { pushToast('Daily drop found! +' + pr.dropClaimed + ' points', 'drop', true); sfxDrop(); resyncPoints(); dropRefresh(); }
    if (state.account !== account) return;
    /* #1424ze THE SNAP. A refused step used to return here, which left the client resending the same point forever, skipping the
       snapshot and the recovery below, and showing a frozen world with no words. The server now says where it believes the player
       is, so the client moves there and carries on: one correction, no accusation, and the next ping agrees. */
    if (pr && pr.positionAccepted === false) {
      const at = pr.at;
      /* #1424zf NOT WHEN THE SERVER IS TALKING ABOUT ANOTHER CITY. The arrival ping lands before state.city has moved, so the server
         answers with the point it still believes - which belongs to the city the player just left. Snapping to it put a player who
         arrived in Tokyo at their last accepted spot in Kerala, up to 220 units away, sometimes in water, and the next ping then
         accepted that wrong place as the stored one. Skipping this one snapshot is the old behaviour and it is the harmless one. */
      if (at && at.city && state.city && at.city !== state.city) {
        /* #1510 UNLESS NO JOURNEY IS IN FLIGHT, AND THEN THE CLIENT IS THE ONE THAT IS WRONG. The skip above exists because the arrival
           ping lands before state.city has moved, so the server's point belongs to the city being left. But a disagreement that
           persists is not an arrival: it is a client holding a city the server never accepted - the state every player who travelled
           before #1007 was left in, where the world renders and every ping is refused for ever. Adopting the server's city and loading
           it is the repair, and the arrival case is excluded by the flag beginJourney sets around its own ping. */
        if (state._journeyPing) return;
        if (CITY_DEFS[at.city]) { adoptServerCity(at.city); try { loadCity(at.city, { silent: true }); } catch { /* the next ping still carries the server's city */ } }
        return;
      }
      if (at && Number.isFinite(at.x) && Number.isFinite(at.z) && player && g === state._cityGen) { player.x = at.x; player.z = at.z; try { state._positionSnaps = (state._positionSnaps || 0) + 1; } catch (e) {} }
      else return;
    }
    if (g === state._cityGen && c === state.city) state._positionSuppressed = !!pr?.positionSuppressed;
    if (pr?.positionSuppressed && g === state._cityGen && c === state.city && V.on) {
      // Only silence this tab. A server leave would also eject the active driver tab.
      voiceCleanup();
      pushToast('Voice stopped on this tab. Another tab is driving this account. Return there, or park there before rejoining here.', 'voice-tab', true);
    }
    if (!pr?.positionSuppressed && g === state._cityGen && c === state.city) { /* #1393 the ack is the moment the server is answering again, and it is also where the optimistic credits from collects that could not be saved get reversed. They are reversed by re-reading the server's total, not by subtracting a guess, so it does not matter how many were added while the network was down. Once per recovery: wasDown is the transition, so a healthy session never resyncs here, and resyncPointsRetry gives up after its bounded attempts, so a recovery that fails cannot loop - the next ack or the online event tries again. */ const wasDown = state.apiDown; state._pingAckGen = g; state.apiDown = false; logSessionGoal('acked', null); /* #1561 the ack is the moment this session could collect at all, and it was client-only state: recorded here so "did this session ever ack its city" is a question the data can answer */ if (wasDown) { try { resyncPointsRetry(); } catch (e) { /* the next ack or the online event retries */ } } /* #1396 what this does NOT reach, so nobody reads #1393 as closing the class: the daily goal count written by bumpGoal at a collect (permanent for the day, see the note there) and the Ludo reward's setPoints (see the note at the Ludo poll). Both are optimistic writes with no reversal on this path. */ } if (pr && state._steps && state._steps.size) state._steps.clear(); /* #312 sent */ //294 current authenticated ping restores ordinary world polling after a temporary collecting failure
    const currentPark556=parkSeq556>=parkPingApplied556;if(currentPark556)parkPingApplied556=parkSeq556;
    if (pr && Array.isArray(pr.firstGot)) { const got = state._firstGot || (state._firstGot = {}); for (const k of pr.firstGot) got[k] = 1; } /* #313 the server has these; stop sending them */
    if (currentPark556 && pr && pr.pvDenied && g === state._cityGen && c === state.city && pk && player.pk === pk && entry === player._parkEntry) { loseParkedClaim('That vehicle is taken.', 'refusal'); }
  } catch {} finally {clearTimeout(timeout);}
}

/*269 row10: recover a newer client rejected by a legacy scoring cutover without reloading
  or changing the server mode. A truly old cached client still needs a communicated reload. */
async function recoverCollecting(){
 const city=state.city,gen=state._cityGen,account=state.account;
 const current=()=>city===state.city&&gen===state._cityGen&&account===state.account;
 state._collectRecovery=true;state._pickupsReady=false;
 const box=$('collect-recovery'),retry=$('collect-retry');box.hidden=false;retry.disabled=true;
 $('collect-recovery-status').textContent='Updating collecting. Your login and saved points stay here.';
 const pointsOk=await resyncPoints();if(!current())return;
 const ok=pointsOk&&await syncPickups();if(!current())return;
 retry.disabled=false;if(!ok&&state._collectRecovery)$('collect-recovery-status').textContent='Collecting is paused. Connection failed; your saved points are not reset. You can still explore.';
}
// A refused slot remains server-owned. Refresh after a bounded rate-limit pause.
function pauseCollectingRate(){
 if(state._collectRecovery)return;
 const city=state.city,gen=state._cityGen,account=state.account;
 state._collectRecovery=true;state._pickupsReady=false;
 $('collect-recovery').hidden=false;$('collect-retry').disabled=true;
 $('collect-recovery-status').textContent='Collecting paused for a minute. Your saved points are kept. You can still explore.';
 setTimeout(()=>{if(city===state.city&&gen===state._cityGen&&account===state.account&&state._collectRecovery)recoverCollecting();},60000);
}
/* ---------- collect ---------- */
/* #1470 THE PICKUP A REFUSAL DID NOT TAKE GOES BACK IN THE WORLD. The server consumed nothing on a refusal, so the item is still in
   the world it is serving; a client that removed it locally has taken something from the player that nobody else lost. The offline
   branch has always done this (#1382); it is a function now so the branch that had no words does the same thing rather than a copy. */
/* #1470a HOW LONG THE FRAME LOOP LEAVES A RESTORED GEM ALONE. Not a courtesy pause: the loop collects anything alive under the
   player's feet, and `_collectPaused` is released by any successful request (#1391) - on a 500 the resync that follows the refusal
   SUCCEEDS, so the pause is gone before the next frame. Restoring the gem with nothing holding the loop meant one refused collect
   per frame: measured on the deployed build with the collect answered 500, 45 then 54 attempts in twelve seconds, against one
   before the fix. `_collectHoldUntil` is the hold the loop already honours (set after travel, and read by the collect guard in the frame loop's pickup pass), so the number
   lives here and a test can hold it. */
const COLLECT_RESTORE_MS = 3000;
function restorePickup(p) { p.alive = true; p.popT = undefined; p.model.visible = true; p.model.scale.set(.25, .25, .25); p.growT = 0; if (p.label && p.label.el) p.label.el.style.display = 'block'; }
async function resyncPoints() { // applies only if it is still the latest resync requested, so an older response can never clobber a newer score
  const sq = (state._ptsSeq = (state._ptsSeq || 0) + 1);
  const account=state.account;
  try { const me = await boundedRead('/players/' + account.playerId); if(account!==state.account||sq!==state._ptsSeq)return false;setPoints(me.player.points);
    /* #1424h the one fact the greeting stands on: had this account been here before this session. It is computed server-side at
       the funnel insert and sent with this read; a server that does not send it leaves the marker unanswered rather than
       guessing, so a first visit can never be greeted as a return. */
    if (typeof me.returnedBefore === 'boolean') state._returning = me.returnedBefore;if(Number.isFinite(Number(me.player.stampsEver))){state._stampsEver=Number(me.player.stampsEver);if(state._fgStamp===false&&state._stampsEver>=1)state._fgStamp=true;} seedPassport(me.player); /* #349 the resumed session never calls /join - measured on the live domain, a returning profile made no join request at all - so the passport has to be seeded from the read it does make */ /* #307 a returning player's flag arrives after the first pill sync, so it is corrected here rather than left false */ /* #307 a returning player restores from localStorage and never sees the join payload, so the lifetime count has to arrive here too */ if(me.visit)showVisit(me.visit);if(me.welcome&&me.welcome.line&&!state._welcomed){state._welcomed=1;pushToast(me.welcome.line,'welcome-back',true);try{sfxReturn();}catch(e){}}return true; } catch {return false;} /* #385 what happened while they were away, one line, only when something real did */
}
// #134: the boot resync is the only thing that lifts the pill off its hardcoded
// 15-point default, and it used to run exactly once — a cold free host (10s abort)
// left the pill at 15 for the whole session while the board showed the true total.
// Retry with backoff until one lands, and never let a stale retry clobber a newer score.
/* #304 visit streak: the server counts the days, this only shows them. A streak of one is not worth a badge,
   so the pill appears from the second day. On a return visit one line says what is true: how many days in a row,
   and the goal that is actually on screen. Nothing is invented if nothing changed. */
function markStep(step) { try { (state._steps || (state._steps = new Set())).add(step); } catch { /* measurement only */ } } /* #312 funnel: the server keeps the first touch; nothing here is shown to the player */
function showVisit(v) {
  try {
    const pill = $('streak-pill');
    /* #374 the streak is shown from the first day: day one is the day the routine starts, and a player who never sees
       a number never learns there is one. Two days upward is unchanged. */
    if (pill) { const n = Number(v && v.streak) || 0; state._streakN = n; /* #297 held back until the first collect, then shown by the pickup itself */
      /* #348 a returning player's first screen held one chip and nothing else: measured on the live domain, the same account in
         a second session resumed, and the streak pill - the only thing on that screen that says they were here before - waited for
         their first pickup. It now shows from the first frame for a player who has stamped before this session (_fgStamp), which is
         the same flag the phone chip already reads for exactly this case. No new words: the pill and its sentence already exist. */
      if (n >= 1 && (firstCollected() || state._fgStamp)) { pill.textContent = n + ' day streak';
        /* #1477b the pill says with its own shape what the sentence cannot say without nagging: a day counts when a goal is finished
           in it, so while today is still open the pill is hollow and the number reads as held rather than earned. `showVisit` is the
           one writer of this pill, so the state is set here and nowhere else. */
        try { if (v && typeof v.keptDay === 'string') state._keptDay = v.keptDay; if (v && typeof v.today === 'string') state._todayDay = v.today; pill.classList.toggle('lk-pill-open', !keptTodayNow()); } catch (e) {} /* #1477 THE RULE CHANGED, SO THE SENTENCE DID. A streak used to count a day you opened the game; it now counts a day you
         finished a goal in, and a player whose number stops growing on a visit deserves the reason where the number is. The pill's
         own title is that place: no new element, no new line on the screen. */
      pill.title = n === 1 ? 'Day one of a streak. A day counts when you finish a goal in it.' : n + ' days in a row. A day counts when you finish a goal in it.'; pill.hidden = false; if (n >= 2 && !state._streakCue) { state._streakCue = 1; sfxStreak(); } /* #506 the cue rides the pill becoming visible, so it cannot fire for a streak the player cannot see */ } else pill.hidden = true; }
    /* #304 (main, 8:25am): no return line for now. The pill already says the streak and the goal pill already
       says what is next, so a line repeating both is noise. It comes back only when the game can say something
       true that is not already on screen - someone else stamped here, a goal reset, a new item. */
  } catch { /* a streak line is never worth an error */ }
}

async function resyncPointsRetry(attempts = 5, delay = 2000) {
  const account = state.account;
  for (let i = 0; i < attempts; i++) {
    if (await resyncPoints()) return true;
    if (account !== state.account) return false;
    if (i < attempts - 1) { await new Promise(r => setTimeout(r, delay)); delay *= 2; }
  }
  return false;
}
async function onCollect(p) {
  const account=state.account;
  /* #1382b offline, nothing is consumed and nothing is credited. The failure branch below can put a pickup back and hold the
     next attempt, but by then the item has already been taken out of the world, the praise has played and the points are on
     the counter - and a player standing on a restored gem collects it again on the next frame, which the rig measured at 15 to
     440 points in under three seconds with the goal completing off collects that never happened. So the cheapest place to
     stop this is before anything happens at all: no network, no collect. navigator.onLine is not proof of reachability, which
     is why the failure branch still exists - this only catches the case the player can see for themselves. */
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    /* #1384 the hold has to come first. Without it the pickup stays alive, the render loop's only skip list is
       _collectRecovery / _pickupsReady / _pingAckGen / the holds, and nothing there knows about apiDown - so an offline player
       standing on a gem called this sixty times a second, and each call rebuilt the toast and rang the refusal note: a toast
       that never expired, a continuous buzz, and sixty timers a second.
       #1391 the hold is a pause, not a timer. A timer expires on its own, and this guard only covers onLine false: with the
       host asleep and the browser still reporting onLine true, the failure branch below restores the gem and a timed hold
       expires three seconds later into another collect - +15 on the counter, praise, chime, the goal advanced, then restored
       and resynced against a server that is still not answering, so the optimistic points never drop. At 30 s that was one
       every half minute; at 3 s it was 300 a minute and the goal could finish inside one offline spell. A pause released by
       an event (the online event, or any successful request) is one refusal per spell and cannot expire into a loop. */
    state._collectPaused = true;
    refuse('Not saved - you are offline. Try again when you are back.', 'collect');
    return;
  }
  const collectSeq=state._collectSeq=(state._collectSeq||0)+1;
  const prePoints = state.points; /* #1476 what the counter read before this collect touched it, kept so the resync can be asked whether the server paid for it */
  const cty = state.city, gen = state._cityGen, sync = pickupSetId; // pinned: response handlers must not touch a city the player has since left
  p.alive = false; p.popT = 0; p.label.el.style.display = 'none'; // pop-out below replaces the old instant vanish; label still hides at once
  fireSparkles(p.x, worldData.groundY() + 1.25, p.z); sfxPickup(); /* #1326 the sparkles have a sound */ /* #1396 NOT covered by the optimistic-credit fix (#1393): bumpGoal writes the day's count to localStorage and it rides the next ping, and no resync reverses it. So a collect that the server never took still counts once against a five-item goal, and that is permanent for the day. Left as it is on purpose - the count is the player's own progress and the server's number for it is the ping, which is not a thing to rewrite from the client - but it is the one optimistic write on this path that #1393 does not reach. */ try { state._goalsBeforeCollect = JSON.stringify(goalState()); } catch (e) { /* the reversal below is best effort */ } if (bumpGoal('collect')) { state._goalDone = 1;
        /* #1477f THE PILL LIGHTS FROM THE COLLECT, NOT A PING LATER. The goal that keeps the day is the one being collected right now,
           and waiting for the next ping reply to change the number meant a player could be looking at an unlit pill at the exact
           moment the mechanic exists for. `keptTodayNow` reads the day's own counts, which `bumpGoal` has just written, so this is the
           same answer the ping will confirm a second later - and the ping can still correct it. */
        try { const sp = $('streak-pill'); if (sp && !sp.hidden) sp.classList.toggle('lk-pill-open', !keptTodayNow()); } catch (e) {} } /* #371 goal_done is this session's fifth pickup, not today's total: a player who finished the goal in an earlier session must not read as done here */ state._collected = (state._collected || 0) + 1;
      /* #297 the first collect is the handover point: the walk hint has been followed, so it retires and the pill takes
         over; the city goal and the streak were held back on the first screen and come back with it. */
      if (state._collected === 1) {
        try { touch('_firstCollectMs'); } catch (e) {}
        /* #1666 HOW FAR THE FIRST PICKUP WAS FROM WHERE THE PLAYER STARTED. The hub's slot 0 sits 2.4 m ahead of the spawn, so a
           player who walks forward meets an item in about a second - but "three of four movers collected something" does not say
           whether the ones who collected nothing stopped short of the first item or never aimed at it. One number answers it, and it
           is cheaper than a feature: metres from the spawn point to the pickup, sent once, on the first collect. */
        try { const s0 = state._spawnFrom; if (s0 && Number.isFinite(p.x) && Number.isFinite(p.z)) state._firstCollectM = Math.max(0, Math.round(Math.hypot(p.x - s0.x, p.z - s0.z))); } catch (e) {}
        try { hideMoveHint(true); } catch (e) {}
        const tc0 = document.getElementById('thumb-cue'); if (tc0) tc0.hidden = true;
        const gl0 = document.querySelector('.lk-goal'); if (gl0) gl0.style.display = ''; /* the class rule beats [hidden], so the inline display is what holds it back */
        try { showVisit({ streak: state._streakN || 0 }); } catch (e) {}
      } markStep('pickup'); /* #369 the arrival record counts pickups here, at the pickup itself: the points the server holds are not the same number (pickups are awarded client-side), so deriving a count from them read 0 for a player who collected five */
      /* #1380 DECISION, not an oversight: that mark is written before the server call that can refuse the award (409 moving
         too fast, 429 collecting too fast, 410 gone), so a refused collect still marks the funnel. That is right for this
         column and wrong for the chat one, and the difference is the question being asked. A chat mark answers "did this
         player say something", which the server knows and the client only guesses; a pickup mark answers "did this player
         walk to an item and tap it", which the player has already done by the time the award is refused. This column counts
         engagement; the award is the points column and that one is server-side. Do not "fix" this to match chat. */
  if (p.slot === null) setTimeout(() => { if (account===state.account && sync===pickupSetId && pickups.includes(p) && state.city === cty && gen === state._cityGen) respawnPickup(p); }, rand(16000, 35000));
  const pending = p.slot === null && !!state.account; // slot-less (fallback) collects: the server alone decides the award, so no number until it answers
  /* #332 the exact words this pickup put in the slot, kept per pickup: a lost race can then tell whether its own praise is
     still the thing on screen, or whether the player has already moved on to another line. */
  const praiseText = pending ? null : ('+' + p.type.points + ' points · ' + itemLabel(p.type));
  if (pending) { popup('···', p.x, p.z); pushToast(itemLabel(p.type) + ' ···', 'collect', true); }
  else {
    setPoints(state.points + p.type.points);
    /* #1463b what this collect put on the counter, kept for the refusal branches: the resync below is what normally takes it
       back, and on a refusal it can fail - the 429 branch never sets apiDown, so the ping-ack recovery that reverses the
       offline case never runs on this path. Measured on the rig: one 429, one optimistic +10, and ten seconds after the
       network came back the counter still read 25 against the server's 15. */
    state._collectCredit = { seq: collectSeq, points: p.type.points };
    popup('+' + p.type.points, p.x, p.z);
    { const now = Date.now(), nm = p.type.name; // identical pickups in a burst aggregate into one refreshing toast instead of stacking duplicates
      pushToast(praiseText, 'collect');
      /* #332 the line is stamped with the pickup it belongs to: pushToast deletes every toast carrying its key, so a lost race
         that compared words would delete whatever the slot holds - and two pickups of the same item push identical words. */
      const tel = p.slot == null ? null : document.querySelector('#toasts .lk-toast[data-key="collect"]');
      if (tel) tel.dataset.slot = String(p.slot); }
  }
  { /* #93 pickup sound: pitch climbs a step with each pickup inside 2.5 s (pentatonic, max 5 steps), valuable items get a sparkle on top */
    const now = Date.now(), st = state._pkStreak && now - state._pkStreak.at < 2500 ? Math.min(4, state._pkStreak.n + 1) : 0; state._pkStreak = { at: now, n: st };
    const k = Math.pow(2, [0, 2, 4, 7, 9][st] / 12);
    chime((p.type.points >= 100 ? [523, 659, 784, 1047] : p.type.points >= 25 ? [523, 659, 784] : [523, 659]).map(f => f * k), .32);
    if (p.type.points >= 25) setTimeout(() => chime([2093 * k, 2637 * k], .12, 'sine'), 140);
  }
  if (!state.account) return;
  try {
    const r = await api('/players/' + account.playerId + '/collect', { method: 'POST', body: JSON.stringify(p.slot === null ? { item: p.type.name, city: cty } : { slot: p.slot, city: cty, x: +player.x.toFixed(2), z: +player.z.toFixed(2), nonce: p.nonce }) });
    if(account!==state.account)return;
    if (gen !== state._cityGen) { await resyncPoints(); return; } // resolved after travel: never apply the old city's response to the new city
    state._ptsSeq = (state._ptsSeq || 0) + 1; // this success is newer than any in-flight resync: a late resync must not apply over it
    if(collectSeq<(state._collectApplied||0)){resyncPoints();}
    else{state._collectApplied=collectSeq;setPoints(r.player.points);}
    /* #1583p THE TOAST SPEAKS FOR THE COLLECT THAT LANDED, NOT THE ONE THE CLIENT GUESSED. On a slot collect the praise was
       written before the request from the client's own item value, and nothing corrected it when the server awarded a different
       number: measured in the hub, answers of gained 10 and 25 sat beside a toast reading "+15 points · Hub token", while the
       counter jumped to the server's running total. A player sees a number that matches neither what they got nor the total and
       reports "no points" - and they are right, the feedback is wrong even when the award is not. Now every collect that is
       awarded refreshes the line with the server's own value, so the toast names this collect and the counter names the total. */
    { const d = r.gained; if (d > 0) { popup('+' + d, p.x, p.z); pushToast('+' + d + ' points · ' + itemLabel(p.type), 'collect', true); } }
    if (p.slot !== null && r.next) { const nx = r.next, city = cty; setTimeout(() => { if (account!==state.account || city !== state.city || gen !== state._cityGen || sync !== pickupSetId) return; removePickup(p); const t = ITEM_TYPES.find(x => x.name === nx.item); if (t) spawnPickup(slotSpot(nx), t, nx.id, nx.nonce); }, r.readyIn); }
  } catch (e) {
    if(account!==state.account)return;
    const st = e && e.status;
    /* #1479 a refused collect does not keep the day: the local count is put back and the optimistic light goes out before any
       branch below decides what to tell the player. */
    if (st) refuseCollectCredit();
    if(gen!==state._cityGen){await resyncPoints();return;} //287 stale failures cannot remove/sync pickups in a later visit
    if (st === 410) { if(gen!==state._cityGen){await resyncPoints();return;} if(!state._collectRecovery)await recoverCollecting(); return; }
    if(p.slot!==null&&st===429)pauseCollectingRate();
    if (p.slot !== null && st === 409) { removePickup(p); syncPickups();
      /* #331/#332 a lost race made the gem vanish with no words while the optimistic toast had already congratulated the player.
         The correction may only replace the line it is correcting: if this pickup's own praise is still the thing in the slot the
         player reads why, once; if anything else has taken the slot - a later pickup, a goal, a hint - the sentence is dropped and
         the score does the talking, because interrupting a player who has moved on is worse than silence. */
      const tslot = p.slot == null ? null : document.querySelector('#toasts .lk-toast[data-key="collect"]');
      /* #1424ze a 409 is not always a lost race any more: the collect's position gate answers 409 too, and telling a player
         "Someone got there first" when the server actually refused their step names a person who does not exist and hides the
         real reason. The server's own sentence wins; the race sentence is only the fallback for a 409 that carries none. */
      const words = (e && e.data && typeof e.data.error === 'string' && e.data.error.trim()) ? e.data.error : 'Someone got there first';
      /* #1583q THE PRAISE FOR A REFUSED COLLECT IS A LIE AND IT STAYS ON SCREEN. Measured with ops/rig/refusal-probe.mjs: a 409
         arriving 1.2s after the collect left the previous collect's line - "+5 points - X Layer shard" - sitting there while the
         points for THIS pickup were reversed. A player reading that reports "no points for that coin", and they are right: the
         screen said it paid. So the false line always goes. The sentence explaining why is still only spoken when this pickup's
         own praise is the newest line, which keeps the original judgment that interrupting a player who has moved on is worse than
         silence - what changes is that silence no longer leaves a lie behind. */
      if (tslot && tslot.dataset.slot === String(p.slot)) refuse(words, 'collect');
      else { if (tslot) { try { tslot.remove(); } catch (e2) {} } refuse(words, 'collect'); } } /* the resync below still drops the points the server did not award */
    else if (!st) {
      /* #1382 no answer is not a refusal and it is not an award. Offline, the POST rejects with no status, and the old code fell
         straight to apiDown + resyncPoints: the pickup stayed consumed, the praise and the points stayed on screen, and the
         player only learned it had not saved when the next successful resync quietly took the points back. Put the item back
         so nothing is actually lost, and say once that it did not save. The points are left to the resync that follows, which
         is the same path a refused collect already takes - subtracting them here would fight a resync that is in flight. */
      /* put it back the way a respawned pickup comes back (spawnPickup's own idiom), because the pop-out animation may already
         have hidden the model by the time a failed fetch returns */
      restorePickup(p);
      /* hold the next attempt: the restored item is under the player's feet, and without this the render loop collects it again
         on the next frame - the rig measured that as a 15 to 440 point run in under three seconds. Three seconds, not thirty:
         the hold is one number for the whole city, so a long one stops the player collecting any gem anywhere for its
         duration, and the guard above already handles the standing-on-it case. #1384 */
      state._collectPaused = true; /* #1391 released by the online event or any successful request, never by a clock */
      /* #1473 AND THE HOLD, BECAUSE THE PAUSE ABOVE DOES NOT HOLD ON THIS PATH. A collect whose REPLY was dropped reached the
         server, so the resync that follows SUCCEEDS - and a successful request releases _collectPaused (#1391) - so the restored gem
         was collected again on the next frame. Measured on production with the response dropped at the transport: 86 collect attempts
         in twelve seconds against a route answering fine, bounded only by the server's own limiter. The hold is the same mechanism
         the status branch uses (#1470a), and it is what the frame loop actually reads. */
      state._collectHoldUntil = Date.now() + COLLECT_RESTORE_MS;
      state.apiDown = true;
      /* #1476 NOTHING IS SAID HERE, BECAUSE NOTHING IS KNOWN HERE. A reply that never came back means the request went out and the
         answer did not: that is not "not saved" and it is not "saved". The server may have paid for this collect - measured on
         production with the reply dropped at the transport, the resync that followed returned the server's higher total - so the
         old sentence asserted a loss that had not happened. The words wait for the resync below, which is the only thing on this
         path that carries the outcome: silent when the server paid, "did not go through" when it did not, and "could not confirm"
         only when that read failed too. The gem is back either way, so a retry is safe whichever it turns out to be. */
      /* #1476a WHY THIS IS NOT CLEARED BY THE NEXT SUCCESSFUL COLLECT. It is resolved by its own seq, so a collect that succeeds
         later leaves a stale entry behind - and a stale entry cannot misfire, because `collectSeq` only ever increases and the
         resolution block tests `u.seq === collectSeq` before it reads anything else. Clearing it on success would put a second
         place in charge of a marker one place already owns, and a marker cleared by a path that did not set it is how a stale
         outcome gets read as a fresh one. If seq handling ever changes, the test in the resolution block is the thing to keep. */
      state._collectUnconfirmed = { seq: collectSeq, before: prePoints, points: pending ? null : (p.type && p.type.points) || 0 };
    }
    else if (st !== 429) {
      /* #1470 A STATUS THE CLIENT HAS NO SENTENCE FOR IS STILL A REFUSAL. 410, 429 and 409 are handled above; anything else - a 400
         "position required", a 404, a 500 - fell to `state.apiDown = true` and then the resync: the gem stayed removed from the world
         (the server never consumed the slot, so it is still live for everyone else), nothing was said, and the optimistic praise for
         it was never corrected. Measured on production with the collect answered 500 and then 400: the gem was back in 0 of 12
         samples, and the toasts, the recovery panel and the net banner were all empty. The item goes back and the player is told once,
         exactly as the offline branch above does. apiDown follows the status rather than the event: a 5xx is a server that cannot
         answer, a 400 or a 404 is one that did. */
      state.apiDown = st >= 500;
      refuse('Not saved - that one did not go through. Try again in a moment.', 'collect');
      /* #1470a the gem goes back on screen at once, and the frame loop is held off it for a moment - see COLLECT_RESTORE_MS for the
         count that made the hold necessary. `_collectPaused` is deliberately not set here: it is released by any successful request
         (#1391), which on a 500 is the resync that follows this refusal, so it cannot bound anything on this path. The hold is the
         tree's own mechanism, honoured by the collect guard, and it is a number rather than a new flag. */
      state._collectHoldUntil = Date.now() + COLLECT_RESTORE_MS;
      restorePickup(p);
    }
    const okSync = await resyncPoints(); // drop the optimistic points the server did not accept (latest-resync-wins, safe across travel)
    /* #1463b when that read cannot run, the credit this refusal never earned must not stay on the counter. A pessimistic number
       the player sees corrected is better than an optimistic one nothing will ever fix. Two guards, both facts the code already
       has: the read really failed (okSync false), and no later collect has already applied a newer server number since this one
       started (a newer apply means the number on screen is the server's and subtracting would corrupt it). #1463b SAID THE OFFLINE
       BRANCH WAS "DELIBERATELY NOT COVERED"; IT IS COVERED, AND THAT IS RIGHT. The condition below has no branch test, so it runs
       there too, and the frame says so: with the reply dropped and every resync failing, the counter went 15 -> 20 -> 15 - the
       optimistic credit added, then taken back here - while the gem was back in 12 of 12 samples. A player who was in fact paid
       sees the number go back up when the ping ack re-reads the server, so the cost of being wrong is a number that corrects
       itself rather than a phantom credit nothing reverses. Written from that measurement, not from the intent. */
    { const c = state._collectCredit;
      if (!okSync && account === state.account && c && c.seq === collectSeq && !(collectSeq < (state._collectApplied || 0))) {
        setPoints(Math.max(0, state.points - c.points));
        state._collectCredit = null;
      } }
    /* #1476 THE WORDS COME AFTER THE EVIDENCE. `resyncPoints()` above has now answered or failed, and this is the only place on the
       no-status path where the client learns what happened to the collect it could not confirm:
         - the read succeeded and the server's total includes this collect -> say nothing; the score is already right and the
           player has nothing to do;
         - the read succeeded and the total does not include it -> the collect really did not go through, and that sentence is true;
         - the read failed -> the outcome is genuinely unknown, and "could not confirm" is the only sentence that is true of both.
       `points` is null for a slot-less collect, where the client never added a number of its own and any increase at all is the
       server's own award. */
    { const u = state._collectUnconfirmed;
      if (u && u.seq === collectSeq) {
        state._collectUnconfirmed = null;
        if (!okSync) refuse('Could not confirm that one. Try again in a moment.', 'collect');
        else {
          const paid = u.points == null ? state.points > u.before : state.points >= u.before + u.points;
          if (!paid) refuse('Not saved - that one did not go through. Try again in a moment.', 'collect');
        }
      } }
  }
}
function popup(text, x, z) {
  const el = document.createElement('div');
  el.className = 'lk-popup'; el.textContent = text;
  $('labels').appendChild(el);
  _v.set(x, 2.4, z).project(camera);
  el.style.left = ((_v.x * .5 + .5) * 100) + '%';
  el.style.top = ((-_v.y * .5 + .5) * 100) + '%';
  setTimeout(() => el.classList.add('go'), 20);
  setTimeout(() => el.remove(), 1500);
}

/* ---------- input ---------- */
function worldInputOwned(){return !!state._cityBusy||!!state.graphicsDown||state.stage!=='play'||(state.panel&&state.panel!=='none')||!$('mmenu').hidden||!$('panel-gate').hidden||document.body.classList.contains('lk-ride-open')||!!($('discovery-hud')&&!$('discovery-hud').hidden&&$('discovery-question')&&!$('discovery-question').hidden);}
function bindInput() {
  const canvas = $('canvas');
  addEventListener('keydown', e => {
    if(e.key==='Escape'&&!$('panel-gate').hidden){closeGate();$('btn-gate').focus({preventScroll:true});e.preventDefault();return;}
    if(e.key==='Escape'&&document.body.classList.contains('lk-ride-open')){closeRideSheets();const rb=$('btn-ride'),tgt=rb&&rb.getBoundingClientRect().width>0?rb:$('btn-menu');tgt&&tgt.focus({preventScroll:true});e.preventDefault();return;} /* #200 Escape puts focus back on the Ride button, or on Menu when the Ride button is not rendered at this viewport */
    if(e.key==='Escape'&&state.panel&&state.panel!=='none'){setPanel('none');e.preventDefault();e.stopImmediatePropagation();return;}
    if(e.key==='Escape'&&state.transit){abortTransit();e.preventDefault();return;} // #202: Escape turns back mid-crossing, the same as the Turn back button
    if(e.key==='Tab'){
      const dialog=openDialog();
      if(dialog){
        const items=focusableIn(dialog);
        if(!items.length){e.preventDefault();dialog.focus({preventScroll:true});return;}
        const first=items[0],last=items[items.length-1],active=document.activeElement;
        /* #1424j `contains` is true when the active element IS the dialog, so focus resting on the panel container fired
           neither branch and the browser's native Shift+Tab ran from the container - which, with every other surface hidden
           under .lk-panel-open, walked focus out of the document instead of wrapping. The container is not "inside" for
           wrapping: treat it as outside so both branches wrap. */
        const inside=active&&active!==dialog&&dialog.contains(active);
        if(e.shiftKey&&(active===first||!inside)){e.preventDefault();last.focus({preventScroll:true});}
        else if(!e.shiftKey&&(active===last||!inside)){e.preventDefault();first.focus({preventScroll:true});}
      }
    }
    if(worldInputOwned())return;
    if (e.target && e.target.closest && e.target.closest('input,select,textarea,button,a,[role="button"],[contenteditable]:not([contenteditable="false"])')) { /* QA #20: after using a menu button, focus stays on it. Walking keys must still reach the world; Space and Enter stay with the button, and fields keep every key. */ const mv = /^(w|a|s|d|shift|arrowup|arrowdown|arrowleft|arrowright)$/.test(e.key.toLowerCase()) /* #253 arrows move the world too: a laptop player who taps Run and then reaches for the arrows was frozen */ && !e.target.closest('input,select,textarea,[contenteditable]:not([contenteditable="false"])'); if (mv) keys[e.key.toLowerCase()] = true; /* Vesper: after Menu > Back to game focus stays on a button, which swallowed R/C/B/E/F until a canvas click. Plain letters have no button action, so let the world shortcut letters through (never from a text field). */ if (!(/^[efcxvbnmr]$/.test(e.key.toLowerCase()) && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest('input,select,textarea,[contenteditable]:not([contenteditable="false"])'))) return; } // interactive UI owns its keyboard activation, not world shortcuts
    keys[e.key.toLowerCase()] = true;
    if (!e.repeat && state.stage === 'play' && !/INPUT|TEXTAREA/.test((e.target || {}).tagName || '')) { if (e.key.toLowerCase() === 'e') useParkedButton(); else if (e.key.toLowerCase() === 'f') toggleFP(); else if (e.key.toLowerCase() === 'c') toggleRide('car'); else if (e.key.toLowerCase() === 'x') toggleRide('scooter'); else if (e.key.toLowerCase() === 'v') toggleRide('roadster'); else if (e.key.toLowerCase() === 'b') toggleRide('boat'); else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) $('btn-ride').click(); /* #20: R opens the Ride list; Esc closes it (world keys are ignored while a sheet is open) */ else if (e.key.toLowerCase() === 'n') toggleRide('suv'); else if (e.key.toLowerCase() === 'm') toggleRide('supercar'); }
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) e.preventDefault();
  });
  addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

  // drag to look (mouse + right-half touch), left-half touch = joystick
  let drag = null, joy = null, pinch = null;
  const pinchGap = q => Math.hypot(q.a.x-q.b.x,q.a.y-q.b.y);
  const joyBase = $('joy'), joyKnob = $('joy-knob');
  canvas.addEventListener('pointerdown', e => {
    if(worldInputOwned())return;
    if (e.pointerType === 'touch' && (prefGet('lefty', '0') === '1' ? e.clientX > innerWidth * .55 : e.clientX < innerWidth * .45)) {
      if(joy)return; //273 one movement finger owns the stick until it ends
      joy = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, t0: performance.now(), jumped: false }; /* #1583e t0/jumped: a swipe-up jump needs a moment of contact and fires once per touch */
      if (state._ftp) state._ftp.pad++; /* #1645 the pad was taken: this is the pointerdown that opens the stick, the one a player makes with a thumb on the left of the screen */
      joyBase.style.left = (e.clientX - 55) + 'px'; joyBase.style.top = (e.clientY - 55) + 'px';
      joyBase.hidden = false;
      joyBase.classList.add('joy-on'); /* #1638 the pad answers the touch that creates it: it grows under the thumb and settles when the thumb lifts */
    } else {
      //615 only two right-side touch fingers zoom; a left movement finger stays independent.
      if(pinch)return;
      if(drag){
        if(e.pointerType!=='touch'||drag.type!=='touch')return;
        pinch={a:drag,b:{id:e.pointerId,type:e.pointerType,x:e.clientX,y:e.clientY},dist:cam.dist};
        pinch.gap=pinchGap(pinch);drag=null;
      }else drag = { id: e.pointerId, type:e.pointerType, x: e.clientX, y: e.clientY };
    }
    /* #1424zh a pointer that lifted before capture is an ordinary touch outcome, not an error: the run button has guarded this
       call since it was written, and this one threw an uncaught NotFoundError on the first tap of a synthetic touch.

       THE CENSUS, so the next person does not have to rebuild it. Four CALLS exist in public/: three here and one in
       public/localmap.js, and the served bundle carries the same four. (A directory-wide search for the capture method also
       returns the four lines of this comment - the sentence naming the method counts as a hit, so read the count as calls plus
       this note, not as calls.)

       HOW THE FIRST CENSUS GOT IT WRONG, because the same trap is waiting:
       - localmap.js is imported with an ABSOLUTE specifier (from '/localmap.js', the import near the top of this file), so a grep for relative imports
         misses it, and a grep of app.js alone finds three of four;
       - modules loaded as raw files (/drive-practice.js, /elysium.js and the rest) never appear in a dist search at all, so a
         bundle census alone under-counts the tree;
       - there is no source map - dist/app.js.map is 404 - so tracing a bundle hit back to its source means reading minified
         context by hand. */
    try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  });
  canvas.addEventListener('pointermove', e => {
    if(pinch&&(e.pointerId===pinch.a.id||e.pointerId===pinch.b.id)){
      const finger=e.pointerId===pinch.a.id?pinch.a:pinch.b;
      finger.x=e.clientX;finger.y=e.clientY;
      const gap=pinchGap(pinch);
      // Ignore nearly coincident starts rather than amplify tiny tracking changes.
      if(pinch.gap>=18&&gap>=8)cam.dist=clamp(pinch.dist*pinch.gap/gap,4.5,15);
    }else if (drag && e.pointerId === drag.id) {
      const dsp = Number(prefGet('dragspeed', '1')) || 1; /* list item 56: camera drag speed setting */
      cam.yaw -= (e.clientX - drag.x) * .0052 * dsp;
      cam.pitch = cam.fp && !(player && player.vkind) ? clamp(cam.pitch + (e.clientY - drag.y) * .003 * dsp, -1.25, 1.25) : clamp(cam.pitch + (e.clientY - drag.y) * .003 * dsp, .12, 1.1);
      drag.x = e.clientX; drag.y = e.clientY;
    } else if (joy && e.pointerId === joy.id) {
      const shaped = shapeStick(e.clientX - joy.x0, e.clientY - joy.y0); // #172 dead zone, then a curve up to full walk
      joy.dx = shaped.x; joy.dy = shaped.y;
      joyKnob.style.transform = 'translate(' + shaped.x * 30 + 'px,' + shaped.y * 30 + 'px)';
      /* #1583e RUN AND JUMP LIVE ON THE PAD, NOT IN BUTTONS OVER THE PLAY AREA. He asked for the floating controls gone: run is
         what a full-deflection drag already means, so it needs no second input; jump is a short upward flick. The Jump button stays
         in the menu as the fallback, because a gesture nobody can test in his hand must not be the only way to jump. */
      state.runTouch = Math.hypot(shaped.x, shaped.y) >= 0.95;
      if (shaped.y <= -0.62 && !joy.jumped && (performance.now() - (joy.t0 || 0)) > 120) { joy.jumped = true; if (state._jump) state._jump(); }
    }
  });
  const end = e => {
    if (pinch && (e.pointerId === pinch.a.id || e.pointerId === pinch.b.id)) {
      // Resume looking from the surviving finger's latest position.
      drag = e.pointerId === pinch.a.id ? pinch.b : pinch.a;
      pinch = null;
    }
    if (drag && e.pointerId === drag.id) drag = null;
    if (joy && e.pointerId === joy.id) { joy = null; joyBase.hidden = true; joyBase.classList.remove('joy-on'); joyKnob.style.transform = ''; state.runTouch = false; }
  };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end); canvas.addEventListener('lostpointercapture', end);
  canvas.addEventListener('wheel', e => { e.preventDefault(); cam.dist = clamp(cam.dist + e.deltaY * .01, 4.5, 15); }, { passive: false });
  state._joy = () => joy;
  // A released key/touch may never reach this tab after focus changes. Stop stale input on return.
  const resetInput = () => {
    for (const k of Object.keys(keys)) delete keys[k];
    state.runTouch = state.flyUp = state.flyDown = false;
    state._jumpAt = 0; state._clearRunHold?.();
    drag = joy = pinch = null; joyBase.hidden = true; joyBase.classList.remove('joy-on'); joyKnob.style.transform = '';
  };
  state._resetInput=resetInput;
  addEventListener('blur', resetInput);
  document.addEventListener('visibilitychange', () => { if (document.hidden) resetInput(); });
}

/* ---------- movement ---------- */
// #108: speedometer from one frame's real displacement. A parked vehicle must read 0:
// _px only refreshed while driving, so a collision push-out while parked left a stale
// reference and every frame divided that stale gap by one frame's dt (500+ km/h).
// Frames with no drive input contribute no speed; a jump over 8 m is a teleport
// (boarding a boat, travel) and holds the last speed instead of spiking.
function speedoKmh(prevKmh, jumpD, dt, hasV) {
  const spRaw = jumpD >= 8 ? prevKmh / 3.6 : (hasV ? jumpD / Math.max(dt, 1e-4) : 0);
  return prevKmh + (spRaw * 3.6 - prevKmh) * Math.min(1, dt * 8);
}
// #109: one swim stroke covers a minimum distance. Taps restart the on-foot start
// ramp at 0.35x, so a short tap while swimming moved ~0.05 m and the pool took
// ~85 taps to exit. A stroke fires once per press (first moving frame after idle);
// held swimming is unchanged, and inSwim / exit rules are untouched.
const SWIM_STROKE = 0.4; // metres per stroke, on top of the frame's normal swim movement
function swimStroke(vx, vz, dt, strokeStart) {
  if (!strokeStart) return [vx, vz];
  const m = Math.hypot(vx, vz) || 1, st = SWIM_STROKE / Math.max(dt, 1e-4);
  return [vx + (vx / m) * st, vz + (vz / m) * st];
}
function canJumpNow() { return !!(player && !player.vkind && !player.moving && !state.journey && !worldInputOwned()); }
function flushJump(now) { // #172 fire a buffered jump once the player is stopped, or drop it after the window
  if (!state._jumpAt) return;
  const d = jumpDecision(state._jumpAt, now || performance.now(), canJumpNow());
  state._jumpAt = d.pressedAt;
  if (!d.fire) return;
  if (myEmote === 'jump') myEmote = null; // sendEmote toggles; the Jump button always starts a hop
  sendEmote('jump');
  sfxHop(); /* #198 batch 7: the cue is on the fire, not on the press: a buffered press that never fires makes no sound */
}
function updatePlayer(dt) {
  if (!player || state.graphicsDown) return;
  if (state.transit) state.transit.tEl = (state.transit.tEl || 0) + dt; // 150h: crossing clock advances whether or not the vehicle is moving (landing beat must complete even at a stop)
  { const show = state.stage === 'play'; if (state._rideShown !== show) { state._rideShown = show; $('ride-bar').style.display = show ? 'flex' : 'none'; } }
  let ix = 0, iz = 0;
  if (keys['w'] || keys['arrowup']) iz += 1;
  if (keys['s'] || keys['arrowdown']) iz -= 1;
  if (keys['a'] || keys['arrowleft']) ix -= 1;
  if (keys['d'] || keys['arrowright']) ix += 1;
  const joy = state._joy && state._joy();
  if (joy) { ix += joy.dx; iz -= joy.dy; }
  if(worldInputOwned()){ix=iz=0;}
  if (state.journey) { ix = 0; iz = 0; if (player) player.moving = false; }
  { const tv = taxiStep(dt);taxiStatus(); if (tv) { const sn = Math.sin(cam.yaw), cs = Math.cos(cam.yaw); ix = sn * tv[1] - cs * tv[0]; iz = sn * tv[0] + cs * tv[1]; } }
  const mag = Math.hypot(ix, iz);
  player.moving = mag > .001; // #172 the stick dead zone lives in shapeStick; 0.12 used to clip that curve. Keys are still ±1.
  if (player.moving && !state._moved) { state._moved = true; try { touch('_firstMoveMs'); } catch (e) {} document.body.classList.add('lk-moved'); try { ping(); } catch (e) { /* #368 send the first-move flag at once instead of waiting for the next 4 s ping, so a player who leaves after one drag is still recorded */ } } /* #213 TAP TO TALK waits for a real first move: the mic button stays, only the words that invite a permission prompt hold back */
  if (state._jumpAt) flushJump();
  shoreGuideUpdate(performance.now()); /* #20 */
  if (!player.moving) player._sp = .35;
  const sinM = Math.sin(cam.yaw), cosM = Math.cos(cam.yaw);
  const taxiDriving = player.vkind === 'taxi' && state.taxi && state.taxi.phase === 'drive';
  // Dec 4 arcade-car physics (strong-engine pass 4): ground/water vehicles accelerate, brake harder
  // than they accelerate, drag toward their top, and COAST on release (inertia) instead of the old
  // instant full-speed/instant stop. Walking, ride-cabs, aircraft and sea/air crossings keep their
  // own tuned models - unchanged.
  const usePhys = !!player.vkind && !FLYK.has(player.vkind) && !state.transit && !taxiDriving;
  let vx = 0, vz = 0, hasV = false;
  if (usePhys) {
    const ph = VPHYS[player.vkind] || VPHYS.car, top = VEH[player.vkind].speed;
    vx = player._vx || 0; vz = player._vz || 0;
    if (player.moving) {
      ix /= Math.max(1, mag); iz /= Math.max(1, mag);
      const dx = sinM * iz - cosM * ix, dz = cosM * iz + sinM * ix;
      const rate = (vx * dx + vz * dz) < -0.5 ? ph.brake : ph.accel; // input against the motion brakes hard
      const thrustTime = effectiveThrustTime(ph.drag, dt);
      vx += (dx * rate - ph.drag * vx) * thrustTime;
      vz += (dz * rate - ph.drag * vz) * thrustTime;
      const sp = Math.hypot(vx, vz); if (sp > top) { vx *= top / sp; vz *= top / sp; }
    } else {
      const retention = Math.exp(-ph.coast * dt);
      vx *= retention; vz *= retention; // released: inertia carries the roll, drag eats it
      if (Math.hypot(vx, vz) < .15) vx = vz = 0;
    }
    player._vx = vx; player._vz = vz;
    hasV = Math.hypot(vx, vz) > .0001;
    if (hasV && !player.moving) player.moving = true; // coasting still rolls (anim, wake, presence)
  } else if (player.moving) {
    ix /= Math.max(1, mag); iz /= Math.max(1, mag);
    const swim = !player.vkind && worldData.inSwim && worldData.inSwim(player.x, player.z); // 118t: pool OR sea swim band
    const strokeStart = swim && (player._sp == null || player._sp <= .35); // #109: first moving frame after idle — a new stroke
    let run = player.vkind ? VEH[player.vkind].speed : swim ? 2.8 : ((keys['shift'] || state.runTouch) ? 8.4 : 5.4);
    if (state.transit) { // 150h: crossing pacing beats (simulated clock, so stepped probes see the same values as real play)
      const t = state.transit;
      if (t.kind === 'sea') run *= 1.5; // open-water pace: the old city-boat 9 u/s made an 87s crossing; 13.5 lands ~58s (air unchanged at 20, ~39s)
      if (t.landT != null) { t._spd = Math.max(0, 1 - (t.tEl - t.landT) / 1.4); run *= t._spd; } // landing beat: ease to a stop over ~1.4s
      else { t._spd = .35 + .65 * Math.min(1, (t.tEl || 0) / 1.2); run *= t._spd; } // takeoff beat: spool up over ~1.2s
    }
    if (taxiDriving && state.taxi.crawl) run = Math.min(run, 2.5);
    // on-foot start ramp (~0.18 s) so walking eases in; top speeds are unchanged
    if (!player.vkind) { player._sp = Math.min(1, (player._sp == null ? .35 : player._sp) + dt / .18); run *= player._sp; }
    vx = (sinM * iz - cosM * ix) * run; vz = (cosM * iz + sinM * ix) * run;
    [vx, vz] = swimStroke(vx, vz, dt, strokeStart); // #109: minimum distance per stroke
    hasV = true;
  }
  if (hasV) {
    player._px = player.x; player._pz = player.z; player._pd = player.dir;
    player.x += vx * dt; player.z += vz * dt;
    if (player.vkind) { state._routeAcc = (state._routeAcc || 0) + Math.hypot(vx, vz) * dt; if (state._routeAcc >= 20) { const m = Math.floor(state._routeAcc); state._routeAcc -= m; bumpGoal('route', null, m); } } /* #33: counts only while on a vehicle */
    const targetDir = Math.atan2(vx, vz);
    let d = targetDir - player.dir;
    while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    player.dir += d * -Math.expm1(-dt * (player.vkind ? 5 : 12));
    // banking: lean the vehicle (and rider) into turns, proportional to the turn being made; two-wheelers lean most
    { const leanK = ({ scooter: .3, bike: .3, bicycle: .25, boat: .12, plane: .22, heli: .18 })[player.vkind] || (player.vkind ? .08 : 0);
      /* #75 boats: roll 3 to 8 degrees (about 0.115 rad at most) as soon as a real turn starts, 0 when straight, none under reduced motion; same exponential easing as every other vehicle */
      const lt = player.vkind === 'boat' ? (reducedMotion() ? 0 : Math.max(-1, Math.min(1, d * 10)) * .115) : Math.max(-1, Math.min(1, d)) * leanK;
      player._lean = (player._lean || 0) + (lt - (player._lean || 0)) * Math.min(1, dt * 7); }
  }
  if (!player.moving || !player.vkind) player._lean = (player._lean || 0) * Math.max(0, 1 - dt * 7);
  if (FLYK.has(player.vkind)) {
    // limited-burst flight (fictional game values): a thrust-gas tank drains while climbing or hovering, thrust tapers when it runs low,
    // an empty tank cushions a controlled descent, and the tank refills on the ground. Landing still only happens on clear ground.
    if (player.gas == null) player.gas = 1;
    const wantUp = (keys[' '] || state.flyUp) ? 1 : 0, dn = (keys['x'] || state.flyDown) ? 1 : 0, was = player.alt || 0;
    const up = wantUp && (player.gas > FLY.minStart || was > .3) && player.gas > 0 ? 1 : 0;
    if (wantUp && !up && was <= .3 && (state.gasToastAt || 0) < Date.now()) { state.gasToastAt = Date.now() + 4000; refuse('Thrust tank too low to lift off. It refills on the ground.', 'fly'); }
    else if (was > .3 && !parkSpotClearLand(player.x, player.z) && player.gas <= FLY.reserve + .001 && (state.reserveToastAt || 0) < Date.now()) { state.reserveToastAt = Date.now() + 6000; pushToast('Low-reserve hover. Steer to clear ground to land.', 'fly'); }
    const factor = FLY.minThrust + (1 - FLY.minThrust) * Math.min(1, player.gas / FLY.taperBelow);
    let alt = was;
    if (up) alt += 9 * factor * dt; else if (dn) alt -= 9 * dt;
    else if (was > .6 && player.gas <= 0) alt -= Math.min(FLY.fall, 1 + was * .3) * dt;
    if (!up && !dn && was > 0 && was < .6) alt = 0;
    const safeHere = parkSpotClearLand(player.x, player.z);
    if (alt <= .05) { // landing: only on clear ground (never pool or water); otherwise hover
      if (safeHere) { alt = 0; if (was > .05) { const vd = -(player._vvel || 0); if (vd > 5 && prefGet('shake', '1') === '1' && !reducedMotion()) cam._shake = Math.min(.12, vd * .012); } } else { alt = Math.max(alt, 2.2); if ((was > 2.3 || dn) && Date.now() >= (state.landingToastAt || 0)) { state.landingToastAt=Date.now()+4000;refuse('No safe place to land here (pool, water or buildings). Hovering.', 'fly'); } }
    }
    player._vvel = dt > 0 ? (Math.min(40, Math.max(0, alt)) - was) / dt : 0;
    if (!state._flewToast && alt >= 10 && (player.vkind === 'plane' || player.vkind === 'heli')) { state._flewToast = true; let seen = false; try { seen = localStorage.getItem('vagroPilot') === '1'; if (!seen) localStorage.setItem('vagroPilot', '1'); } catch (e) {} if (!seen) pushToast('Pilot badge earned - your flight was logged.', 'fly'); }
    player.alt = Math.min(40, Math.max(0, alt));
    if (player.alt > .3) { // draining: climbing costs most, hovering a little; a reserve keeps the hover over unsafe ground
      const rate = (up && player.alt < 39.9) ? FLY.climbDrain : FLY.hoverDrain;
      const floor = (!safeHere && player.alt <= 2.4) ? FLY.reserve : 0;
      player.gas = Math.max(floor, player.gas - rate * dt);
      if (player.gas < .2 && !state.gasLowToast) { state.gasLowToast = true; pushToast('Thrust gas low. Land soon, thrust is fading.', 'fly'); }
    } else { player.gas = Math.min(1, player.gas + FLY.refill * dt); if (player.gas > .5) state.gasLowToast = false; }
  }
  const flying = FLYK.has(player.vkind) && (player.alt || 0) > 1.5;
  // Dec 4 air-blockage rebuild: every collider has a blocking TOP (c.h, metres). Aircraft clear a
  // collider only by flying above its top - no more global 26 m fiction. Colliders whose builders
  // have not recorded a true height yet keep the legacy 26 m roof line, so unlabeled sites behave
  // exactly as before; labeled sites (Hub towers, billboards, landmark spire) use their real heights.
  const airClear = c => flying && (player.alt || 0) > (c.h != null ? c.h : 26);
  /* #1583w the flight ceiling is explained ONCE per session, not every seven seconds: a line that repeats while you fly is the
     opposite of one mission-style line. The rule itself is unchanged, and the Menu's help carries it for anyone who wants it again. */
  const roofToast = c => { if (flying && !state._roofToastOnce) { state._roofToastOnce = true; state._roofToastAt = Date.now() + 7000; const top = c && c.h != null ? c.h : 26; pushToast(top >= 900 ? 'That landmark reaches the sky. Fly around it.' : 'Buildings block you this low. Climb past ' + top + ' m to fly over them.', 'fly'); } };
  // collisions
  const onBoat = player.vkind === 'boat' && worldData.boat;
  { // resolve collisions and the map edge together: overlapping colliders next to the edge could push each other back inside, so repeat a few passes and fall back to the last valid position
    const cols = onBoat ? worldData.boat.colliders : worldData.colliders, clampFn = onBoat ? worldData.boat.clamp : (!player.vkind && worldData.clampSwim ? worldData.clampSwim : worldData.clamp); // 118t: on-foot players may wade into the sea swim band; vehicles/taxis keep the dry clamp
    const pr = onBoat || !player.vkind ? .45 : ({ scooter: .8, bike: .9, bicycle: .55 }[player.vkind] || 1.35); // vehicles keep a wider body margin than pedestrians
    const scanCols = pad => !onBoat && worldData.colliderScan ? worldData.colliderScan(() => player, pad) : cols; //210 Prague static-block broad phase; order/live push position retained
    /* #1582f OBSTACLES ARE FREE FOR A PLAYER ON FOOT. He asked for the world's obstacles out of the way: a walk stopped by every
       building, stall and prop is the thing he keeps hitting. The push-out loop is skipped for a walking player, so the world is
       passable; the map-edge clamp below still runs, so nobody walks off the world, and vehicles keep their collisions - a taxi
       driving through a building reads as a bug, not as freedom.
       Measured with ops/rig/obstacle-probe.mjs, offline so no ping ack can pin the player (a pinned walk reads exactly like a wall -
       the first two runs of this probe measured the ping, not the resolver): aimed at a building from 6.0 u away, the player stopped
       0.45 u from its face and never entered the footprint in 1200 frames. With this line in, the same walk crosses it. */
    const FREE_ROAM = true; /* REVERT IS THIS ONE LINE: set it to false. Nothing else reads it, and both call sites keep their old
       behaviour when it is false - the push-out loop and the stuck recovery run exactly as they did before #1078. */
    const push = () => { if (FREE_ROAM && !player.vkind) return; for (const c of scanCols(pr)) {
      if (c.wallEast || c.off) continue;
      if (airClear(c)) continue; // above this collider's own roof: clear. The centre landmark carries h:999 - it blocks at any altitude, as before
      if (c.hw) { // box footprint (buildings): expand by body margin and push out along the least-penetrated axis, so corners are covered as tightly as faces
        const bdx = player.x - c.x, bdz = player.z - c.z, ex = c.hw + pr, ez = c.hd + pr;
        if (Math.abs(bdx) < ex && Math.abs(bdz) < ez) {
          if (ex - Math.abs(bdx) < ez - Math.abs(bdz)) {
            const normal = Math.sign(bdx || 1);
            player.x = c.x + normal * ex;
            if (usePhys) slideAlongContact(player, normal, 0);
          } else {
            const normal = Math.sign(bdz || 1);
            player.z = c.z + normal * ez;
            if (usePhys) slideAlongContact(player, 0, normal);
          }
          roofToast(c);
        }
        continue;
      }
      const dx = player.x - c.x, dz = player.z - c.z, dist = Math.hypot(dx, dz), min = c.r + pr;
      if (dist < min) {
        const nx = dist ? dx / dist : 1, nz = dist ? dz / dist : 0;
        player.x = c.x + nx * min;
        player.z = c.z + nz * min;
        if (usePhys) slideAlongContact(player, nx, nz);
        roofToast(c);
      }
    } };
    /* the clamp stays for everyone: it is the map edge and the waterline, and a free-roaming player must still not walk off the
       world or into the sea without the swim band. Only the collider push is skipped. */
    for (let pass = 0; pass < 4; pass++) { if (!(FREE_ROAM && !player.vkind)) push(); [player.x, player.z] = clampFn(player.x, player.z); }
    /* #1582f AND THE STUCK RECOVERY IS THE SECOND STOPPER. Even with the push-out loop skipped, this line put the player back
       where they were whenever they stood inside a collider at a 0.3 margin - so a walk into a building was undone one frame later
       and read as a wall. Measured with the probe: with the push loop bypassed the player still stopped 0.33 u from the face, and
       placing them at the building's centre ejected them in a single frame. Both lines are off for a walking player now. */
    if (!(FREE_ROAM && !player.vkind) && player._px !== undefined && Array.from(scanCols(.3)).some(c => !c.wallEast && !c.off && !airClear(c) && (c.hw ? (Math.abs(player.x - c.x) < c.hw + .3 && Math.abs(player.z - c.z) < c.hd + .3) : Math.hypot(player.x - c.x, player.z - c.z) < c.r + .3))) { player.x = player._px; player.z = player._pz; if (usePhys) { player._vx = 0; player._vz = 0; } } // the stuck-revert ignores colliders the aircraft already clears; a real stop kills momentum
  }
  if (player.vkind && !onBoat && !flying && player._px !== undefined && poolBodyHit(player.x, player.z, player.dir, player.vkind)) { player.x = player._px; player.z = player._pz; player.dir = player._pd;  if (usePhys) { player._vx = 0; player._vz = 0; } }
  if (player.vkind === 'taxi' && state.taxi && state.taxi.phase === 'drive' && player._px !== undefined && taxiBodyOffRoad(player.x, player.z, player.dir)) { player.x = player._px; player.z = player._pz; player.dir = player._pd; } // ride cabs: the whole swept body stays on the asphalt union - no field/kerb cutting at turns; blocked-frame probe + budgets in taxiStep keep progress or refuse honestly // revert heading too: turning in place can swing the body over water without moving the centre // whole oriented footprint stays off the water (was centre-point only: wheels/body visibly overhung the pond edge)
  if (player.vkind && !onBoat && !flying && player._px !== undefined && onStageRect(player.x, player.z, .6) && !onStageRect(player._px, player._pz, .6)) { player.x = player._px; player.z = player._pz;  if (usePhys) { player._vx = 0; player._vz = 0; } } // vehicles may leave but never enter the stage platform, ramp or court
  const swimming = !player.vkind && worldData.inSwim && worldData.inSwim(player.x, player.z); // 118t: pool OR sea swim band
  if (swimming !== !!state._swim) { state._swim = swimming; if (swimming) { pushToast(worldData.inSea && worldData.inSea(player.x, player.z) ? 'Swimming. Head back to the shore to get out.' : 'Swimming. Walk out any side.', 'swim', true); sfxSplash(); } } // 118t: sea-specific exit hint; #500 the entry had rings and no sound
  player.group.position.set(player.x, worldData.groundY(player.x, player.z) - (swimming ? .45 : 0), player.z);
  player.group.rotation.y = player.dir;
  if(player.group.visible)animateAvatar(player.group, dt, player.moving && !player.vkind, (keys['shift'] || state.runTouch) ? 1.4 : 1, swimming, player.vkind ? null : myEmote);
  fadeSelf(dt); /* #1585 ghost his own model inside a tree's footprint */
  splashStep(dt, player.x, player.z, swimming && player.moving);
  if (blobShadow) { const show = blobShadow._on && !player.vkind && !swimming && player.group.visible && !(player.alt > .05); blobShadow.visible = show; if (show) blobShadow.position.set(player.x, worldData.groundY(player.x, player.z) + .04, player.z); } /* #90 */
  musicTick(state.stage === 'play' && !state.transit && !state.muted && prefGet('music', '0') === '1' && document.visibilityState === 'visible', state.city);
  cityAmbienceSync(); /* #173 */
  engineSound(player.vkind, player._kmh || 0, !!player.vkind && state.stage === 'play' && !state.transit && !state.muted && prefGet('engine', '1') === '1' && document.visibilityState === 'visible');
  { /* #85 footsteps by surface: one tick per stride on foot */
    const sx = player._sx !== undefined ? Math.hypot(player.x - player._sx, player.z - player._sz) : 0; player._sx = player.x; player._sz = player.z;
    if (!player.vkind && !swimming && player.moving && state.stage === 'play' && !state.transit && prefGet('steps', '1') === '1' && sx < 3) {
      const run = !!(keys['shift'] || state.runTouch); player._stAcc = (player._stAcc || 0) + sx;
      if (player._stAcc >= (run ? 1.9 : 1.3)) { player._stAcc = 0; footstep(!!(worldData.roadAsphalt && worldData.roadAsphalt(player.x, player.z, 0)), run); }
    } else player._stAcc = 0;
  }
  syncVehicle(player);
  if (player.headlight) player.headlight.intensity = player.veh ? 30 : 0; // lit whenever the ride is out; dusk grade is the baseline look
  { const jumpD = player._px !== undefined ? Math.hypot(player.x - player._px, player.z - player._pz) : 0; // u/s actually travelled; a jump over 8 m in one frame (boarding a boat, travel) is a teleport, not speed
    player._kmh = speedoKmh(player._kmh || 0, jumpD, dt, hasV); // #108: parked frames read 0, no stale-reference spike
    player._px = player.x; player._pz = player.z; // #108: reference must track the final position every frame, or a parked push-out reads as speed
    const showSp = !!player.vkind && !FLYK.has(player.vkind) && state.stage === 'play' && !state.transit;
    if (showSp !== !!state._spOn) { state._spOn = showSp; $('speedo').style.display = showSp ? 'block' : 'none'; }
    if (showSp) { const v = Math.round(player._kmh * (speedUnit() === 'mph' ? .621371 : 1)); if (v !== state._spV) { state._spV = v; $('speedo-num').textContent = v; } } }
  updateParked(); updateGate();
  if (transitNode) { const t = state.transit, lvl = (!t || state.muted) ? 0 : (player.moving ? .04 + .08 * (t._spd == null ? 1 : t._spd) : .03); const ac2 = audio(); if (ac2) transitNode.g.gain.setTargetAtTime(lvl, ac2.currentTime, .15); } // 150i: engine/ambience swells with the crossing's own pacing, idles low, respects mute
  if (state.transit) { const bc = worldData.transit && worldData.transit.beacon; // 150: reaching the beacon completes the crossing; 150h: as a short landing beat, not an instant cut
    if (bc) { const bd = Math.hypot(player.x - bc.x, player.z - bc.z), t = state.transit;
      if (t.landT == null && bd < bc.r) { t.landT = t.tEl || 0; pushToast((t.kind === 'air' ? 'Landing in ' : 'Sailing into ') + t.label + '...', null, true); chime([330, 392, 523], .4); }
      if (t.landT != null && bd > bc.r * 2.5) { t.landT = null; } // veered away mid-beat: landing cancels, crossing continues
      if (t.landT != null && (t.tEl || 0) - t.landT > 1.5) { arriveTransit(); return; } } }

  // district detection
  const idx = state.transit ? -2 : districtAt(player.x, player.z); // Update 83: 2D partition lookup (east rectangles + coastal bands); 150: transit coords are not in any city district
  if (state.city !== 'kerala') {
    if (state.districtIdx !== -2 || state.transit) { state.districtIdx = -2; const cityName = (CITY_DEFS[state.city] || {}).name || state.city; $('dt-en').textContent = state.transit ? ((state.transit.kind === 'air' ? 'Flight to ' : 'Crossing to ') + state.transit.label) : cityName; $('dt-ml').textContent = ''; /* #398 the corner label is only worth a slot when it says something the brand bar does not: a crossing, or a district name. In a world city it only repeated the city, so it goes. */ syncDistrictTag(); } // 150: crossing label replaces the city tag mid-transit
  } else if (idx >= 0 && idx < DISTRICTS.length && idx !== state.districtIdx) {
    state.districtIdx = idx;
    const d = DISTRICTS[idx];
    $('dt-en').textContent = d[1]; $('dt-ml').textContent = ''; { const _t2 = $('district-tag'); if (_t2) _t2.hidden = false; } // #398 a real district name is what this slot is for // Dec 1: no Malayalam in the UI
    if (state.stage === 'play' && state.account) pushToast('Welcome to ' + d[1] + '!', 'district-welcome', true);
  }
}

/* #317 the corner label exists to say where you are, and the top bar is already saying it: two identical names on one
   screen is the thing that makes a game look unfinished. #398 wrote that rule but it only ran on the frame the city name
   was written, which happens before the top bar has its text, so the comparison failed once and never ran again. This
   re-checks whenever either side is set. A crossing keeps its label (it names where you are going, not where you are), and
   a real district or landmark keeps it because the top bar names the city, not the district. */
function brandCityName(id) { /* #525 the same 200-character ternary lived at the load and in the tail; the next format change would land in one of them */ return id === 'kerala' ? 'Kerala' : (innerWidth <= 520 && CITY_DEFS[id].name.includes(' - ') ? CITY_DEFS[id].name.split(' - ').pop() : CITY_DEFS[id].name); }
function syncDistrictTag() {
  try {
    if (state.transit) return;
    const tag = $('district-tag'), dt = $('dt-en'), bc = $('brand-city');
    if (!tag || !dt || !bc || tag.hidden) return;
    const a = (dt.textContent || '').trim(), b = (bc.textContent || '').trim();
    if (a && b && a === b) tag.hidden = true;
  } catch { /* cosmetic */ }
}
/* ---------- camera ---------- */
const _cr = new Raycaster(), _cd = new Vector3(), _cr2 = new Raycaster(), _cd2 = new Vector3();
/* #1583f THE CAMERA MAY NOT END UP INSIDE THE PLAYER IT FOLLOWS. Both pull-in paths below could take it to 0.45u or
   1.1u from the look target, which is the head - inside the model, where the character fills the whole frame and the
   world disappears. He saw exactly that for seconds at a time on his phone. A real distance is the floor now, and when
   geometry still blocks the view at that distance the camera goes UP AND OVER the obstruction instead of in through the
   avatar. Measured with ops/rig/camera-clearance.mjs: 720 wall-adjacent samples, minimum 0.45u, 18 of them inside the body. */
const MIN_CAM_D = 2.6;
const _vR = new Vector3(), _dR = new Vector3();
// 153: occlusion must be detected from BOTH directions. A FrontSide triangle only registers when a ray
// approaches its front, so a ray whose ORIGIN sits inside an occluder (vehicle under a canopy proxy, camera
// jammed inside a wall) exits through backfaces and misses entirely - the 149 origin-inside miss. The reverse
// ray approaches the same surfaces from outside and catches them. Returns the distance from `from` to the
// first surface crossing along the segment, or null.
function occSegment(from, dirUnit, far, oc) {
  _cr.set(from, dirUnit); _cr.far = far;
  const h = _cr.intersectObjects(oc, true)[0];
  if (h) return { d: h.distance, fwd: true };
  _cr2.set(_vR.copy(from).addScaledVector(dirUnit, far), _dR.copy(dirUnit).negate()); _cr2.far = far;
  const h2 = _cr2.intersectObjects(oc, true)[0];
  return h2 ? { d: far - h2.distance, fwd: false } : null;
}
// Update 149: driving camera occlusion - local x-ray for the driven vehicle.
// Measured (probe149occ): after mergeStatic, worldData.occluders are ghost meshes / empty group shells -
// sydney keeps its visible building geometry in ~9 merged material buckets, so fading "the blocking mesh"
// would either do nothing (ghost) or fade a whole city-wide bucket (global transparency). De-merging into
// per-cell buckets would raise draw calls against the 79a mobile perf hold. So while the view line to the
// driven vehicle is blocked, the LOCAL player's vehicle + rider render through the blocker instead:
// per-mesh material clones (shared materials untouched, remote players untouched, nothing global),
// restored on unblock / vehicle exit / mode or city change.
const occStash = new Map(); // mesh -> { orig, renderOrder }
function occXrayOn(root) {
  if (!root) return;
  root.traverse(o => {
    if (!o.isMesh || occStash.has(o)) return;
    occStash.set(o, { orig: o.material, renderOrder: o.renderOrder });
    const m = o.material.clone(); m.transparent = true; m.opacity = .85; m.depthTest = false; m.depthWrite = false;
    o.material = m; o.renderOrder = 997;
  });
}
function occRestore() {
  for (const [o, s] of occStash) { o.material.dispose(); o.material = s.orig; o.renderOrder = s.renderOrder; }
  occStash.clear();
}
//248 reusable scratch for optional shoulder checks, never shared with centered camera scratch.
let observationCardRect=null;
const shoulderBase=new Vector3(),shoulderSide=new Vector3(),shoulderCandidate=new Vector3(),shoulderMid={x:0,z:0};
const sunOffset = new Vector3(-68, 64, -36);
const shadowRight = new Vector3().crossVectors(new Vector3(0, 1, 0), sunOffset).normalize();
const shadowAxes = [shadowRight, new Vector3().crossVectors(sunOffset, shadowRight).normalize()];

function updateCamera(dt) {
  if (!player || window.__lkFreeCam) return;
  if(camera.zoom!==1){camera.zoom=1;camera.updateProjectionMatrix();}
  //247 remove only the previous optional side offset before the unchanged centered camera update.
  if(cam._sideOffset){camera.position.sub(cam._sideOffset);cam._sideOffset.set(0,0,0);}
  // Ground vehicles pull the view back as they accelerate and ease it in while coasting.
  const vehicle = player.vkind && VEH[player.vkind];
  const manualDrive = vehicle && !FLYK.has(player.vkind) && !state.transit &&
    !(player.vkind === 'taxi' && state.taxi?.phase === 'drive');
  const speed = manualDrive ? Math.hypot(player._vx || 0, player._vz || 0) :
    vehicle ? vehicle.speed : (keys.shift || state.runTouch ? 8.4 : 5.4);
  const targetSpeed = player.moving ? Math.min(1, speed / 21) : 0;
  cam._spd = targetSpeed + ((cam._spd || 0) - targetSpeed) * Math.exp(-3 * dt);
  const vk = player.vkind, big = vk && vk !== 'scooter' && vk !== 'bicycle', vm = (vk === "plane" || vk === "heli" ? 2.1 : big ? 1.3 : 1), dd = cam.dist * (cam._vm = cam._vm == null ? 1 : cam._vm + (vm - cam._vm) * (reducedMotion() ? 1 : 1 - Math.exp(-dt * 8)) /* #525 frame-rate independent like every other ease in here: the linear clamp saturated at dt >= 0.125, so on a slow phone the plane's x2.1 pulled back in one frame; exp() gives the same curve at any dt */) * (1 + (reducedMotion() ? 0 : (vk && !FLYK.has(vk) ? .12 : .18)) * (cam._spd || 0)); /* #77 ground vehicles pull back at most 12% with speed, none under reduced motion; first person ignores dd */ /* #145 the vehicle distance multiplier ramps in under ~400 ms on every mode switch (rate 8/s) instead of jumping; first mount starts at x1 (was: snapped straight to the vehicle multiplier); under reduced motion it snaps, no animation */ // pull back slightly with speed
  const swimNow = !vk && worldData.inSwim && worldData.inSwim(player.x, player.z); // 118t // avatar rides .45 lower while swimming; keep the eye with it
  if (state._ride) { /* #72 ride along: your avatar sits in a friend's ground vehicle and goes where it goes */
    const rr = remotes.get(state._ride);
    if (!rr || !rr.veh || FLYK.has(rr.vkind) || rr.vkind === 'boat' || state.transit || state.taxi || player.vkind) rideStop();
    else { player.x = rr.group.position.x + Math.sin(rr.dir + 1.5708) * .5; player.z = rr.group.position.z + Math.cos(rr.dir + 1.5708) * .5; player.dir = rr.dir; player.moving = false; player.group.visible = false; if (player.nameTag) player.nameTag.el.style.display = 'none'; }
  }
  const specR = state._spec && remotes.get(state._spec); /* #84 spectate: the camera follows a nearby friend until you move, press Stop or they leave */
  if (state._spec && (!specR || player.moving)) specStop();
  else if (specR) { cam.target.lerp(_v.set(specR.group.position.x, specR.group.position.y + 1.7, specR.group.position.z), 1 - Math.exp(-dt * 6)); }
  if (!state._spec) { const ay = worldData.groundY(player.x, player.z) + (FLYK.has(player.vkind) ? 1.7 : big ? 2.4 : 1.55) + (player.alt || 0) - (swimNow ? .45 : 0);
    cam.target.lerp(_v.set(player.x, ay, player.z), 1 - Math.exp(-dt * 6));
    /* #521 and it can never sit further from the avatar than this. A lerped target is a lag, and a lag is a camera pointed
       at where the player was; the whole rig is positioned off this point (camera.position.set relative to cam.target, then
       lookAt), so a target that has run away takes the height and the aim with it and the avatar leaves the frame entirely.
       Three metres is a little over the settled gap's worth of slack and still lets the follow feel soft. */
    const _dx = cam.target.x - player.x, _dy = cam.target.y - ay, _dz = cam.target.z - player.z, _d = Math.hypot(_dx, _dy, _dz);
    if (_d > 3) { const _k = 3 / _d; cam.target.set(player.x + _dx * _k, ay + _dy * _k, player.z + _dz * _k); } }
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  // first person applies on foot only; any vehicle temporarily renders third person and FP resumes on exit
  { // 201b: enclosed-space auto-FP (Prague nave): save the user's fp preference on entry, restore on exit; fires only on transitions, so a manual toggle while inside sticks until the next crossing
    const indoorNow = !vk && !!((worldData.indoors && worldData.indoors(player.x, player.z)) || (worldData.narrowView && worldData.narrowView(player.x, player.z)));
    if (indoorNow !== cam._indoorPrev) {
      if (indoorNow) { cam._fpSaved = cam.fp; cam._pitchSaved = cam.pitch; if (!cam.fp) { cam.fp = true; cam.pitch = worldData.narrowView && worldData.narrowView(player.x,player.z) ? .05 : clamp(cam.pitch - .3, -.85, .85); } } // 201c: settle near eye level on auto-entry, like the manual toggle
      else if (cam._fpSaved !== undefined) { cam.fp = cam._fpSaved; if (cam._pitchSaved !== undefined) cam.pitch = cam._pitchSaved; cam._fpSaved = undefined; cam._pitchSaved = undefined; } // 201c: restore the saved pitch too
      cam._indoorPrev = indoorNow;
      const vb = $('btn-view'); if (vb) { vb.classList.toggle('is-on', cam.fp); vb.setAttribute('aria-pressed', cam.fp ? 'true' : 'false'); } // 201c: keep the View button in sync with auto-FP (Main 11:14)
    }
  }
  const fpMode = cam.fp && !vk;
  if (!fpMode && cam._fpMode && cam.fp && vk && cam._pitchEase == null && cam.pitch < .3) cam._pitchEase = .42; // #145 vehicle forced us back to third person: ease, don't snap, to a usable framing
  if (cam._pitchEase != null && fpMode) cam._pitchEase = null; // Codex P2 on #148: dismounting into first person inside the ease must not keep pulling the on-foot view
  if (cam._pitchEase != null) { if (reducedMotion()) { cam.pitch = cam._pitchEase; cam._pitchEase = null; } else { cam.pitch += (cam._pitchEase - cam.pitch) * Math.min(1, dt * 10); if (Math.abs(cam._pitchEase - cam.pitch) < .005) { cam.pitch = cam._pitchEase; cam._pitchEase = null; } } } // #145 pitch ramp ~300 ms; reduced motion snaps (no animation)
  cam._fpMode = fpMode;
  if (vk && cam.fp && !cam._vehNoted) { cam._vehNoted = true; pushToast('First person pauses while you ride - it resumes when you step off.', null, true); }
  if (!vk) cam._vehNoted = false;
  player.group.visible = !fpMode && !(player.vkind && VEH[player.vkind] && VEH[player.vkind].hide); // respect per-vehicle avatar visibility, same as remote players
  if (fpMode) {
    const fx = Math.sin(cam.yaw) * cp, fy = -sp, fz = Math.cos(cam.yaw) * cp; // same forward the orbit camera looks along
    camera.position.lerp(_v.set(cam.target.x + fx * .18, cam.target.y + .12, cam.target.z + fz * .18), 1 - Math.exp(-dt * 12));
    { // gentle head bob while moving on foot on the ground; envelope eases in/out, frozen airborne or swimming
      const grounded = !(player.alt > .05) && !swimNow;
      const bobT = reducedMotion() ? 0 : (grounded && player.moving ? (keys['shift'] || state.runTouch ? 1 : .62) : 0); /* #11 no head bob (camera sway) under reduced motion */
      cam._bobA = (cam._bobA || 0) + (bobT - (cam._bobA || 0)) * Math.min(1, dt * 4);
      cam._bob = (cam._bob || 0) + dt * 8.5 * cam._bobA;
      camera.position.y += Math.sin(cam._bob * 2) * .045 * cam._bobA;
    }
    camera.lookAt(cam.target.x + fx * 4, cam.target.y + .12 + fy * 4, cam.target.z + fz * 4);
  } else {
    const ox = -Math.sin(cam.yaw) * cp * dd, oz = -Math.cos(cam.yaw) * cp * dd;
    _v.set(cam.target.x + ox, cam.target.y + sp * dd, cam.target.z + oz);
    { // camera collision: pull the camera in along the view line so it never sits inside a building or prop
      const cols = worldData.colliders; if (cols) {
        const tx = cam.target.x, tz = cam.target.z; let f = 1, rf = 1;
        // Footprint sampling is ground-only; riding uses the actual 3D occluder ray below.
        // This avoids pulling an airborne camera toward a building footprint far below it.
        /* THE FOOTPRINT THE PLAYER IS STANDING IN IS NOT AN ENTRY. He walks to a landmark to stamp it, and a landmark's
           collider is wide enough to stand inside (the X Layer Spire's is a 5.6u cylinder). Asking the pull-in about that
           footprint returned 0 - blocked at the near end of the line - so the camera was pulled onto the avatar and left
           inside the monument, screen filled with its own wall, card still saying "You are here. Pick it up.". The
           collider still stops a camera that has to pass THROUGH it; it just cannot pull in for a place the target is in. */
        const _camCols = !fpMode&&worldData.clothingVenue?worldData.clothingVenue.cameraColliders(player,cols):(worldData.camColliders || cols);
        /* #1651 THE FILTER IS BUILT ONLY WHEN SOMETHING HOLDS THE TARGET. Filtering ~400 colliders every frame allocated an array
           per frame on every phone for the one case that is rare. The scan below is not free: it makes the same ~400 footprintHolds
           calls the filter made, and when nothing holds the target it makes only those. What it saves is the ARRAY - no per-frame
           allocation on the common path - and the filter pass over the rest of the list. It still costs the scan; saying it costs
           nothing would tell the next person there is nothing left to measure here. */
        let _camList = _camCols;
        for (let _i = 0; _i < _camCols.length; _i++) { if (footprintHolds(_camCols[_i], tx, tz)) { _camList = _camCols.filter(c => !footprintHolds(c, tx, tz)); break; } }
        if(!vk)f=cameraFootprintFraction(tx,tz,_v.x,_v.z,_camList,.25,cam.target.y,_v.y); // true tops: the line clears benches and ponds overhead, buildings still block
        { const oc = worldData.occluders; if (oc && oc.length) { const seg = occSegment(cam.target, _cd.set(_v.x - tx, _v.y - cam.target.y, _v.z - tz).normalize(), dd, oc);
          if (seg && seg.fwd) rf = Math.max(MIN_CAM_D, seg.d - .6) / dd; // 153: pull-in only on a true forward crossing - with the target inside the occluder it would drag the camera inside too; #1583f the floor is a real distance, not 1.1u
          if (vk && seg && seg.d < dd - .3) { occXrayOn(player.veh); if (player.group.visible) occXrayOn(player.group); cam._occX = .35; } // 149+153: blocked while driving (either ray direction) -> x-ray the local vehicle + rider
        } }
        { const _minD = worldData.camMinDist ? worldData.camMinDist(tx, tz) : 3.4; // 201: per-city interior floor (Prague nave); absent -> 3.4 everywhere, other cities byte-identical
      const occT = (f < 1 || rf < 1) ? 1 - (f = Math.min(Math.max(Math.min(1, _minD / Math.max(dd, _minD)), f), rf)) : 0; cam._occ = (cam._occ || 0) + (occT - (cam._occ || 0)) * Math.min(1, dt * 6); if (occT > 0) _v.set(tx + (_v.x - tx) * f, cam.target.y + (_v.y - cam.target.y) * f + (vk ? 0 : (1 - f) * 1.4), tz + (_v.z - tz) * f); } // smooth the lookAt offset so passing a building edge doesn't snap the view
      } }
    { /* 189+191: terrain sight-line lift (Prague 187, Main 8:49 + 190 response): on a convex slope the
         orbit line can clip the ground and hide the avatar. 189 cleared the line to the TARGET (head
         height) only and under-lifted (a single-pass need applied at the camera end raises a sample at
         t by only t*lift); the shoulder still hid the whole body. 191: the FEET line must clear too
         (a vertical body column is visible when its lowest sight-line clears). Required lift for a
         straight line is exactly max(need/t) over samples; cap it at 3.5u and, if the cap leaves the
         line occluded, pull the camera in along the same direction (composing with the building
         pull-in above) until both lines clear, never closer than ~3.2u. yaw/dist inputs untouched;
         the per-frame recompute eases back out when the slope no longer demands it. Flat cities: both
         lines sit above groundY+.55/+.35 at every sample, never engages (verified on the postcard
         config - byte-identical still). */
      const gyT = worldData.groundY;
      if (gyT) {
        const feetY = gyT(player.x, player.z) + (player.alt || 0) + .2;
        const reqLift = () => {
          let lift = 0;
          for (let s2 = 1; s2 <= 8; s2++) {
            const t2 = s2 / 9, sx = cam.target.x + (_v.x - cam.target.x) * t2, sz = cam.target.z + (_v.z - cam.target.z) * t2;
            const g = gyT(sx, sz);
            const nH = (g + .55 - (cam.target.y + (_v.y - cam.target.y) * t2)) / t2;
            const nF = (g + .35 - (feetY + (_v.y - feetY) * t2)) / t2;
            if (nH > lift) lift = nH; if (nF > lift) lift = nF;
          }
          return lift;
        };
        let lift = reqLift();
        if (lift > 3.5) { // too much sky for a follow cam: pull in along the line instead
          const bx = _v.x - cam.target.x, by = _v.y - cam.target.y, bz = _v.z - cam.target.z;
          const minF = Math.min(.8, 3.2 / Math.max(3.2, Math.hypot(bx, by, bz)));
          let f = .85, done = false;
          for (; f >= minF - .001; f -= .15) {
            _v.set(cam.target.x + bx * f, cam.target.y + by * f, cam.target.z + bz * f);
            lift = reqLift(); if (lift <= 3.5) { done = true; break; }
          }
          if (!done) { _v.set(cam.target.x + bx * minF, cam.target.y + by * minF, cam.target.z + bz * minF); lift = reqLift(); }
        }
        if (lift > 0) _v.y += Math.min(lift, 3.5);
      } }
    cam._occX = Math.max(0, (cam._occX || 0) - dt); if (!cam._occX && occStash.size) occRestore(); // 149
    camera.position.lerp(_v, 1 - Math.exp(-dt * (camera.position.distanceTo(_v) > 6 ? 5 : 8)));
    { // transition clamp: the eased camera can still cut through an occluder mid-move (or leave the
      // vehicle hidden behind one during the transition). Keep the target->camera segment clear every
      // frame: if geometry sits between the look target and the lerped camera, pull the camera to just
      // in front of it. No new camera motion - the accepted pull-in path and easing are unchanged.
      const oc2 = worldData.occluders;
      if (oc2 && oc2.length) {
        _cd2.set(camera.position.x - cam.target.x, camera.position.y - cam.target.y, camera.position.z - cam.target.z);
        const cdist = _cd2.length();
        if (cdist > .5) {
          const seg2 = occSegment(cam.target, _cd2.normalize(), cdist, oc2); // 153: two-way - a lerped camera inside the occluder must clamp too (wall-jam first frame)
          // forward crossing: stay just in front of the surface (never pushed through it, even at close range)
          if (seg2 && seg2.fwd && seg2.d < cdist - .05) { const nf = Math.max(MIN_CAM_D, seg2.d - .6);
            camera.position.set(cam.target.x + _cd2.x * nf, cam.target.y + _cd2.y * nf, cam.target.z + _cd2.z * nf); }
        }
      } }
    { // #1583f THE FLOOR IS NOT ENOUGH ON ITS OWN. At MIN_CAM_D the wall can still sit between the head and the camera,
      // and the old answer to that was to go closer, which is the bug. Now the camera climbs instead: it steps up until the
      // head-to-camera line is clear, capped at 4u of lift, and it never comes back inside the body. Only when geometry
      // actually blocks at the floor distance, so an ordinary open-street camera is untouched.
      const oc4 = worldData.occluders;
      if (!fpMode && oc4 && oc4.length) {
        let dx = camera.position.x - cam.target.x, dy = camera.position.y - cam.target.y, dz = camera.position.z - cam.target.z;
        let dl = Math.hypot(dx, dy, dz) || 1;
        if (dl < MIN_CAM_D) { const k = MIN_CAM_D / dl; camera.position.set(cam.target.x + dx * k, cam.target.y + dy * k, cam.target.z + dz * k); dx *= k; dy *= k; dz *= k; dl = MIN_CAM_D; }
        for (let st = 0; st < 12; st++) {
          const sg = occSegment(cam.target, _cd2.set(dx, dy, dz).normalize(), dl, oc4);
          if (!sg || !sg.fwd || sg.d >= dl - .05) break;
          camera.position.y += .35; dy += .35; dl = Math.hypot(dx, dy, dz);
        }
      } }
    { // 189: the eased camera itself must stay above the terrain skin mid-move (teleports, city loads, fast drops)
      const gyC = worldData.groundY; if (gyC) { const gm = gyC(camera.position.x, camera.position.z) + .35; if (camera.position.y < gm) camera.position.y = gm; } }
    //614 lower the ordinary on-foot aim; preserve the settled stage aim and vehicle/FP branches.
    { const oc = cam._occ || 0, ahead = oc * 1.2, stageLower=!vk&&state.city!=='kerala'&&onStage(player.x,player.z)?.5:0;cam._stageLower=(cam._stageLower||0)+(stageLower-(cam._stageLower||0))*Math.min(1,dt*6);camera.lookAt(cam.target.x + Math.sin(cam.yaw) * ahead, cam.target.y + (state.city === 'kerala' ? 0 : vk ? 1.1 : .6) - cam._stageLower - oc * 1.0, cam.target.z + Math.cos(cam.yaw) * ahead); }
  }
  { const fovT = baseFov() * (1 + (reducedMotion() ? 0 : .1 * cam._spd)); // mild speed FOV stretch, smoothed
    if (Math.abs(camera.fov - fovT) > .02) { camera.fov += (fovT - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); } }
  //623 Keep the on-stage body above its own card when there is clear space below the HUD.
  // Cache the card geometry until its content, action lane or viewport changes. No camera position,
  // yaw, pitch input or distance setting is changed; only the on-stage look direction eases lower.
  {let correction=0;
   if(cam._stageClearWorld!==worldData){cam._stageClearWorld=worldData;cam._stageClearAngle=0;}
   const chip=$('stage-chip');
   if(!fpMode&&!vk&&state.city!=='kerala'&&state.stage==='play'&&!state.transit&&!state.journey&&onStage(player.x,player.z)&&!worldInputOwned()&&chip?.classList.contains('stage-controls')){
    if(!stageFrameRect){const r=chip.getBoundingClientRect();stageFrameRect={left:r.left,right:r.right,top:r.top,height:r.height};}
    camera.updateMatrixWorld();
    const r=stageFrameRect,base=player.group.position,half=.65;
    const project=(x,y,z)=>stageFramePoint.set(x,y,z).project(camera);
    const foot=project(base.x,base.y,base.z),fy=foot.y,fx=(foot.x+1)*innerWidth/2;
    const headY=project(base.x,base.y+3.2,base.z).y;
    const edgeX=(project(base.x+Math.cos(cam.yaw)*half,base.y+1.6,base.z-Math.sin(cam.yaw)*half).x+1)*innerWidth/2;
    const radius=Math.abs(edgeX-fx)+4;
    if(r.height>0&&fx+radius>r.left&&fx-radius<r.right){
     let hudBottom=0;for(const b of labelControlBounds())if(b.bottom<innerHeight*.4&&b.top>=0)hudBottom=Math.max(hudBottom,b.bottom);
     const tan=Math.tan(camera.fov*Math.PI/360),wanted=1-2*(r.top-12)/innerHeight,headLimit=1-2*(hudBottom+12)/innerHeight;
     const need=Math.atan(wanted*tan)-Math.atan(fy*tan),room=Math.atan(headLimit*tan)-Math.atan(headY*tan);
     correction=Math.max(0,Math.min(need,room,.32));
    }
   }
   cam._stageClearAngle=(cam._stageClearAngle||0)+(correction-(cam._stageClearAngle||0))*Math.min(1,dt*6);
   if(!fpMode&&!vk&&state.city!=='kerala'&&cam._stageClearAngle>1e-5)camera.rotateX(-cam._stageClearAngle);
  }
  //640 Fit the body between the HUD and portrait observation sheet. The collision-safe
  // position and manual yaw, pitch and distance stay intact; only this rendered view widens.
  {let zoom=1,correction=0;const h=$('discovery-hud'),q=$('discovery-question');
   if(cam._observationWorld!==worldData){cam._observationWorld=worldData;cam._observationZoom=1;cam._observationAngle=0;}
   if(!fpMode&&!vk&&state.stage==='play'&&innerWidth<=640&&innerHeight>innerWidth&&h&&!h.hidden&&q&&!q.hidden&&state.panel==='none'){
    camera.updateMatrixWorld();if(!observationCardRect)observationCardRect=h.getBoundingClientRect();const r=observationCardRect,base=player.group.position;
    const tan=Math.tan(camera.fov*Math.PI/360),foot=stageFramePoint.set(base.x,base.y-.2,base.z).project(camera).y;
    const head=stageFramePoint.set(base.x,base.y+3.2,base.z).project(camera).y;
    let hudBottom=0;for(const b of labelControlBounds())if(b.bottom<innerHeight*.4&&b.top>=0)hudBottom=Math.max(hudBottom,b.bottom);
    const fa=Math.atan(foot*tan),ha=Math.atan(head*tan),bottom=1-2*(r.top-12)/innerHeight,top=1-2*(hudBottom+12)/innerHeight;
    const fit=t=>Math.max(0,Math.atan(bottom*t)-fa)<=Math.atan(top*t)-ha;
    let lo=tan,hi=Math.tan(100*Math.PI/360);
    if(!fit(lo)){for(let i=0;i<12;i++){const mid=(lo+hi)/2;if(fit(mid))hi=mid;else lo=mid;}lo=hi;}
    zoom=tan/lo;correction=Math.max(0,Math.min(Math.atan(bottom*lo)-fa,.6));
   }
   cam._observationZoom=(cam._observationZoom??1)+(zoom-(cam._observationZoom??1))*Math.min(1,dt*8);
   cam._observationAngle=(cam._observationAngle||0)+(correction-(cam._observationAngle||0))*Math.min(1,dt*8);
   if(Math.abs(cam._observationZoom-1)<1e-5)cam._observationZoom=1;
   if(cam._observationAngle<1e-5)cam._observationAngle=0;
   if(!fpMode&&!vk){if(camera.zoom!==cam._observationZoom){camera.zoom=cam._observationZoom;camera.updateProjectionMatrix();}if(cam._observationAngle)camera.rotateX(-cam._observationAngle);}
  }
  //478 check the rendered world too: merged buildings can outlive their old occluder proxies.
  /* #530 the check only ever ran while riding (vk). On foot - which is every player's first seconds in a city, and most of
     their time in one - nothing between the camera and the avatar was ever lifted and the avatar was never x-rayed. Measured
     on a 4x-throttled phone viewport: occDebug().xr is 0 on foot in every state, including an arrival into Auckland with a
     structure filling the middle of the frame. The raycast and the x-ray are the same for a walking player as for a driving
     one; only the vehicle x-ray above needs a vehicle to exist, and occXrayOn() already ignores a null. */
  /* #533 REVERTED on foot, deliberately. #530 let this run while walking and the ray runs low through the street, so a bench,
     a fence, a low wall or a car could x-ray the character; on foot that look had never been seen because the path had never
     run there. The narrowing below and the shorter hold are kept, but the on-foot case goes back to no x-ray at all until it
     is proven with two frames: not ghosted past a low prop, and handled behind a building. A missing feature beats a
     character that ghosts down every street. */
  if (vk && worldData.group) {
    cam._visibleOccWait = (cam._visibleOccWait || 0) - dt;
    if (cam._visibleOccWorld !== worldData || cam._visibleOccWait <= 0) {
      cam._visibleOccWorld = worldData; cam._visibleOccWait = .15;
      const _chestY = worldData.groundY(player.x, player.z) + (player.alt || 0) + .8;
      _cd.set(player.x, _chestY, player.z).sub(camera.position);
      const distance = _cd.length();
      _cr.set(camera.position, _cd.normalize()); _cr.far = Math.max(0, distance - .5);
      worldData.group.updateWorldMatrix(true, true);
      /* #533 the ray runs from a camera 8.85 m back and about 1.6 m above the chest, so it crosses the street low: a bench,
         a fence, a low wall, a parked car or ground on a slope all sit on it. Only something that would actually hide the
         avatar counts - its own top has to be at least .6 m above the point the ray is aimed at, the avatar's chest. */
      cam._visibleOccBlocked = distance > .5 && _cr.intersectObject(worldData.group, true).some(h => {
        if (!h.object.visible || h.distance >= distance - .5) return false;
        const g = h.object.geometry; if (!g) return false;
        if (!g.boundingBox) { try { g.computeBoundingBox(); } catch (e) { return false; } }
        if (!g.boundingBox) return false;
        const mw = h.object.matrixWorld.elements, sy = Math.hypot(mw[1], mw[5], mw[9]) || 1;
        return mw[13] + g.boundingBox.max.y * sy >= _chestY + .6;
      });
    }
    /* #533 .15 s, not .35 s: at a .15 s sample cadence a .35 s hold kept the ghost up for two samples after the view was
       clear, which reads as a flicker every time the player passes something. */
    if (cam._visibleOccBlocked) { occXrayOn(player.veh); if(player.group.visible)occXrayOn(player.group); cam._occX = .15; }
  } else { cam._visibleOccBlocked = false; cam._visibleOccWorld = null; cam._visibleOccWait = 0; }
  if (cam._shake > .002) { camera.position.y += Math.sin(performance.now() * .06) * cam._shake; cam._shake *= Math.exp(-dt * 7); } else cam._shake = 0; /* #88 landing jolt decays in about half a second */
  worldData.clothingVenue?.cameraCutaway(camera,player,!fpMode&&!vk,dt);
  // Align the orthographic shadow map to whole texels as the camera follows the player.
  const shadowCam = sun.shadow.camera;
  const texel = (shadowCam.right - shadowCam.left) / sun.shadow.mapSize.x;
  sun.target.position.copy(cam.target);
  for (const axis of shadowAxes) {
    const projected = cam.target.dot(axis);
    sun.target.position.addScaledVector(axis, Math.round(projected / texel) * texel - projected);
  }
  sun.position.copy(sun.target.position).add(sunOffset);
}
function recenterView(){
 if(!player||state.stage!=='play')return;
 state._resetInput?.();cam._clueView=null;cam.yaw=player.dir;
 /* #1583j CENTRE HAS TO RE-DERIVE THE POSE, NOT NUDGE IT. He reported the toast saying "centred" while the view stayed half
    underground, and a reload fixing it - which is the signature of state that survives the action. Centre changed yaw only and
    left the camera's eased position to catch up, so a camera that had been pulled somewhere bad stayed there for as long as the
    pull-in kept re-applying. It now resets the pitch to the city's resting framing, clears the occlusion latch, and puts the
    camera on the pose this instant instead of easing toward it. A fresh city load and a centre now agree. */
 cam.pitch = restingPitch();
 cam._occ = 0; cam._occX = 0; cam._pitchEase = null; cam._spd = 0;
 if(!$('mmenu').hidden)$('btn-menu').click();
 { const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), d = cam.dist || 12;
   camera.position.set(cam.target.x - Math.sin(cam.yaw) * cp * d, cam.target.y + sp * d, cam.target.z - Math.cos(cam.yaw) * cp * d);
   { const gy = worldData && worldData.groundY; if (gy) { const gm = gy(camera.position.x, camera.position.z) + .35; if (camera.position.y < gm) camera.position.y = gm; } }
   camera.lookAt(cam.target); }
 pushToast('View centered behind your facing direction.','camera');
}
/* the framing a city opens on: the hub sits lower than the rest, and centre must land where a load lands */
function restingPitch(){ return state.city === 'elysiumhub' ? .12 : .05; }
function toggleFP() {
  cam._clueView=null;
  cam.fp = !cam.fp;
  if (cam.fp) cam.pitch = worldData.narrowView && worldData.narrowView(player.x,player.z) ? .05 : clamp(cam.pitch - .3, -.85, .85); // settle near eye level when entering first person
  else cam.pitch = cam.pitch < .3 ? .42 : clamp(cam.pitch, .12, 1.1); // hand the orbit camera a usable framing, not an FP pitch
  const b = $('btn-view'); if (b) { b.classList.toggle('is-on', cam.fp); b.setAttribute('aria-pressed', cam.fp ? 'true' : 'false'); }
}

/* ---------- remotes anim ---------- */
const splashes = []; let splashT = 0;
function splashStep(dt, x, z, on) {
  splashT -= dt;
  if (on && splashT <= 0 && splashes.length < 12) {
    splashT = .45;
    const m = new Mesh(new RingGeometry(.35, .5, 20), new MeshBasicMaterial({ color: '#e8fbff', transparent: true, opacity: .8, side: DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, worldData.groundY() + .06, z); m.userData.age = 0; scene.add(m); splashes.push(m);
  }
  for (let i = splashes.length - 1; i >= 0; i--) {
    const m = splashes[i]; m.userData.age += dt; const k = m.userData.age / .9;
    m.scale.setScalar(1 + k * 3); m.material.opacity = Math.max(0, .8 * (1 - k));
    if (k >= 1) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); splashes.splice(i, 1); }
  }
}
function updateRemotes(dt) {
  if(worldSnapshotStale)return;
  if (!worldData) return; /* #405 a frame with no world has nothing to stand a remote avatar on: the roster is kept, the placement waits */
  for (const R of remotes.values()) {
    const g = R.group;
    const dx = R.tx - g.position.x, dz = R.tz - g.position.z;
    const dist = Math.hypot(dx, dz);
    const moving = dist > .05;
    const k = R.vkind ? 3 : 7;
    if (dist > (R.vkind ? 30 : 12)) { g.position.set(R.tx, worldData.groundY(R.tx, R.tz), R.tz); }
    /* #531 exp form, not the linear clamp: Math.min(1, dt * k) saturates at dt >= 1/k, so on a frame slower than about 330 ms a remote avatar teleported to its latest position in one step and on a slow phone the whole roster converged at half rate. The same ease written by time, so the same elapsed time gives the same result at any frame rate. */
    else { const e = 1 - Math.exp(-dt * k); g.position.x += dx * e; g.position.z += dz * e; }
    g.position.y = worldData.groundY(g.position.x, g.position.z) - (!R.vkind && worldData.inSwim && worldData.inSwim(g.position.x, g.position.z) ? .45 : 0); //406 sample terrain and swim state at the interpolated body, not its future network target
    let d = R.dir - g.rotation.y;
    while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    g.rotation.y += d * Math.min(1, dt * 8);
    { const sw = !R.vkind && worldData.inSwim && worldData.inSwim(g.position.x, g.position.z); if(g.visible)animateAvatar(g, dt, moving && !R.vkind, R.run && !R.vkind ? 1.6 : 1, sw, R.vkind || worldSnapshotStale ? null : R.emote); } // 118t: remote swimmers in the sea band too
    syncVehicle(R);
  }
}

/* ---------- labels ---------- */
//333 Labels keep their avatar anchors, but use bounded screen lanes instead of overprinting.
/* #261 the mission pill and the daily line are one HUD column: a name tag that would cross either fades out the same way it already fades at the top band, and comes back when the player moves away */
let _hudRectsAt = 0, _hudRects = [];
function hudColumnRects() {
  const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  if (now - _hudRectsAt < 200 && _hudRects.length) return _hudRects;
  _hudRectsAt = now; _hudRects = [];
  for (const id of ['first-goal', 'daily-line']) {
    const e = document.getElementById(id);
    if (!e || e.hidden || e.offsetParent === null) continue;
    const b = e.getBoundingClientRect();
    _hudRects.push({ left: b.left - 4, right: b.right + 4, top: b.top - 4, bottom: b.bottom + 4 });
  }
  return _hudRects;
}
const _v2=new Vector3();
/* #1424y THE STACKING VALUE IS A TOTAL ORDER, because two players standing together give two tap targets that overlap and the one
   on top decides whose card opens. Three properties, and the third is the one that was missing:
   (1) nearer is higher, at 0.01 units of depth rather than whole units - two players half a unit apart used to tie;
   (2) two players at exactly the same distance still order, by a hash of the player id, so the answer is the same every frame and
       every run;
   (3) never by creation order. DOM order was what put the farther player on top in the overlap run: with equal z-index the last
       element appended wins, which is an accident of who joined first.
   The value stays a positive integer well inside the z-index range: 200000*1000 + 996. */
function stackValue(wx, wy, wz, camera, id) {
  const d = Math.hypot(wx - camera.position.x, wy - camera.position.y, wz - camera.position.z);
  const depth = Math.max(0, 200000 - Math.round(d * 100));
  let h = 0; const s = String(id == null ? '' : id);
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 997;
  return String(depth * 1000 + h);
}

function placeNameTag(tag,x,y,z,occupied,baseY){
 /* #1424z HOLD THE LANE DECISION. This function re-decides every frame whether the plate has a lane, so a lane that fills and frees
    for a single frame makes the name blink - measured on 21 Dec: display none and about a second later display block, same
    configuration. A name that flickers reads as a rendering fault where a missing one reads as nothing. Once placed, a plate stays
    placed for HOLD_MS even if a lane fills; once dropped for layout, it stays dropped for the same. The body predicates below are NOT
    held - a body that is off screen or behind the camera loses its name at once. */
 const HOLD_MS=300, _nowMs=(typeof performance!=='undefined'?performance.now():Date.now());
 /* #1424za HOLD THE DECISION, NOT THE GEOMETRY. Freezing the plate's last position would make the name trail its owner for up to
    HOLD_MS while they walk - a visible lag between a person and their name, which is a new artifact traded for the old one. So a held
    plate is re-placed at the LIVE anchor every frame (the same clamp the normal path uses); only whether it is shown is frozen. */
 const held=(ax,ay)=>{ if(!tag._lane||_nowMs-tag._lane.at>=HOLD_MS) return false;
   if(tag._lane.shown){ const hpx=Math.max(8+tag.width/2,Math.min(innerWidth-8-tag.width/2,ax)); tag.screen={left:hpx-tag.width/2,right:hpx+tag.width/2,top:ay-tag.height,bottom:ay};
     tag.el.style.display='block'; tag.el.style.opacity=tag._lane.op; tag.el.style.left=hpx+'px'; tag.el.style.top=ay+'px'; return true; }
   return true; };
 tag.screen=null; if(tag.hit) tag.hit.style.display='none'; /* #1424y the hit is shown only by the layout paths below */
 _v.set(x,y,z).project(camera);
 if(_v.z>1||_v.z< -1||Math.abs(_v.x)>1.1||Math.abs(_v.y)>1.1){tag.el.style.display='none';return;}
 /* #297 a chip over nothing looks broken: the head anchor can sit inside the frame while the body under it is below the
    edge or behind the camera, so the feet have to project into the frame as well before the chip draws.
    #312 the feet are at the ground UNDER the avatar, not at world y=0: projecting sea level dropped the chip for anyone
    flying, standing on a hilltop or on a roof, which is the opposite of the defect this guard was added for. */
 if (Number.isFinite(baseY)) { /* #312 no base height means no feet check: defaulting to sea level would silently drop the chip for anyone above it */
   _v2.set(x, baseY, z).project(camera);
   if(_v2.z>1||Math.abs(_v2.y)>1.05){tag.el.style.display='none';return;}
 }
 /* #1424y the body is on screen past this point, so a plate hidden from here on must leave the door open */
 /* #1424y two bodies close together give two targets that can overlap on screen, and the one that wins must be the one the
    player meant: the nearer body. DOM order would open whichever remote was created last, which is a wrong-person defect in a
    social feature - the person tapping believes they are looking at someone else. The stacking value comes from the distance to
    the camera, so the nearest is on top and the tie is broken by geometry rather than by insertion order.
    Two rules this value obeys: the plate and the hit target SHARE it, so the name you can see and the target you can tap are the
    same player when two of them overlap; and it is floored at zero, because a negative z-index puts an element behind the page
    background rather than at the back of the stack. The floor does not lean on the far plane staying at 900. */
 /* #1424y the stacking value is plain arithmetic, not a Vector3: this function is read out of the bundle by tests that run it
    with the handful of globals it needs, and a scratch vector is one more thing a reader has to fake. Same number: distanceTo is
    Euclidean. */
 const stack=stackValue(x,y,z,camera,tag&&tag.el&&tag.el.dataset?tag.el.dataset.pid:'');
 tag.el.style.zIndex=stack;
 const showHit=(ax,ay)=>{ const h=tag.hit; if(!h) return; const w=44;
   h.style.zIndex=stack;
   h.style.display='block'; h.style.left=Math.max(0,Math.min(innerWidth-w,ax-w/2))+'px'; h.style.top=Math.max(0,Math.min(innerHeight-w,ay-w/2))+'px'; };
 const text=tag.el.textContent,measureKey=text+'|'+innerWidth;
 if(tag._nameMeasure!==measureKey){
  tag.el.style.display='block';tag.el.style.visibility='hidden';tag.el.style.maxWidth=Math.min(240,innerWidth-16)+'px';
  tag.width=tag.el.offsetWidth;tag.height=tag.el.offsetHeight;tag._nameMeasure=measureKey;tag.el.style.visibility='';
 }
 const anchorX=(_v.x*.5+.5)*innerWidth,anchorY=(-_v.y*.5+.5)*innerHeight;
 /* #1424y THE DOOR IS NOT A FUNCTION OF LAYOUT. Three predicates, deliberately different: bodyVisible = on screen (the two returns
    above) and, once the sweep lands, not occluded; plateVisible = bodyVisible and the layout fits; doorLive = bodyVisible alone.
    So the door is placed here, the moment the body is known to be on screen, and nothing below this line can take it away - not the
    48px edge clamp, not the HUD band, not lane exhaustion. Those three are deliberate divergences where the name hides and the body
    does not, and with the door as its own element that is now correct. The hit is never pushed into `occupied`: an invisible tag
    reserving a lane would trade one defect for another (#599). */
 showHit(anchorX,anchorY);
 const px=Math.max(8+tag.width/2,Math.min(innerWidth-8-tag.width/2,anchorX));
 if(Math.abs(px-anchorX)>48){if(held(anchorX,anchorY))return;tag._lane={shown:false,at:_nowMs};tag.el.style.display='none';return;}
 const fadeTop=118,fadeEnd=78; const hudRects=hudColumnRects(); /* #236 a name tag fades out as it rises into the mission pill's band instead of being sliced by it */
 for(const rise of[0,tag.height+6,(tag.height+6)*2]){
  const py=anchorY-rise,r={left:px-tag.width/2,right:px+tag.width/2,top:py-tag.height,bottom:py};
  if(r.bottom>innerHeight-8||occupied.some(q=>r.left<q.right+6&&r.right>q.left-6&&r.top<q.bottom+6&&r.bottom>q.top-6))continue;
  let op=r.top>=fadeTop?1:(r.top-fadeEnd)/(fadeTop-fadeEnd); const hudNear=hudRects.some(q=>r.left<q.right+6&&r.right>q.left-6&&r.top<q.bottom+24&&r.bottom>q.top-24); if(hudRects.some(q=>r.left<q.right+6&&r.right>q.left-6&&r.top<q.bottom+6&&r.bottom>q.top-6))op=0; else if(hudNear)op=Math.min(op,.34); /* #276 two tiers: near the HUD column dims to a third so you keep track of who is in front of you, crossing the pill or the goal line hides */ if(op<=0)continue;
  tag.screen=r;tag.el.style.display='block';/* #599 a tag the stylesheet keeps hidden must not reserve a screen lane: your own name tag is hidden on every device (#235), and its invisible lane was exactly the one a player standing next to you needed, so the name of the person in front of you was dropped instead of moved up */if(getComputedStyle(tag.el).display!=='none')occupied.push(r);tag.el.style.opacity=op>=1?'':op.toFixed(2);tag.el.style.left=px+'px';tag.el.style.top=py+'px';tag._lane={shown:true,at:_nowMs,op:tag.el.style.opacity};return;
 }
 /* #1424za the lane-exhaustion path is the crowd case and the one that actually flickers: a control rect or another plate owning every
    candidate lane for a frame. It holds like the clamp path does, and it is the reason the hold exists. */
 if(held(anchorX,anchorY))return; tag._lane={shown:false,at:_nowMs}; tag.el.style.display='none'; /* #1424y no free lane for the plate; the door was placed above and stays */
}
// Shared layout cache for control lanes. Label DOM writes do not invalidate it.
let labelBoundsCache=null,labelBoundsObserver=null,labelBoundsResize=null,labelBoundsNodes=[];
function labelControlBounds(){
 const selector='#ride-bar>button,.lk-hud,.lk-goal,#landmark-hint,#map-marker',nodes=[...document.querySelectorAll(selector)];
 if(!labelBoundsObserver){labelBoundsObserver=new MutationObserver(()=>{labelBoundsCache=null;});labelBoundsResize=new ResizeObserver(()=>{labelBoundsCache=null;});labelBoundsObserver.observe(document.body,{attributes:true,attributeFilter:['class','style']});addEventListener('resize',()=>{labelBoundsCache=null;});addEventListener('scroll',()=>{labelBoundsCache=null;},true);}
 if(nodes.length!==labelBoundsNodes.length||nodes.some((n,i)=>n!==labelBoundsNodes[i])){labelBoundsObserver.disconnect();labelBoundsResize.disconnect();labelBoundsObserver.observe(document.body,{attributes:true,attributeFilter:['class','style']});for(const ancestor of document.querySelectorAll('#play,#ride-bar'))labelBoundsObserver.observe(ancestor,{attributes:true});for(const node of nodes){labelBoundsObserver.observe(node,{attributes:true,childList:true,subtree:true,characterData:true});labelBoundsResize.observe(node);}labelBoundsNodes=nodes;labelBoundsCache=null;}
 if(labelBoundsObserver.takeRecords().length)labelBoundsCache=null;
 if(labelBoundsCache)return labelBoundsCache;
 const bounds=[];for(const el of nodes){if(el.hidden)continue;const style=getComputedStyle(el);if(style.display==='none'||style.visibility==='hidden')continue;const r=el.getBoundingClientRect();if(r.width&&r.height)bounds.push({left:r.left,right:r.right,top:r.top,bottom:r.bottom});}
 return labelBoundsCache=bounds;
}
function updateLabels() {
  camera.updateMatrixWorld();
  const occupied=[];
  for(const id of ['world-connection','stage-chip','taxi-status','football-practice','drive-practice','outing-handoff']){
    const el=$(id);if(!el||el.hidden)continue;const style=getComputedStyle(el);if(style.display==='none'||style.visibility==='hidden')continue;
    const r=el.getBoundingClientRect();if(r.width&&r.height)occupied.push({left:r.left,right:r.right,top:r.top,bottom:r.bottom});
  }
  occupied.push(...labelControlBounds());
  const ordered=[...remotes.entries()].sort((a,b)=>{const d=r=>r.group.position.distanceToSquared(camera.position);return d(a[1])-d(b[1])||String(a[0]).localeCompare(String(b[0]));});
  for(const[,R]of ordered){const sw=!R.vkind&&worldData.inSwim&&worldData.inSwim(R.group.position.x,R.group.position.z);placeNameTag(R.tag,sw?R.group.position.x+Math.sin(R.dir)*.8:R.group.position.x,R.group.position.y+(sw?1.7:3.25),sw?R.group.position.z+Math.cos(R.dir)*.8:R.group.position.z,occupied,R.group.position.y);}
  if(player?.nameTag){const fpNow=cam.fp&&!player.vkind;if(fpNow){player.nameTag.screen=null;player.nameTag.el.style.display='none';}else{const swm=!player.vkind&&worldData.inSwim&&worldData.inSwim(player.x,player.z);placeNameTag(player.nameTag,swm?player.x+Math.sin(player.dir)*.8:player.x,player.group.position.y+(swm?1.7:3.25),swm?player.z+Math.cos(player.dir)*.8:player.z,occupied,player.group.position.y);}}
  /* #78 speech bubbles: a nearby player's new chat line shows over their head for 6 s (display only) */
  for(const[,R]of remotes){if(!R.bub)continue;if(Date.now()>R.sayT||(player&&Math.hypot(R.group.position.x-player.x,R.group.position.z-player.z)>30)){R.bub.el.remove();R.bub=null;continue;}placeLabel(R.bub,R.group.position.x,R.group.position.y+3.95,R.group.position.z,.82,occupied);}
  // pickup labels: only the 3 nearest within 28 units, and never clipped at the screen edge (they used to pile up and overflow on phones)
  const near = [];
  for (const p of pickups) {
    if (!p.alive) { continue; }
    const dx = p.x - camera.position.x, dz = p.z - camera.position.z, d2 = dx * dx + dz * dz;
    const pdx = player ? p.x - player.x : 99, pdz = player ? p.z - player.z : 99;
    if (d2 > 784 || pdx * pdx + pdz * pdz < 30.25) p.label.el.style.display = 'none'; else near.push([d2, p]);
  }
  /* #285 phones hide every pickup label (#196), which left pickups anonymous. Keep the rule, but let the nearest one within 12 m through so a player can read what they are walking onto. */
  let nearOne = null, nearD = 1e9;
  if (player) for (const p of pickups) { if (!p.alive) continue; const d = Math.hypot(p.x - player.x, p.z - player.z); if (d >= 5.5 && d < 12 && d < nearD) { nearD = d; nearOne = p; } /* 5.5 m is the existing 'you are on top of it' cut, so the label the player can actually read is the one chosen */ }
  for (const p of pickups) { if (p.label && p.label.el) p.label.el.classList.toggle('is-near', p === nearOne); }
  near.sort((a, b) => a[0] - b[0]);
  let shown=0;for(const [,p] of near){if(shown<3){placeLabel(p.label,p.x,p.model.position.y+1.05,p.z,p===nearOne?1:.82,occupied);if(p.label.screen)shown++;}else p.label.el.style.display='none';}
}

/* ---------- stage: perform + watch ---------- */
const onStage = (x, z) => { const s = worldData.stage; return !!(s && Math.abs(x - s.x) < s.w / 2 && Math.abs(z - s.z) < s.d / 2); };
const stageSpots = new Map(); // remoteId -> spotlight cone
let mySpot = null;
function makeSpot() {
  const m = new Mesh(new ConeGeometry(2.2, 9, 20, 1, true),
    new MeshBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: .16, side: DoubleSide, depthWrite: false }));
  m.rotation.x = Math.PI; // wide end down
  return m;
}
function stageChipEl() {
  let el = document.getElementById('stage-chip');
  if (!el) {
    el = document.createElement('div'); el.id = 'stage-chip';
    el.style.display = 'none';
    document.body.appendChild(el);
  }
  return el;
}
let stageT = 0, stageDanceChoice='dance', stageFrameRect=null;
const stageFramePoint=new Vector3();
addEventListener('resize',()=>{stageFrameRect=null;observationCardRect=null;});
function clearStageEffects() {
  for(const m of stageSpots.values()){scene.remove(m);m.geometry.dispose();m.material.dispose();}stageSpots.clear();
  if(mySpot){scene.remove(mySpot);mySpot.geometry.dispose();mySpot.material.dispose();mySpot=null;}
}
function stageTick(dt) {
  const wb = worldData && worldData.stage && worldData.stage.beams;
  if (wb && !reducedMotion()) { const t = performance.now() / 1000; for (let i = 0; i < wb.length; i++) { wb[i].rotation.x = .55 + Math.cos(t * .45 + i * 1.7) * .22; wb[i].rotation.z = Math.sin(t * .6 + i * 2.1) * .5; } }
  if (performance.now() - liveShowT > 15000) { liveShowT = performance.now(); pollLiveShow(); }
  stageT -= dt; if (stageT > 0) return; stageT = .3;
  if(player){
  const hopNow = performance.now();
  if (myEmote && ((myEmote !== 'sit' && hopNow - myEmoteAt > (myEmote === 'jump' ? 3500 : DANCES.includes(myEmote) ? 8000 : 4000)) || (player.moving && !(myEmote === 'jump' && jumpHopActive(myEmoteAt, hopNow))) || player.vkind)) { myEmote = null; }
  syncLocalEmoteTag();
  if (myEmote !== state._emoBtn) { state._emoBtn = myEmote; document.querySelectorAll('[data-emote]').forEach(b => b.classList.toggle('lk-on', b.dataset.emote === myEmote)); const sb2 = $('btn-sit'); if (sb2) sb2.classList.toggle('is-on', myEmote === 'sit'); }
  }
  const chip = stageChipEl();
  if (!worldData.stage || !player) { clearStageEffects();chip.style.display = 'none'; return; }
  for(const [id,m] of stageSpots)if(!remotes.has(id)){scene.remove(m);m.geometry.dispose();m.material.dispose();stageSpots.delete(id);}
  { // group dancing: count nearby players doing the same move; they already share one beat clock
    let n = 0; if (!worldSnapshotStale && myEmote && DANCES.includes(myEmote)) { n = 1; for (const R of remotes.values()) if (R.emote === myEmote && !R.vkind && Math.hypot(R.group.position.x - player.x, R.group.position.z - player.z) < 12) n++; }
    if (n !== state._crew) { if (n > 1) pushToast('In sync with ' + (n - 1) + ' other dancer' + (n > 2 ? 's' : '') + '.', 'dance', true); state._crew = n; }
  }
  const mePerforming = onStage(player.x, player.z) && DANCES.includes(myEmote);
  const performers = [];
  for (const [id, R] of remotes) {
    const perf = !worldSnapshotStale && !R.vkind && onStage(R.group.position.x, R.group.position.z) && DANCES.includes(R.emote);
    if (perf) performers.push(R);
    if (perf && !stageSpots.has(id)) { const m = makeSpot(); scene.add(m); stageSpots.set(id, m); }
    if (!perf && stageSpots.has(id)) { scene.remove(stageSpots.get(id)); stageSpots.get(id).geometry.dispose(); stageSpots.get(id).material.dispose(); stageSpots.delete(id); }
  }
  for (const [id, R] of remotes) { const m = stageSpots.get(id); if (m) m.position.set(R.group.position.x, R.group.position.y + 5.6, R.group.position.z); }
  if (mePerforming && !mySpot) { mySpot = makeSpot(); scene.add(mySpot); }
  if (!mePerforming && mySpot) { scene.remove(mySpot); mySpot.geometry.dispose(); mySpot.material.dispose(); mySpot = null; }
  if (mySpot) mySpot.position.set(player.x, player.group.position.y + 5.6, player.z);
  const s = worldData.stage;
  const nearStage = Math.hypot(player.x - s.x, player.z - s.z) < 34;
  const groups=worldSnapshotStale?[]:stageGroups(remotes.values(),s),canDance=onStage(player.x,player.z)&&!player.vkind;
  const joinGroup=canDance?groups.find(g=>g.move!==myEmote):null;
  let text='',moves=[];
  if (mePerforming) {
    let watching = 0;
    for (const R of remotes.values()) if (!onStage(R.group.position.x, R.group.position.z) && Math.hypot(R.group.position.x - s.x, R.group.position.z - s.z) < 30) watching++;
    const matching=groups.find(g=>g.move===myEmote)?.count||0;
    text=worldSnapshotStale?danceName(myEmote)+' · nearby updates paused':danceName(myEmote)+' · '+(matching+1)+' dancing · '+watching+' nearby';moves=['stop'];
  } else if (!worldSnapshotStale && performers.length && nearStage && !onStage(player.x,player.z)) {
    text=performers.map(R=>R.name||'A nearby player').join(', ')+' is performing';moves=['clap'];
  } else if (nearStage && onStage(player.x, player.z) && !player.vkind) {
    text=(liveShow?liveShow.title+' is on - ':'')+'You are on stage'+(worldSnapshotStale?' · nearby updates paused':'');moves=['start'];
  } else if (nearStage && liveShow) {
    text=liveShow.title+' is on - hosted by '+liveShow.host.name;
  }
  // Keep the same buttons across periodic ticks so a held pointer does not lose its target.
  const key=JSON.stringify([text,moves,canDance,joinGroup,worldSnapshotStale,state._cityGen]);const chipWorld=worldData;
  if(chip.dataset.content!==key){
    stageFrameRect=null;chip.dataset.content=key;chip.replaceChildren();chip.classList.toggle('stage-controls',canDance);chip.classList.toggle('stage-has-group',!!joinGroup);const label=document.createElement('span');label.className='stage-status';label.textContent=text;chip.append(label);
    if(canDance){
      const view=document.createElement('button');view.type='button';view.className='stage-view';view.textContent='Frame stage';view.setAttribute('aria-label','Frame the performer from the audience side. Drag to adjust afterward.');view.onclick=()=>{if(worldData!==chipWorld||!player||player.vkind||state.stage!=='play'||state.transit||state.journey||!onStage(player.x,player.z)||worldInputOwned())return;state._resetInput?.();if(cam.fp)toggleFP();cam.yaw=Math.PI;cam.pitch=.3;cam.dist=10;};chip.append(view);
      const select=document.createElement('select');select.setAttribute('aria-label','Stage dance style');select.id='stage-dance-style';
      for(const move of STAGE_DANCES){const o=document.createElement('option');o.value=move;o.textContent=danceName(move);select.append(o);}select.value=stageDanceChoice;select.onchange=()=>{stageDanceChoice=select.value;};chip.append(select);
      if(mePerforming){const change=document.createElement('button');change.textContent='Change';change.className='stage-change';change.type='button';change.onclick=()=>{if(worldData===chipWorld&&state.stage==='play'&&!state.transit&&!state.journey&&!player.vkind&&onStage(player.x,player.z)&&stageDanceChoice!==myEmote)sendEmote(stageDanceChoice);};chip.append(change);}
      if(joinGroup){const join=document.createElement('button');join.type='button';join.textContent='Join '+danceName(joinGroup.move)+' ('+joinGroup.count+')';join.dataset.stageMove='join';join.onclick=()=>{if(worldSnapshotStale||worldData!==chipWorld||state.stage!=='play'||state.transit||state.journey||player.vkind||!onStage(player.x,player.z))return;const fresh=stageGroups(remotes.values(),worldData.stage).find(g=>g.move===joinGroup.move);if(!fresh){refuse('That dance ended. Choose a move or wait for the next one.','stage');return;}stageDanceChoice=fresh.move;if(myEmote!==fresh.move)sendEmote(fresh.move);};chip.append(join);}
      const note=document.createElement('small');note.className='stage-note';note.id='stage-timing-note';note.textContent=worldSnapshotStale?'8s moves · nearby updates paused':'8s moves · shared beat · updates may lag';chip.append(note);select.setAttribute('aria-describedby','stage-timing-note');
    }
    for(const move of moves){const b=document.createElement('button');b.type='button';b.dataset.stageMove=move;b.className='stage-primary';b.textContent=move==='stop'?'Stop':move==='clap'?'Clap':move==='start'?'Start dance':danceName(move);
      b.onclick=()=>{if(worldData!==chipWorld||state.stage!=='play'||state.transit||state.journey||!player||!worldData.stage)return;
        if(move==='clap'){if(!onStage(player.x,player.z)&&Math.hypot(player.x-worldData.stage.x,player.z-worldData.stage.z)<34)sendEmote('clap');}
        else if(onStage(player.x,player.z)&&!player.vkind){if(move==='stop'){if(DANCES.includes(myEmote))sendEmote(myEmote);}else sendEmote(move==='start'?stageDanceChoice:move);}
      };chip.append(b);
    }
  }
  chip.style.display=text?(canDance?'grid':'flex'):'none';
}
let liveShow = null, liveShowT = 0;
let liveShowSeq=0,liveShowPending=false;
async function pollLiveShow() {
  if(liveShowPending)return;
  const seq=++liveShowSeq,city=state.city,gen=state._cityGen;
  if (state.stage !== 'play' || state.transit) { liveShow = null; return; }
  liveShowPending=true;
  try { const d = await boundedRead('/events?city=' + encodeURIComponent(city || 'kerala')); if(seq!==liveShowSeq||city!==state.city||gen!==state._cityGen||state.transit)return;liveShow = d.stage ? (d.events.find(e => e.status === 'live') || null) : null; } catch { if(seq===liveShowSeq&&city===state.city&&gen===state._cityGen)liveShow = null; }finally{liveShowPending=false;}
}

let drivePractice=null,drivePracticeLoad=null;function drivePracticeTick(dt){if(!drivePractice){if(!drivePracticeLoad)drivePracticeLoad=loadChunk(import('/drive-practice.js')).then(m=>{drivePractice=m.createDrivePractice({onMap:()=>setPanel('localmap'),getWorld:()=>worldData,getPlayer:()=>player,isPlaying:()=>state.stage==='play'&&!state.transit&&!state.journey&&!state.taxi,blocked:taxiBlockedAt,segmentClear:taxiClearLine,scene:()=>scene});}).catch(()=>{drivePracticeLoad=null;});return;}drivePractice.tick(dt);
 /* #83 best time: when a practice run finishes, keep the fastest run on this device (no points, no server) */
 {const sn=drivePractice.snapshot;if(sn.done&&!state._dpDone){state._dpDone=true;const t=Math.round(sn.elapsed*10)/10;let best=0;try{best=+localStorage.getItem('lk.dp.best.'+sn.kind)||0;}catch{}if(t>0){const nb=!best||t<best;if(nb)try{localStorage.setItem('lk.dp.best.'+sn.kind,String(t));}catch{}pushToast('Run time '+t+' s'+(nb?' - new best!':' (best '+best+' s)'),'dprace');}}else if(!sn.done)state._dpDone=false;}
}
const clothingAction=document.createElement('button');clothingAction.id='btn-venue-look';clothingAction.type='button';clothingAction.className='lk-ridebtn';clothingAction.textContent='Try styles';clothingAction.hidden=true;clothingAction.setAttribute('aria-label','Try free clothing at the Style Pavilion');$('ride-bar').append(clothingAction);
function nearClothingVenue(){const q=worldData?.clothingVenue;return q&&player&&state.stage==='play'&&!state.transit&&!state.journey&&!state.taxi&&!player.vkind&&(player.alt||0)<.3&&Math.hypot(player.x-q.x,player.z-q.z)<5;}
clothingAction.onclick=()=>{if(nearClothingVenue()&&!worldInputOwned()){setPanel('look');outing.record('fitting');safeSfx(sfxFitting);}}; /* #520 */
function clothingVenueTick(){const h=!nearClothingVenue()||worldInputOwned();if(clothingAction.hidden!==h)clothingAction.hidden=h;} /* #204: only write when it changes */
let football=null,footballLoad=null;function footballTick(dt){if(!football){if(!footballLoad)footballLoad=loadChunk(import('/football.js')).then(m=>{football=m.createFootball({getWorld:()=>worldData,getPlayer:()=>player,getCity:()=>state.city,isPlaying:()=>state.stage==='play'&&!state.transit&&!state.journey,scene:()=>scene,onGoal:field=>{footballVisit.recordGoal(field);goalBurstAtEnd(field);chime([523,659,784,1047],.35);},onKick:()=>sfxThud(),onCelebrate:(field,sg)=>goalBurstEnd(field,sg),onMessage:t=>pushToast(t,'football')});}).catch(()=>{footballLoad=null;});return;}football.tick(dt);}

/* ---------- main loop ---------- */
let lastT = 0,discoveryCollectionView=false;
const discovery=createDiscovery({onLook:target=>{
 if(!player||player.vkind||state.stage!=='play'||state.panel!=='none'||state.transit||state.journey||!Number.isFinite(target.x)||!Number.isFinite(target.y)||!Number.isFinite(target.z))return;
 const dx=target.x-player.x,dz=target.z-player.z;if(Math.hypot(dx,dz)<.1)return;
 const prior={fp:cam.fp,yaw:cam.yaw,pitch:cam.pitch},w=worldData,p=player,anchor={x:p.x,z:p.z},token={};
 state._resetInput?.();if(!cam.fp)toggleFP();cam.yaw=bearingTo(target.x,target.z);
 const eyeY=worldData.groundY(player.x,player.z)+1.67+(player.alt||0);cam.pitch=clamp(-Math.atan2(target.y-eyeY,Math.hypot(dx,dz)),-1.25,1.25);cam._clueView=token;
 const available=()=>cam._clueView===token&&worldData===w&&player===p&&cam.fp&&!player.vkind&&state.stage==='play'&&!state.transit&&!state.journey&&!state.taxi&&Math.hypot(player.x-anchor.x,player.z-anchor.z)<.15;
 pushToast('Clue view. Drag to adjust. Back to question restores your previous view.','camera');
 return {available,restore:()=>{if(!available())return false;state._resetInput?.();if(cam.fp!==prior.fp)toggleFP();cam.yaw=prior.yaw;cam.pitch=prior.pitch;cam._clueView=null;return true;}};
},onInspect:()=>state._resetInput?.(),getViewYaw:()=>cam.yaw,getPlayer:()=>player,getWorld:()=>worldData,getCity:()=>state.city,onMap:()=>setPanel('localmap'),onReveal:(seen,finished,trail)=>{
 if(seen.length)outing.record('story');
 localMap.clearCompletedDiscovery();
 discoveryCollectionView=false;appendDiscoveryCollection(false);
 $('discovery-trail-name').textContent=discovery.city==='cairo'?"THE PAPER-MAKER'S ENVELOPE":discovery.city==='london'?"THE TIMEKEEPER'S LETTER":discovery.city==='paris'?"THE GARDENER'S SKETCHBOOK":discovery.city==='tokyo'?"THE LANTERN-MAKER'S PAPER LIGHT":discovery.city==='sydney'?"THE STAGEHAND'S PAPER BOAT":"BRIDGE KEEPER'S TRAIL";const body=$('discovery-stories');body.replaceChildren();for(const [i,item] of trail.entries()){const card=document.createElement('section'),h=document.createElement('h3'),p=document.createElement('p');h.textContent=(item.found?'Found · ':item.current?'Next · ':'Locked · ')+item.title;p.textContent=item.found?seen[i].story:item.current?item.clue:'Find the earlier fragment to reveal this story.';card.className='discovery-journal-card';card.append(h,p);if(item.found){const note=document.createElement('p');note.className='discovery-observation';note.textContent='You noticed: '+seen[i].observation;card.append(note);}body.append(card);}if(finished){const ending=document.createElement('section'),h=document.createElement('h3'),p=document.createElement('p');ending.className='discovery-journal-card discovery-ending';h.textContent=discovery.city==='cairo'?"The paper-maker's last fold":discovery.city==='london'?"The timekeeper's last line":discovery.city==='paris'?"The gardener's last page":discovery.city==='tokyo'?"The lantern-maker's last note":discovery.city==='sydney'?"The stagehand's last note":"The keeper's last note";p.textContent=discovery.ending;ending.append(h,p);body.append(ending);}
 $('discovery-summary').textContent=finished?'Complete: all three fragments found. Session only; no points or stamps.':seen.length+' / 3 fragments found. Continue shows a direct bearing, not a walking route. Session only; refresh clears this trail. No points or stamps.';$('discovery-continue').textContent=finished?'Back to the world':'Continue trail · show next bearing';setPanel('discovery');$('panel-discovery').scrollTop=0;$('discovery-continue').focus({preventScroll:true});
}});
new ResizeObserver(()=>{observationCardRect=null;}).observe($('discovery-hud'));
// One browser-session collection across the five existing public-world walks. No storage or rewards.
function appendDiscoveryCollection(archive){
 let box=$('discovery-collection');if(!box){box=document.createElement('section');box.id='discovery-collection';}box.replaceChildren();box.classList.toggle('is-trail-entry',!archive);
 // Keep the next walk action above the full journal; the collection page keeps its own layout.
 if(archive){$('discovery-summary').after(box);$('discovery-stories').after($('discovery-continue'));}else{$('discovery-summary').after($('discovery-continue'));$('discovery-continue').after(box);}
 const entries=discovery.collection,total=entries.reduce((n,q)=>n+q.seen.length,0),complete=entries.filter(q=>q.finished).length;
 const h=document.createElement('h3'),note=document.createElement('p');h.textContent=total===15?'World collection complete · 15 / 15':'World collection · '+total+' / 15 fragments';note.textContent=complete+' / 5 city walks complete. Fictional game observations. This page session only; refresh clears all. No points or stamps.';box.append(h,note);
 if(!archive){box.replaceChildren();const open=document.createElement('button');open.className='lk-btn';open.type='button';open.textContent='Read world collection · '+total+' / 15';open.onclick=openDiscoveryCollection;box.append(open);return;}
 // Resume only the city already loaded. Choosing a walk never travels or resets earlier finds.
 const here=entries.find(item=>item.city===state.city);
 if(here&&!here.finished&&discovery.available){const city=here.city,w=worldData,walk=document.createElement('button'),ready=()=>state.stage==='play'&&state.city===city&&worldData===w&&!state.transit&&!state.journey&&!state.taxi&&player&&!player.vkind&&(player.alt||0)<.3&&!w.inPool?.(player.x,player.z)&&!w.inWater?.(player.x,player.z);
  walk.type='button';walk.className='lk-btn collection-walk';walk.id='collection-walk-'+city;walk.textContent=(here.seen.length?'Continue ':'Start ')+here.name+' walk · show bearing';walk.disabled=!ready();walk.onclick=()=>{if(state.panel!=='discovery'||!discoveryCollectionView||!ready()||!discovery.available)return;if(discovery.start()){const next=discovery.mapStops.find(q=>q.current);if(next)localMap.chooseTarget(city,next);setPanel('none');}};box.append(walk);
  if(walk.disabled){const help=document.createElement('p');help.textContent='Finish your ride and step onto dry ground to start this walk.';box.append(help);}
 }
 for(const item of entries){const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent=item.name+' · '+item.seen.length+' / 3'+(item.finished?' · Complete':'')+(item.city===here?.city?' · Here':'');details.append(summary);
 const status=document.createElement('p');status.textContent=item.seen.length?item.finished?'All three observations found.': 'Paused after '+item.seen.length+' finds. Return to this city and open its walk to continue.':'No finds yet. Use Travel to visit this city, then Explore to open its walk.';details.append(status);
 for(const find of item.seen){const title=document.createElement('h4'),story=document.createElement('p'),obs=document.createElement('p');title.textContent=find.title;story.textContent=find.story;obs.textContent='You noticed: '+find.observation;details.append(title,story,obs);}box.append(details);}
 if(archive){const travel=document.createElement('button');travel.className='lk-btn';travel.textContent='Choose a city in Travel';travel.onclick=()=>setPanel('travel');box.append(travel);}
}
function openDiscoveryCollection(){discoveryCollectionView=true;$('discovery-trail-name').textContent='WORLD DISCOVERY COLLECTION';$('discovery-summary').textContent='Five existing city walks, one collection. Pause and return between cities without losing finds on this page.';$('discovery-stories').replaceChildren();appendDiscoveryCollection(true);$('discovery-continue').textContent='Back to the world';if(state.panel!=='discovery')setPanel('discovery');$('panel-discovery').scrollTop=0;}
const collectionButton=document.createElement('button');collectionButton.className='lk-btn';collectionButton.id='explore-collection';collectionButton.textContent='World discovery collection';collectionButton.onclick=openDiscoveryCollection;$('explore-discovery').after(collectionButton);
const localMap = createLocalMap({getVehicles:()=>parked.filter(p=>player?.pk!==p&&!parkedBusy(p)) /* #524 same rule as nearestParked: these vehicles are local, so a stale snapshot is not a reason to hide them */.map(p=>({x:p.bx,z:p.bz,name:(p.leftHere?'Parked here: ':'Free vehicle bay: ')+VEH[p.kind].label.replace(/ \(.*$/,''),vehicle:true,leftHere:!!p.leftHere,vehicleId:p.id,r:4.6})),getTaxiCab:()=>{const t=state.taxi;return t?.car&&['arrive','wait'].includes(t.phase)?{x:t.car.position.x,z:t.car.position.z,heading:t.car.rotation.y,waiting:t.phase==='wait'}:null;},getTaxiDestination:()=>['drive','stopped'].includes(state.taxi?.phase)&&state.taxi.drop?{target:state.taxi.target,drop:state.taxi.drop,name:state.taxi.target.taxiLabel||state.taxi.target.name,stopped:state.taxi.phase==='stopped'}:null,getPractice:()=>drivePractice?.snapshot, getTaxiRoute:()=>['drive','stopped'].includes(state.taxi?.phase)&&state.taxi.route?.length?[[player.x,player.z],...state.taxi.route.map(q=>[q[0],q[1]])]:null, getTaxiPickup:()=>state.taxi&&['arrive','wait'].includes(state.taxi.phase)?state.taxi.bay:null, getDiscovery:()=>discovery.mapStops,  getLandmarkName: () => LANDMARK_NAMES[state.city], getWorld: () => worldData, getPlayer: () => player, getCityName: () => state.city === 'kerala' ? 'Kerala' : (CITY_DEFS[state.city] || {}).name || 'City', onChoose: () => setPanel('none'),onTaxi:target=>{if(state.journey||state.transit||state.taxi||!player||(player.alt||0)>.3||player.vkind==='boat'||worldData.inPool?.(player.x,player.z)){refuse('Step onto dry ground and finish your current ride first.','taxi');return;}const stop=taxiPlaces().find(p=>p.x===target.x&&p.z===target.z);if(!stop)return;startTaxi(stop);if(state.taxi)setPanel('none');}, readMapZoom:()=>prefGet('mapzoom',''), writeMapZoom:v=>prefSet('mapzoom',v) });
const outing=createOuting({canHandoff:()=>!worldInputOwned()&&!DANCES.includes(myEmote),getCity:()=>state.city,getWorld:()=>worldData,isReady:()=>!!player&&state.stage==='play'&&!state.transit&&!state.journey&&!state.taxi&&!player.vkind&&(player.alt||0)<.3&&!worldData?.inPool?.(player.x,player.z)&&!worldData?.inWater?.(player.x,player.z),onNavigate:q=>q?localMap.chooseTarget(state.city,q):localMap.chooseStage(state.city),onDiscovery:()=>{if(discovery.start())setPanel('none');},onMessage:t=>{if(state.panel==='none')pushToast(t,'outing',true);},hasStory:()=>discovery.collection.some(q=>q.city==='sydney'&&q.seen.length>0)});
const footballVisit=createFootballVisit({getPractice:f=>({near:!!f&&!!football?.canStart(f),active:!!football?.isPractice(f)}),onPractice:f=>{if(!football?.canStart(f))return;if(football.isPractice(f)||football.startPractice(f))setPanel('none');},getCity:()=>state.city,getWorld:()=>worldData,getPlayer:()=>player,isReady:()=>!!player&&state.stage==='play'&&!state.transit&&!state.journey&&!state.taxi&&!player.vkind&&(player.alt||0)<.3&&!worldData?.inPool?.(player.x,player.z)&&!worldData?.inWater?.(player.x,player.z),onNavigate:q=>localMap.chooseTarget(state.city,q)});
let localMapLast = 0;
/* #1675 WHERE A FRAME'S TIME GOES, AS SHARES RATHER THAN MILLISECONDS. A frame's absolute cost on any one machine says nothing
   about a phone, but the SHARE each stage takes survives a slow or throttled box, so the split is what a fix can be aimed with.
   Off unless the page is opened with ?perf=1, where the overlay already lives: in play it costs one boolean read per stage.
   'idle' is the gap between the end of one frame's render and the start of the next frame's work, which is the part of the
   interval the game is not responsible for - without it the shares of the work would not add up to the frame. */
const _ph = { on: false, last: 0, n: 0, sum: {} };
function phMark(k) {
  if (!_ph.on) return;
  try { const now = performance.now(); if (_ph.last) _ph.sum[k] = (_ph.sum[k] || 0) + (now - _ph.last); _ph.last = now; } catch (e) { /* measurement only */ }
}
try { if (typeof window !== 'undefined') window.__framePhases = _ph; } catch (e) { /* measurement only */ }
/* 151b: perf qualification overlay - open any city with ?perf=1 and it shows live fps + renderer load,
   so an actual-phone visit produces numbers for the 79a/runtime qualification hold (no test campaign needed). */
let perfEl = null, perfAcc = 0, perfN = 0, perfLast = 0;
if (typeof location !== 'undefined' && /[?&]perf=1/.test(location.search)) {
  perfEl = document.createElement('div');
  perfEl.style.cssText = 'position:absolute;top:44px;left:8px;z-index:40;background:rgba(11,51,44,.9);color:#f4eed6;font:12px/1.5 monospace;padding:6px 10px;border-radius:8px;pointer-events:none;white-space:pre';
  document.body.appendChild(perfEl);
  _ph.on = true; /* #1675 the phase split rides the same flag as the overlay: a measurement nobody asked for costs nothing */
}
let aqAcc = 0, aqN = 0, aqLast = 0, aqSlow = 0;
function autoQuality(t) { /* auto quality: if 3 straight 2s windows run under 30fps, lower the render scale one step (never below 1, never raised again this session, so it cannot flip-flop). Only on the 'auto' setting. */
  if (document.hidden || state.transit) { aqLast = 0; return; }
  if (!aqLast) { aqLast = t; return; }
  aqAcc += t - aqLast; aqLast = t; aqN++;
  if (aqAcc < 2000) return;
  const fps = aqN / aqAcc * 1000; aqAcc = 0; aqN = 0;
  if (effQuality() !== 'auto') { aqSlow = 0; return; }
  aqSlow = fps < 30 ? aqSlow + 1 : 0;
  if (aqSlow >= 3) { aqSlow = 0; const cur = renderer.getPixelRatio(); if (cur > 1.01) { state._autoCap = Math.max(1, +(cur - .25).toFixed(2)); sizeRenderer(); } else if (!state._autoSaver && t - (state._aqT0 = state._aqT0 || t) > 20000) { state._autoSaver = true; sizeRenderer(); try { pushToast('Smoother mode on. Pick High in Settings to turn it off.', 'quality', true); } catch { /* toast is cosmetic */ } } } /* #180 step 2: render scale already at 1 and still under 30 fps, so the sun shadow pass goes off (blob shadow instead). Once per session, only on the Auto setting; picking High or Saver in Settings overrides it. */
}
/* #1510 THE GAME REPORTS ITS OWN FRAME TIME, because every measurement made from outside it measured the harness: the browser used to
   measure it delivers requestAnimationFrame at 25 Hz on a blank page, and the game "measured" at exactly that. So the numbers come
   from the page's own loop, aggregated, once per session: median, p95, worst, the device string, the connection type and the bundle
   sha, to our own server. No per-frame upload, no third party, and the player is never asked what their phone does. */
const PERF_SESSION = Math.random().toString(36).slice(2, 10);
const PERF = { gaps: [], last: 0, sent: false, worst: 0, seen: 0 };
function perfSample(t) {
  if (PERF.last) {
    const d = t - PERF.last;
    /* #1518 THE WORST FRAME WAS STRUCTURALLY UNABLE TO BE REPORTED. The sampler keeps only gaps under 2000 ms, and `worstMs` was the
       largest of the KEPT ones - so a tab that froze for five seconds reported a worst of two, and the one number whose purpose is
       the hitch a player complains about could never show it. A measurement that cannot say the thing you are asking about is worse
       than none, because it answers.
       THE TWO NUMBERS COME FROM TWO POPULATIONS ON PURPOSE: median and p95 are over the kept gaps, because one backgrounded-tab gap
       would otherwise dominate them; `worstMs` is the largest gap of any length, because that is the freeze. `frames` counts the
       gaps kept, `sampled` counts the frames seen, so a session that dropped every long gap says so rather than looking short. */
    if (d > 0) { PERF.seen++; if (d > PERF.worst) PERF.worst = d; if (d < 2000) { PERF.gaps.push(d); if (PERF.gaps.length > 900) PERF.gaps.shift(); } }
  }
  PERF.last = t;
  if (!PERF.sent && PERF.gaps.length >= 600) perfReport('frames');
}
function perfReport(why) {
  if (PERF.sent || PERF.gaps.length < 60) return;
  PERF.sent = true;
  try {
    const s = PERF.gaps.slice().sort((a, b) => a - b), q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
    /* #1518 the p95 index is deliberately conservative: floor(p*n) clamped to the last element rounds the percentile upward, which
       is the safe direction for a frame budget. It is not an off-by-one - making it optimistic is the change a later reader will
       be tempted to make. */
    const body = { sessionId: PERF_SESSION, why, frames: s.length, sampled: PERF.seen, worstMs: Math.round((PERF.worst || s[s.length - 1]) * 10) / 10,
      medianMs: Math.round(q(0.5) * 10) / 10, p95Ms: Math.round(q(0.95) * 10) / 10,
      device: String(navigator.userAgent || '').slice(0, 180), conn: (navigator.connection && navigator.connection.effectiveType) || null,
      dpr: window.devicePixelRatio || 1, w: innerWidth, h: innerHeight, /* #1512 no client sha: `__vagroBuildSha` is assigned nowhere and the server writes the row's sha from its own BUILD_INFO.builtFrom */
      /* #1512 THE ID WAS NULL BY CONSTRUCTION, AND NOW THE SERVER CHECKS IT. This read `state.player.id`, and `state.player` is a
         property nothing in this file ever sets - one reference, on this line, the same shape as the build sha that read a global
         nothing wrote. The id the client holds is `state.account.playerId`, set at join and used by every other write. The server
         no longer trusts either: it resolves this id and verifies the bearer token against that player's row before the row is
         attributed, so a report that arrives without a valid token is recorded with no player rather than the one it names. */
      playerId: (state.account && state.account.playerId) || null };
    const url = '/api/perf';
    /* #1512 keepalive fetch REPLACES sendBeacon because a beacon cannot carry a header, and the header is the whole point: an
       unauthenticated report is a row nobody can attribute. keepalive is what makes the request survive the pagehide it is sent on,
       which is why the beacon was used here. */
    const headers = { 'content-type': 'application/json' };
    if (state.account && state.account.token) headers.authorization = 'Bearer ' + state.account.token;
    fetch(url, { method: 'POST', headers, body: JSON.stringify(body), keepalive: true }).catch(() => {});
  } catch (e) { /* a measurement is never worth a frame */ }
}
addEventListener('pagehide', () => perfReport('hide'));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') perfReport('hidden'); });
function perfTick(t) {
  autoQuality(t);
  perfSample(t);
  if (!perfEl) return;
  perfAcc += t - (perfLast || t); perfLast = t; perfN++;
  if (perfAcc >= 500) { const fps = Math.round(perfN / perfAcc * 1000), ri = renderer.info.render;
    perfEl.textContent = fps + ' fps · ' + ri.calls + ' draws · ' + (ri.triangles / 1000).toFixed(0) + 'k tris · ' + (state.transit ? 'transit' : state.city || '-');
    perfAcc = 0; perfN = 0; }
}
/* #1678 WHO OWNS THE DRAW CALLS. The overlay says how many; this says which. A count of 256 draws for 66k triangles is not a
   geometry problem, it is a submission problem, and a phone pays driver overhead on every call - so the fix has to name the
   owners. The owner is chosen to be something a fix can act on: a named object or its nearest named ancestor (the system that
   spawned it), else the material's texture, else the material's colour and type. "mesh" is not an owner.
   It also counts what should not be drawn at all: hidden objects, objects with frustum culling switched off (those are submitted
   even when they are behind the camera), and instanced meshes (one call each, however many copies). Only built under ?perf=1,
   because it walks the whole scene and that is not work to do in play. */
function drawCensus() {
  const groups = new Map();
  let meshes = 0, hidden = 0, noCull = 0, instanced = 0, layers = 0;
  const ownerOf = (o) => {
    for (let n = o, hops = 0; n && hops < 6; n = n.parent, hops++) if (n.name) return n.name;
    try {
      const m = o.material;
      if (m) { const t = m.map || m.normalMap || m.emissiveMap; if (t && t.name) return 'tex:' + t.name; return 'mat:' + (m.type || 'Material') + ':' + (m.color ? '#' + m.color.getHexString() : '-'); }
    } catch (e) { /* an unnamed material is still an owner */ }
    return 'unnamed';
  };
  try {
    scene.traverse((o) => {
      if (!o || !o.isMesh) return;
      meshes++;
      if (o.isInstancedMesh) instanced++;
      if (!o.visible) hidden++;
      if (o.frustumCulled === false) noCull++;
      if (o.layers && o.layers.mask !== 1) layers++;
      const k = ownerOf(o);
      groups.set(k, (groups.get(k) || 0) + 1);
    });
  } catch (e) { return { error: String((e && e.message) || e).slice(0, 120) }; }
  /* #1679 A COUNT DOES NOT SAY WHETHER A GROUP CAN BE MERGED. The next question per group is whether its meshes are static, and
     that is not visible from a number: a merged geometry loses its per-object transform and its own frustum test, so a group of
     moving props that gets merged either stops moving or is drawn in every frame. Each group therefore carries up to three
     samples - the object's name, its nearest named ancestor, whether it came from the imported library, and whether it lives
     under the world group (the one the builder merges) - so the answer is read rather than assumed. */
  const inWorld = (o) => { try { const w = worldData && worldData.group; for (let n = o; n; n = n.parent) if (n === w) return true; } catch (e) { /* no world: not under it */ } return false; };
  const samples = new Map();
  try {
    scene.traverse((o) => {
      if (!o || !o.isMesh) return;
      const k = ownerOf(o);
      const list = samples.get(k) || [];
      if (list.length < 3) {
        let parentName = '';
        for (let n = o.parent, hops = 0; n && hops < 6; n = n.parent, hops++) if (n.name) { parentName = n.name; break; }
        /* #1682 A NAME IS NOT A DESCRIPTION. The white group split into a standard material outside the world and a basic
           transparent ribbon inside it, and the sample could not tell them apart: it carried no geometry type, no material
           flags and no position. Those three are what decide whether a group is static geometry that can be merged, a
           parenting mistake that should be fixed instead, or a dynamic prop that must not be touched at all. */
        let m = null; try { m = Array.isArray(o.material) ? o.material[0] : o.material; } catch (e) { m = null; }
        const round = (v) => Math.round(v * 10) / 10;
        const p3 = o.position || { x: 0, y: 0, z: 0 };
        list.push({
          name: o.name || '(unnamed)', parent: parentName || '(none)', lib: !!(o.userData && o.userData.asset), world: inWorld(o),
          geo: (o.geometry && o.geometry.type) || '(none)', mat: (m && m.type) || '(none)',
          map: !!(m && m.map), tr: !!(m && m.transparent), vc: !!(m && m.vertexColors),
          noMerge: !!(o.userData && (o.userData.noMerge || o.userData.baked)),
          pos: [round(p3.x), round(p3.y), round(p3.z)]
        });
        samples.set(k, list);
      }
    });
  } catch (e) { /* the samples are a bonus: the counts above are the measurement */ }
  /* #1681 A MESH IN THE SCENE IS NOT A DRAW CALL. The first census counted 110 meshes under one material and the overlay said 270
     draws, and the difference matters: an object behind the camera is not submitted, so a group of 110 can be a small share of
     the calls or a large one and the inventory cannot tell you which. This walks the same groups again and asks the camera's own
     frustum whether each mesh is in view, so the number a fix has to move is the number of calls, not the number of objects.
     It is an estimate by construction - three culls per object with a bounding sphere, and shadow passes are not in it - and it
     says so, because a census that overstates its own precision is the thing this whole day has been about. */
  let inView = 0;
  const view = new Map();
  /* #1684 ZERO IN VIEW FROM HERE IS NOT ZERO IN THE CITY. A group at 0 in view may be behind this camera or outside the world
     altogether, and merging it buys nothing here while buying plenty from another spot. So each mesh is also tested against the
     world group's own bounding box: inside it, some camera in this city can see the thing; outside it, no camera in this city
     can. It is a proxy and it says so - a box is not a line of sight - but it separates "not from here" from "not from anywhere",
     which is the difference between a group worth merging and a group worth deleting.
     IT IS CALLED insideWorldBox BECAUSE THAT IS WHAT IT MEASURES. The first name for it was inCity, and birds read 0: birds are in
     the city and fly above the box, so a reader would have taken 0 as "not in the city" and deleted them. A field named for one
     thing and measuring another is not a measurement until its author is standing beside it. */
  const insideBox = new Map();
  let cityBox = null;
  try { const w = worldData && worldData.group; if (w) { const b = new Box3().setFromObject(w); if (!b.isEmpty()) cityBox = b; } } catch (e) { cityBox = null; }
  try {
    camera.updateMatrixWorld();
    const proj = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const fr = new Frustum().setFromProjectionMatrix(proj);
    scene.traverse((o) => {
      if (!o || !o.isMesh || !o.visible) return;
      let vis = true;
      try { vis = o.frustumCulled === false ? true : fr.intersectsObject(o); } catch (e) { vis = true; }
      if (!vis) return;
      inView++;
      const k = ownerOf(o);
      view.set(k, (view.get(k) || 0) + 1);
      let inside = true;
      try { if (cityBox) { const p = new Vector3(); o.getWorldPosition(p); inside = cityBox.containsPoint(p); } } catch (e) { inside = true; }
      if (inside) insideBox.set(k, (insideBox.get(k) || 0) + 1);
    });
  } catch (e) { /* the estimate is a bonus: the inventory above is still the measurement */ }
  const top = [...groups.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([owner, count]) => ({ owner, count, inView: view.get(owner) || 0, insideWorldBox: insideBox.get(owner) || 0, samples: samples.get(owner) || [] }));
  return { meshes, distinctOwners: groups.size, hidden, noCull, instanced, offLayer: layers, inView, top };
}
try { if (typeof window !== 'undefined' && perfEl) window.__drawCensus = drawCensus; } catch (e) { /* measurement only */ }
/* #413 the imported library, placed on the spots the city already chose for its own street furniture. The slice is what loads
   here - buildings, street furniture and one vehicle - and everything that can go wrong stays silent: art is optional and a
   player must never see an error about it. A stale load (the player travelled while it was in flight) is dropped, not placed
   into the wrong city. */
/* #420 flatten the imported materials into the city's own treatment. The city is unlit, flat and saturated - the procedural
   surfaces are MeshBasicMaterial with a straight colour - and the library arrives as lit MeshStandardMaterial with roughness
   and metalness. Under the hub's dusk light a lit prop reads as pasted in, and no amount of tint fixes a different material
   model. So the texture stays as the colour source and the shading model becomes the city's: unlit and flat.

   #426 the palette multiplies ONLY materials with no texture of their own. Every candidate transform on a textured record
   either darkened it below the plaza's own surfaces or halved its contrast (ops/LIBRARY-TINT.md has the table), so textured
   props keep their authored colour and the material-coloured pieces take the palette. */
const LIBRARY_TINT = '#ffb066'; /* #425 chosen by measurement, not by eye: ops/LIBRARY-TINT.md */
function flattenToCity(object, tint, record) {
  const exempt = record && (record.categories || []).some(c => TINT_EXEMPT_CATEGORIES.includes(c));
  const useTint = exempt ? null : tint;
  let n = 0;
  object.traverse(node => {
    if (!node.isMesh) return;
    const src = Array.isArray(node.material) ? node.material : [node.material];
    const out = src.map(m => {
      if (!m) return m;
      const flat = new MeshBasicMaterial({ map: m.map || null, color: m.color ? m.color.clone() : new Color(0xffffff) });
      if (flat.map) flat.map.colorSpace = m.map.colorSpace || SRGBColorSpace;
      /* #425 the palette multiplies only materials with no texture of their own. On a textured record every candidate
         transform either darkened the prop below the plaza's own surfaces (multiply, median 0.371 -> 0.201) or halved its
         contrast (blend 25%, 2.41 -> 1.91); the authored colour is the best of them on both numbers. ops/LIBRARY-TINT.md. */
      if (useTint && !m.map) flat.color.multiply(useTint);
      flat.side = m.side; flat.transparent = !!m.transparent; flat.opacity = m.opacity ?? 1;
      return flat;
    });
    node.material = Array.isArray(node.material) ? out : out[0];
    node.castShadow = false; /* an unlit prop has no shading to cast */
    n++;
  });
  return n;
}
let _libGen = 0;
/* #433 one root for all library art, so it can be added and removed as a unit. Props used to go straight into the scene root,
   where nothing ever removed them: land in the hub, place the props, travel, and the hub's benches and taxi were still in the
   scene drawn inside the next city, with a fresh set added on every hop. Disposing a prop on its own is wrong because the
   flatten passes the pack's shared texture through, so the unit is the group: remove it, then dispose each geometry once and
   each texture once. */
let _libRoot = null;
function clearLibraryArt() {
  _libGen++;
  const root = _libRoot; _libRoot = null;
  if (!root) return 0;
  if (root.parent) root.parent.remove(root);
  const textures = new Set();
  let n = 0;
  root.traverse(o => {
    if (!o.isMesh) return;
    n++;
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) { if (!m) continue; if (m.map) textures.add(m.map); m.dispose(); }
  });
  for (const t of textures) t.dispose();
  window.__libBackground = 0;
  return n;
}
/* #496 one place a placed prop becomes solid. The slice path carried this inline and the background half had nothing at all, so
   every prop that arrived after play - the whole rest set, lamps included - was a ghost a player walked through. Two callers,
   one rule, and a failure leaves a trace rather than a silent ghost. */
function propCollider(world, o, pl) {
  try {
    const box = new Box3().setFromObject(o);
    const r = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2;
    const cols = (world && Array.isArray(world.colliders)) ? world.colliders : null;
    /* #445 lib: 1 marks a collider that is a placed prop. It still stops the player, and it is kept out of the camera's
       footprint test - framing.js states the rule and why. */
    if (cols && r > 0.05) cols.push({ x: pl.x, z: pl.z, r: Math.max(0.25, r * 0.8), h: Math.max(0.5, box.max.y - box.min.y), lib: 1 });
    return true;
  } catch (e) { window.__libColliderFailed = String((e && e.message) || e).slice(0, 140); return false; }
}
async function mountLibraryArt(world, city) {
  clearLibraryArt();
  const gen = _libGen;
  try {
    /* #435 spots belong to the world they were published for. A world that publishes none gets none - it does not inherit
       the last city's coordinates, which is what the global did when a buildWorld world (Kerala) was mounted after a city. */
    /* #460 a channel between phases carries a version or it carries a lie: the spot list is written before the merge, rewritten
       by the spawn clearance after it, and read here. If the generation does not match the world being mounted, the list belongs
       to another build and is refused rather than mounted. */
    /* #487 fail closed: a world with no generation gets no spots, rather than being exempt from the check. The provisional
       core descriptor carries the build's generation now (#487, cities.js coreDescriptor), so the exemption was protecting
       the one case it should have refused. The refusal is recorded only when there was a list to refuse, so a world that
       publishes none does not look like a stale one. */
    const published = globalThis.__vagroLibrarySpots || [];
    const sameCity = globalThis.__vagroLibrarySpotsCity === city;
    const sameGen = !!world && world.buildGen !== undefined && world.buildGen === globalThis.__vagroLibrarySpotsGen;
    const spots = (sameCity && sameGen) ? published : [];
    if (sameCity && published.length && !sameGen) window.__libSpotsRefused = { want: (world && world.buildGen) || null, got: globalThis.__vagroLibrarySpotsGen || null };
    if (!spots.length) return;
    const manifest = await fetchManifest();
    const plan = forCity(planLibrary(manifest), city);
    const { GLTFLoader } = await loadChunk(import('/vendor/GLTFLoader.js')); /* #252 a stale chunk says the world updated */
    /* #1669 THE SAME TEXTURE IS NOT FETCHED ONCE PER PROP. Measured on a cold load of the hub: city-kit-roads__colormap.png was
       requested five times and the city-builder texture four times inside one build, because every prop is its own glTF and each
       one names the shared atlas again. The bytes come from the HTTP cache in 2 ms, but each repeat is a decode and a GPU upload
       for a texture the previous prop already has, and it happens inside the window the player is waiting in. three's Cache is
       off by default; on, ImageLoader returns the image the earlier prop already loaded. It is cleared after the batch rather
       than left on for the session, because what this needs is sharing inside one build, not a second copy of every buffer the
       player has ever seen held in memory. */
    const _cacheWas = Cache.enabled;
    Cache.enabled = true;
    const gl = new GLTFLoader();
    const loadModel = url => new Promise((res, rej) => gl.load(url, g => res(g.scene), undefined, rej));
    let _models = null, _failed = null;
    try {
      const r = await loadRecords(plan.slice, loadModel);
      _models = r.models; _failed = r.failed;
    } finally {
      Cache.clear(); Cache.enabled = _cacheWas;
    }
    const models = _models || [], failed = _failed || [];
    if (gen !== _libGen) return; /* the player left this city while the slice was in flight */
    /* the object that comes back from the dusk grade is not the world the builder made, and it has no .add: place into the
       scene, which is where a world lives anyway, and take the ground from whichever of the two still answers */
    /* #433 the art lives in one group that is added and removed as a unit. The dusk-graded world has no .add, and adding to
       the scene root meant nothing ever took the previous city's props away. */
    const parent = _libRoot = new Group();
    scene.add(parent);
    const groundAt = (world && typeof world.groundY === 'function') ? world.groundY.bind(world) : (worldData && typeof worldData.groundY === 'function' ? worldData.groundY.bind(worldData) : null);
    const budget = (manifest.budget || {}).maxTrianglesPerCity || 0;
    /* the seam lives in assets/spots.js: the slice fills what it can, and the background half only fills the prop spots the
       slice left empty. tests/434 counts placements per coordinate across it and asserts exactly one. */
    /* #445 the frame rule is judged against the camera the player actually spawns behind, not the world origin: on the hub
       the resting camera sits about 9 m behind the avatar, and the streetlight that filled the frame was 1.8 m from the lens
       while its spot read as a harmless 1.6 m in front of the player. */
    const _cpv = Math.cos(cam.pitch || 0), _rd = cam.dist || 0, _px = player ? player.x : 0, _pz = player ? player.z : 0;
    const view = { x: _px - Math.sin(cam.yaw) * _cpv * _rd, z: _pz - Math.cos(cam.yaw) * _cpv * _rd, fov: (camera && camera.fov) || 55 };
    const { slicePlacements: placements, sliceTriangles: triangles, propSpots, bgPool, rejected } = planCityArt(city, spots, plan, budget, view);
    window.__libRejected = rejected;
    let placed = 0;
    for (const pl of placements) {
      const m = models.find(x => x.record.id === pl.modelId); if (!m) continue;
      const o = m.object.clone(true);
      flattenToCity(o, LIBRARY_TINT, m.record);
      const y = groundAt ? groundAt(pl.x, pl.z) : 0;
      o.position.set(pl.x, y, pl.z); o.rotation.y = pl.yaw || 0;
      parent.add(o); placed++;
      /* #437 a placed prop is solid: the city's own furniture registers a collider, and an imported streetlight a player walks
         through is worse than no streetlight. The radius comes from the model's own footprint, and the height from the record. */
      propCollider(world, o, pl); /* #496 the same rule the background half uses; the world being mounted, not the module variable, so a prop that lands after a travel cannot register into the next city */
    }
    try { if (world && Array.isArray(world.colliders)) world.camColliders = cameraColliders(world.colliders); } catch (e) { /* the camera falls back to the full list */ }
    window.__libPlaced = placed; window.__libTris = triangles; window.__libFailed = failed.length;
    if (failed.length) window.__libFailedWhy = failed.slice(0, 6); /* #450 the reason, not only the count */
    /* #428 the background half: the clutter the city has spots for but the slice does not carry. It arrives once the player is
       walking, it places into the prop spots the slice left empty, and a dead fetch is silent - the city already looks complete
       without it. */
    if (propSpots.length && bgPool.length) {
      setTimeout(() => {
        if (gen !== _libGen) return;
        /* only fetch what there is somewhere to put: 34 records were arriving to fill 4 prop spots, which is 660KB of
           geometry thrown away after it was paid for */
        /* only the records a prop spot can actually take, and only as many as there are spots: the first version took the
           first N of the background set, which meant fetching characters and buildings that no prop spot offers */
        /* #449 `record` was used here and never destructured, so every background placement threw a ReferenceError that the
           catch below swallowed by design. Measured on the live build: 4 empty prop spots in Lima, 9 prop records sitting in
           the plan's rest set, and 0 models, 0 requests and 0 bytes arriving over 90 s of walking. The background half has
           never placed a model since this callback was written. */
        loadRest({ slice: [], rest: bgPool }, loadModel, model => {
          const spot = propSpots.shift();
          if (!spot) return;
          /* #450 the placement is the module, so a node test can call it with a real record and a real spot */
          const o = placeBackgroundModel(model, spot, { parent, tint: LIBRARY_TINT, groundAt, flatten: flattenToCity });
          if (o) { window.__libBackground = (window.__libBackground || 0) + 1; propCollider(world, o, spot); /* #496 it arrived after play and used to be a ghost */ }
        }).then(res => { /* #450 the loader already records every model it could not place in `failed`, including a throw from
             this very callback - and nobody read it, which is the other half of how the undefined variable stayed hidden. The
             player still hears nothing; a rig does. */
          if (res) window.__libBgResult = { loaded: res.loaded, failed: (res.failed || []).length, first: (res.failed || [])[0] || null };
        }).catch(e => { /* art is optional, so the player still hears nothing - but the failure is no longer invisible: a silent
             catch is how an undefined variable hid in here for as long as it did. */
          window.__libBgError = String((e && e.message) || e).slice(0, 140); });
      }, 6000);
    }
  } catch (e) { window.__libError = String((e && e.message) || e).slice(0, 140); }
}

/* #1585 THE X-RAY, not a fade. Main's correction, and it is the right way round: the thing covering him is the TREE, so making
   his own model translucent makes him harder to find, not easier. Instead a silhouette COPY of his own model is drawn on top of
   the world - depthTest off, depthWrite off, renderOrder 999, held at 0.3 - so the tree still covers him and a faint outline of
   where he stands and which way he faces still shows through it. The real model is never touched: it stays fully opaque
   underneath, and the copy is removed the moment he is clear.
   WHERE A TREE IS: the per-tree collider (cities.js `tree: 1`) is the one source of truth, so this reads the same circles the
   walker is pushed by - one list, no second copy to drift out of step. Palms and leafy trees carry different heights there (11
   for a palm, 5 for a leafy tree) and a palm's fronds hang wide over a thin trunk, so the pad comes from the collider's own
   height: 1.15 for a palm, 0.85 for a leafy tree.
   ONLY HIS OWN MODEL: the copy is built from player.group alone, so another player or an NPC can never be silhouetted, and it is
   off in first person, in any vehicle, and whenever his avatar is hidden. */
const fadeState = { src: null, clone: null, nodes: [], on: false };
/* ONE FLAT COLOUR, unlit: with depthTest off you see the near and far faces at once, so any shading on the copy reveals the
   geometry inside it and the thing reads as a duplicate of him rather than an outline. A single unlit colour has no shading to
   reveal, so the copy is one flat shape. The tint is warm cream: it has to survive both the orange canopy it is usually behind
   and the near-black night sky it is sometimes against, and cream separates from both where his own body browns would not. */
const FADE_FLAT = new MeshBasicMaterial({ color: 0xffd9a6, transparent: true, opacity: 0.62, depthTest: false, depthWrite: false, toneMapped: false, fog: false,
  /* MAX blending, not alpha over alpha: his arms, legs and head overlap in screen space, and ordinary alpha compositing stacks
     those overlaps into dark bands that make the copy look like a second body with visible joins. Max keeps the brightest value,
     so every pixel of the copy lands at the same flat strength and the silhouette reads as one shape. */
  blending: CustomBlending, blendEquation: MaxEquation, blendSrc: OneFactor, blendDst: OneFactor, premultipliedAlpha: true });
function fadeClear() {
  if (fadeState.clone) {
    scene.remove(fadeState.clone);
    /* the flat material is shared and long-lived: removing the copy must not dispose it */
  }
  fadeState.clone = null; fadeState.nodes = []; fadeState.src = null; fadeState.on = false;
}
function fadeBuild(src) {
  fadeClear();
  const c = src.clone(true);
  c.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; o.renderOrder = 999;
    o.material = FADE_FLAT;
  });
  scene.add(c);
  fadeState.clone = c; fadeState.src = src; fadeState.on = true;
  const a = [], b = []; src.traverse(o => a.push(o)); c.traverse(o => b.push(o));
  fadeState.nodes = a.map((o, i) => [o, b[i]]).filter(([o, n]) => n && o !== src); /* pose follows the real limbs, node for node */
}
function fadeSelf(dt) {
  if (!player || !player.group) return;
  const active = !player.vkind && player.group.visible && !(cam && cam.fp);
  let inside = false;
  if (active && worldData && worldData.colliders) {
    for (const c of worldData.colliders) {
      if (!c.tree || c.off) continue;
      const pad = (c.h || 5) > 8 ? 1.15 : 0.85;
      if (Math.hypot(player.x - c.x, player.z - c.z) < (typeof c.r === 'number' ? c.r : .5) + pad) { inside = true; break; }
    }
  }
  if (inside && (!fadeState.on || fadeState.src !== player.group)) fadeBuild(player.group);
  else if (!inside && fadeState.on) fadeClear();
  if (!fadeState.on || !fadeState.clone) return;
  fadeState.clone.position.copy(player.group.position);
  fadeState.clone.quaternion.copy(player.group.quaternion);
  for (const [o, n] of fadeState.nodes) { n.position.copy(o.position); n.quaternion.copy(o.quaternion); n.scale.copy(o.scale); if (n.visible !== o.visible) n.visible = o.visible; }
}

/* #1668 THE SPLIT AS THE SAMPLE CARRIES IT: the marks as offsets from the load's own start, plus the yield totals, capped so a
   payload that rides a funnel write can never grow into the write. A load with no timeline (a build that failed before the
   builder, or a page that predates this) returns null and the sample is exactly what it was - the split is an addition, never a
   precondition, because a measurement that can stop the measurement is worse than none. */
function loadSplit() {
  try {
    const tl = window.__loadTimeline;
    if (!tl || !Array.isArray(tl.marks) || !tl.marks.length) return null;
    const t0 = Number(tl.t0) || 0;
    const marks = tl.marks.slice(0, 24).map(m => ({ p: String(m.p || '').slice(0, 24), at: Math.max(0, Math.min(600000, Math.round(Number(m.at) - t0))) }));
    /* #1669 how many prop assets this load actually asked for, counted by the browser rather than by the code that fetches
       them: the duplicate-texture fix is only proved by this number falling on a real load, so it belongs in the split. */
    let assets = 0, assetBytes = 0;
    try {
      for (const r of performance.getEntriesByType('resource')) {
        if (!/\.(glb|gltf|png|jpg|jpeg|webp|ktx2)$/i.test(r.name)) continue;
        if (r.startTime < (Number(tl.t0) || 0)) continue;
        assets++; assetBytes += r.encodedBodySize || 0;
      }
    } catch (e) { /* measurement only */ }
    return { marks, frames: Math.min(100000, tl.frames || 0), frameMs: Math.min(600000, Math.round(tl.frameMs || 0)),
             tasks: Math.min(100000, tl.tasks || 0), taskMs: Math.min(600000, Math.round(tl.taskMs || 0)),
             assets: Math.min(100000, assets), assetBytes: Math.min(60000000, assetBytes) };
  } catch (e) { return null; }
}
function loop(t) {
  requestAnimationFrame(loop);
  /* #1673 THE FRAME TIME A PLAYER ACTUALLY GETS, MEASURED ON THEIR DEVICE. Every fix aimed at how the game feels has been aimed
     with desktop numbers, and the only figure we have for a phone is a load time. This is the cheapest honest sample there is:
     while the first-touch probe is armed (the first ten seconds of play) the loop records the interval between frames. Ten
     seconds of frames, then the probe sends the median and the 95th with the rest of its payload.
     It records the interval the browser actually delivered, not the work the loop did, because the wait a player feels is the
     frame they did not get. A gap longer than two seconds is a tab that was backgrounded or a page that stalled, and it is
     dropped rather than allowed to define the p95 of a session that was fine. */
  if (state._ftp) { try { if (state._ftp.last) { const d = t - state._ftp.last; if (d > 0 && d < 2000 && state._ftp.frames.length < 1200) state._ftp.frames.push(d); } state._ftp.last = t; } catch (e) { /* measurement only */ } }
  if (state._cityReveal && state._cityReveal === cityLoadGen) {
    hideCityLoad();
    const mark = state._cityLoadMark;
    if (mark && mark.gen === cityLoadGen && !mark.tPlay) {
      mark.tPlay = performance.now();
      (window.__cityLoadSamples = window.__cityLoadSamples || []).push({ id: mark.id, ms: Math.round(mark.tPlay - mark.t0),
        tapMs: mark.tTap ? Math.round(mark.tPlay - mark.tTap) : null, tapSource: mark.tapSource || null });
      /* #371 and the same row goes to the server on the next ping, so a real session's number can be read from the database
         instead of dying with the tab. First sample of the session wins, which is the load the player actually waited for. */
      /* #373 keep the first USABLE sample, never replace it: a travel-triggered city load has no tap, so its sample has no
         source and the server can never store it - letting that one overwrite a good sample would lose the session's number. */
      try { if (window.__loadTimeline && window.__loadTimeline.marks.length < 24) window.__loadTimeline.marks.push({ p: 'reveal', at: Math.round(performance.now()) }); } catch (e) { /* measurement only */ }
      try {
        const next = { city: mark.id, ms: Math.round(mark.tPlay - mark.t0), tapMs: mark.tTap ? Math.round(mark.tPlay - mark.tTap) : null, tapSource: mark.tapSource || null, split: loadSplit() };
        const usable = next.tapSource === 'input' || next.tapSource === 'input-late' || next.tapSource === 'synthetic' || next.tapSource === 'boot-replay';
        if (!state._loadSample || (usable && !state._loadSampleUsable)) { state._loadSample = next; state._loadSampleUsable = usable; }
      } catch (e) { /* measurement only */ }
    }
    try { touch('_firstPlayMs'); } catch (e) { /* measurement only */ } /* #385 first playable frame of the session */
    try { armFirstTouchProbe(); } catch (e) { /* measurement only */ } /* #1628 what the screen said and what the finger did, in the first ten seconds */
    /* #1630 THE CARD BELONGS TO THE PLAYABLE FRAME, NOT TO THE TAP THAT GOT HERE. A player who taps Play while the bundle is
       still loading comes up through the replay path, and the handler that normally asks for the walk card never runs for that
       tap - it happened before there was a world to put a card on. The result is a player standing in the world with no
       instruction and no way to know the pad exists, which is the straightest explanation for a session that renders for
       forty-five seconds and never moves. Asking again here is safe on every path: the frame loop only shows it once
       (`moveHintTried`), `maybeShowMoveHint` honours the dismissed flag, and it refuses while a panel owns the screen. */
    /* #1633 THE BOUNCE EATS THE CARD. `setStage('play')` already asks for the card, and `hideMoveHint` takes it away again on any
       stage that is not play - but hiding it does not reset `moveHintTried`, the once-per-attempt flag. A player who comes up
       through the replay path passes through the onboarding gate on the way, so the card is asked for, drawn, hidden by the
       bounce, and the attempt is spent: it never comes back until something else resets the flag. That is the six-to-twelve
       seconds, and it is the wait a person feels as "nobody told me how to walk". Arriving in a world to play is a new
       attempt, so the counter is reset here and the ask is made again; a dismissed card is still honoured, because the show
       path checks the dismissed flag before it draws anything. */
    try { moveHintTried = false; moveHintWant = true; } catch (e) { /* the hint is never worth breaking a frame */ }
    state._cityBusy = false;
    state._cityReveal = 0;
  }
  /* #521 two deltas: physics keeps its 0.05 clamp so a hitch cannot teleport the player, but the CAMERA must not inherit it.
     #1510 THE CAMERA NO LONGER GETS A SECOND CLOCK. It used the raw frame time, bounded at a quarter second, while the player was
     stepped on a value capped at 0.05 s: on a phone that hitches to 80-120 ms the camera advanced two to three times further per
     frame than the player did and then re-converged, and the relative motion between them is what a player calls shaking. The rig
     measurement behind that choice was real - at 10-15 fps a fully smoothed camera falls behind (gap 18.4 for the flyster against
     an intended 11.5, 27.8 for the plane against 18.6) - and the way to keep it is the SNAP already three lines below in
     updateCamera: the target is clamped to within 3 m of the avatar, so a camera that falls behind is placed rather than eased.
     Two things that must move together cannot advance on different clocks; a camera that snaps once looks like a hard cut, a camera
     that eases on another clock looks like a shake. */
  const dtRaw = Math.min(.25, (t - lastT) / 1000 || .016), dt = Math.min(.05, dtRaw); lastT = t;
  if(state._cityBusy||state.graphicsDown||renderer.getContext().isContextLost())return;
  phMark('start');
  perfTick(t);
  { const n = Math.min(3, Math.ceil(dt / .02)), h = dt / n; for (let i = 0; i < n; i++) updatePlayer(h); }
  phMark('update'); /* slow frames (under 50fps) are split into equal sub-steps of at most 20ms, so a hitch cannot make a vehicle tunnel or turn differently than at full speed; 60fps+ frames stay a single step (no judder) */
  /* #392 the card must show the place the player will actually stand in. Before this the pre-reveal player sat at a
     placeholder (-18, -105) while play starts them at the city's spawn (0, -17 in the hub) - twenty-odd metres away, in a
     spot where the camera sees a wall and a slab of sky, so the card previewed a place nobody ever occupies. The moment the
     prebuild's world is in, the player is put where the reveal would put them, and the card and the post-tap view become
     the same frame. The reveal, the prebuild and the tap path are untouched. */
  /* #393 a world that never arrived must not take the frame loop with it. On a first-ever build that fails there is no
     previous world to read, and every updater below reads worldData.colliders or worldData.groundY through it - one throw
     per frame and the loop is dead, which is how a failed city used to leave the player on a Retry button over a frozen
     page. The guard is on the updaters that need a world, not on the loop: the renderer, the camera and the labels still
     run, so the page stays alive and Retry lands on something that answers. */
  if (worldData) {
  if (state.stage === 'onboard' && player && worldData && worldData.spawn && !state._cardSpawn) {
    state._cardSpawn = 1;
    /* move the avatar rather than rebuilding it: spawnPlayer() builds a fresh model, and paying for that twice (once here,
       once in the reveal) cost about 0.46 s of tap-to-playable in an A/B. This is the same coordinates with none of the work. */
    try { const sp = firstRunSpawn(worldData.spawn.x, worldData.spawn.z);
      player.x = sp[0]; player.z = sp[1]; if (player.group) player.group.position.set(sp[0], worldData.groundY(sp[0], sp[1]), sp[1]);
      cam.target.set(sp[0], worldData.groundY(sp[0], sp[1]) + 1.55, sp[1]); } catch (e) { /* the card still works without it */ }
  }
  updateCamera(dt); phMark('camera'); /* #1510 ONE CLOCK. See the note beside dt above: the camera used the raw frame time while the player used a value capped at 0.05 s, so on a hitching phone the two advanced by different amounts every frame and the relative motion between them is what a player describes as shaking. */
    updateBalls(dt); // 118v
    updateWaves(dt); // 118x
    updateBoatWake(dt); // #16
    updateDustPuffs(dt); // #76
  }
  /* #405 the guard above covered the five updaters and nothing else: the rest of the frame still read worldData.clouds,
     worldData.butterflies, worldData.colliders and worldData.groundY() with no condition. Because requestAnimationFrame is
     the first statement of the loop and renderer.render is the last, a throw did not stop the loop - it killed the frame,
     so nothing was painted and the canvas held the last one. That is the frozen page behind a Retry button, on a first-ever
     build that fails, every frame. The rest of the frame is now inside the same guard, and the two callees that used to
     read the world from outside it are null-tolerant as well. */
  if (worldData) {
  updateRemotes(dtRaw); /* #531 real frame time, bounded at 0.25 s like the camera: a remote avatar is drawn, not simulated, so it has no physics reason to inherit the 0.05 s clamp */
  if (t - localMapLast > 250) { localMap.tick(state.city, cam.yaw);discovery.tick();outing.render();if(state.panel==='explore'){drawExploreMap($('explore-map-preview'),worldData,player);outing.render();footballVisit.render();} localMapLast = t; }
  { if (moveHintWant && !moveHintTried && player && state.stage === 'play') { moveHintWant = false; if (!maybeShowMoveHint()) moveHintWant = true; } } /* #208 */
  /* #313 only a real walk records the cue as seen. The walk is player.moving, the same flag the ping sends,
     never the player's position: the spawn drifts by itself and a position check retired the cue untouched.
     It runs whether or not the card is still up, so a player who taps the world first and then walks still counts. */
  { const ca = state._cardAt; if (ca && player) { const el = $('landmark-arrival'); if (el && !el.hidden && Date.now() - ca.t > 1500 && Math.hypot(player.x - ca.x, player.z - ca.z) > 2.5) hideArrival(); } } /* #339 */
  /* #596 a card that is up has to stay true: its "Next:" line is drawn from the mission step, and the player can finish that
     step while the card is still on screen. Redrawn only when the step actually changes, so a card that is not up costs one
     hidden check. */
  { const el = $('landmark-arrival'); if (el && !el.hidden) { const st = missionStep(); if (state._cardStep !== st) { state._cardStep = st; try { syncCardNext(); } catch (e) { /* a line must never break a frame */ } } } }
  /* #1640 THE CARD COMES BACK WHEN THE PLAYER STOPS AGAIN, AND ONLY THEN. The card retires on the first movement, which is right
     for a player walking fine: the spire getting bigger is the acknowledgement. But the shape of getting stuck is three steps, a
     look around, and standing still again - and for that player the card used to be gone for good. It returns with the countdown
     after six seconds of standing still while the target is still more than six metres away, and it leaves again the moment they
     move. Nothing is on screen for a player who is walking, which is the rule he set when he turned the objective pill off. */
  if (player && !player.moving && state.stage === 'play' && state._mvSeen) {
    /* SIX SECONDS OF CLOCK, NOT SIX FRAMES: the first version of this counted frames, so it fired in a tenth of a second at 60fps */
    if (!state._stopAt) state._stopAt = Date.now();
    if (Date.now() - state._stopAt >= 6000 && !state._stopShown) {
      try {
        const el = moveHintEl();
        const d = metresToLandmark();
        /* #1653 "SHOWN" IS SET WHEN IT IS SHOWN. The flag latched before the test, so a first check that landed with the target
           inside three metres - or with no element - retired the block for as long as the player kept standing. */
        if (el && el.hidden && d != null && d > 3) {
          state._stopShown = true;
          const bEl = el.querySelector('b');
          /* THE LINE NAMES WHAT THE PLAYER IS HEADING FOR. Measured with the guards logged: after one short walk the mission step
             had moved to collect and missionTarget() pointed at a gem 4 m away, so a six-metre threshold never fired and the
             name would have been the spire anyway. The threshold is three metres and the name comes from the step, with the
             distance from that same target. */
          const line = moveHintEscalation(targetLineName(), d, missionStep());
          if (bEl && line) bEl.textContent = line;
          el.hidden = false; syncTextSlot();
          moveHintWant = true; moveHintTried = false;
        }
      } catch (e) { /* a hint never fails a frame */ }
    }
  } else { state._stopAt = 0; state._stopShown = false; }
  /* THE PAD IS UP WHEN HE IS NOT MOVING AND GONE WHILE HE IS. It left for good on the first walk, so a player who stopped
     had a card saying "You are here. Pick it up." and nothing on screen where the control had been; leaving it up while
     he walks is the other half of the same mistake. It is the cue and not the stick (pointer-events: none), so the throw
     still starts wherever his thumb lands and nothing moves under his finger. One writer per frame, from one rule. */
  { const _tc = document.getElementById('thumb-cue');
    if (_tc) {
      /* #1646 THE PAD HAS ITS OWN CLOCK. It borrowed the card's (_stopAt), and _stopAt is cleared by anything that leaves the
         card's own branch - a city load, a transit, a panel - so a player who came back and stood still could sit with the pad
         hidden until he moved and stopped again. This clock is set on any frame where he is standing in play and cleared when
         he moves, so it cannot be reset by something that has nothing to do with the pad. */
      /* #1651 player CAN BE NULL HERE - the card block directly above guards every read of it, and this one did not. Before the
         first spawn, and during a crossing, `player.moving` throws a TypeError inside the frame loop, which is the loop that
         schedules the next frame. Guarded like its neighbours. */
      if (player && !player.moving && state.stage === 'play') { if (!state._padAt) state._padAt = Date.now(); } else state._padAt = 0;
      const _pv = padVisible(state._padAt, Date.now(), !!(player && player.moving), !!state._mvSeen);
      if (_tc.hidden !== !_pv) _tc.hidden = !_pv;
    } }
  if (player && player.moving && !state._mvSeen) { state._mvSeen = true; prefSet('seenmove', '1'); hideMoveHint(false); idleNudgeOff();
    /* #511 arm the fallback's clock on the MOVEMENT EDGE. It used to be armed inside syncFirstGoal, which is only called
       when a rounded metre of distance changes - so a player who took one step and stopped could cross no boundary, the
       function was never called again, and the clock never started. Measured live in the hub: entry 2, both before the
       player had moved, then nothing, and the nudge that exists for exactly that player never fired. This is the one event
       that is guaranteed to happen once, and it is the event the nudge is about. */
    if (state._fgT0 == null && !(state._collected || 0) && !state._fgStamp) { state._fgT0 = Date.now(); _fgTickStart(); } /* #512 the arm starts the clock it just armed: the reader used to live only inside syncFirstGoal, which the hub never re-enters while the pill is hidden */ /* #366 the nudge stops for good on the first move */ const tc = document.getElementById('thumb-cue'); if (tc) tc.hidden = true; } /* #319 the cue leaves on the walk; the frame writer above brings it back when he stops */
  /* #514 the fallback's clock counts only while the player is standing in a city they can walk in. It used to run from the
     first step until it fired, whatever happened in between: a player who armed it and then sat in a menu, a ride, a
     flight or a seat kept a 1 Hz timer calling syncFirstGoal, and because _fgT0 was never reset on travel the nudge could
     fire on arrival in a new city on the OLD clock - 15 s since the session's first step rather than 15 s of standing
     somewhere new not knowing what to do. The nudge is for a player in a city with nothing to do; a player in a menu is
     not that player, and a player who has just landed has a fresh 15 seconds coming. The walk card is deliberately not in
     this list: it retires on the same step that arms the clock, and the fire is gated on canSpeak() anyway. */
  { const b = document.body;
    const parked = state.stage !== 'play' || state.panel !== 'none' || !!state.journey || !!state.transit ||
      b.classList.contains('lk-riding') || b.classList.contains('lk-flying') || b.classList.contains('lk-sitting') || b.classList.contains('lk-swimming');
    if (state._fgCitySeen !== state.city) { state._fgCitySeen = state.city; if (state._fgT0 != null) state._fgT0 = null; }
    if (parked) { if (state._fgTick) { clearInterval(state._fgTick); state._fgTick = 0; } state._fgT0 = null; }
    else if (state._fgT0 == null && state._moved && !state._gemNudge && !state._fgStamp && !(state._collected || 0)) { state._fgT0 = Date.now(); _fgTickStart(); }
  }
  /* #1583g THE MARKER IS GONE. He circled the orange chevron and asked for it removed twice in fifteen minutes, having
     already asked on the 28th, and the honest reading of that is that a marker pointing at the next objective is the thing he
     does not want - not the colour of it. The chevron, its bearing maths and the orange beam in the world are all deleted;
     missionTarget() stays because the objective pill still names the target and counts the distance, which is text he asked
     to keep to one line, not a pointer. */
  if (!state._idleArmed && !state._mvSeen) { const _tc = document.getElementById('thumb-cue'); if (_tc && !_tc.hidden) armIdleNudge(); } /* #366 the clock starts on the first frame the player can actually see the pad and move, so the pulse lands 8 s into their session and not 8 s into the page's */
  { const lh = $('landmark-hint'), lht = $('landmark-hint-text'), mb = $('meet-link-btn'), nm = state.transit ? null : LANDMARK_NAMES[state.city];
    /* #320 one writer for the chip's text and its instruction flag: two of the five branches used to leave the flag from
       whatever the previous screen wrote, so a stale '1' rendered the legend where a crossing line belonged and a stale ''
       reduced the crossing line to a bare "40 m". The transit and proto lines are the only text saying where the player is
       going, so they always render their words. */
    const setChip = (t, instr) => { if (!lht) return; if (lht.textContent !== t) lht.textContent = t; const f = instr ? '1' : ''; if (lht.dataset.instr !== f) lht.dataset.instr = f; };
    if (lh) { if (state.transit && player) { lh.hidden = false; lh.classList.remove('is-share'); if (mb) mb.hidden = true; const bc = worldData.transit && worldData.transit.beacon; const d = bc ? Math.max(0, Math.round(Math.hypot(player.x - bc.x, player.z - bc.z) - bc.r)) : 0; const t = (state.transit.kind === 'air' ? 'Flight to ' : 'Crossing to ') + state.transit.label + ' · ' + d + ' m to the beacon' + ' · schematic crossing, just you out here'; setChip(t, true); } else if (!nm && !state.transit && !LABEL_ONLY_LANDMARKS[state.city] && player && state.stage === 'play') { /* Lagos Island: the built landmark gets its name pill only. Not in LANDMARK_NAMES on purpose: no meet link, no stamp or passport star, no trail entry. */ lh.hidden = false; lh.classList.remove('is-share'); { const fgl = $('first-goal'); if (fgl) fgl.hidden = true; } /* #184 no stamp here, so no stale 'Stamp the ...' goal pill */ if (mb) mb.hidden = true; setChip(LABEL_ONLY_LANDMARKS[state.city] + ' · ' + Math.round(Math.hypot(player.x, player.z + 26)) + ' m', false); } else if (nm && player && state.stage === 'play') { /* #371 in a city the chip was a bare "36 m" whenever the pill was not carrying the same distance: a number with no subject, and the second distance on screen when it was. The pill always names its subject, so in cities the chip retires; the label-only districts keep theirs, because there it is the only thing that names the place. */ /* #423 once the landmark is stamped the line comes back as the way to its card: the name and the star, no second
         distance, and a tap that re-opens the same card after its eight seconds are gone. */
      const stampedHere = !!(state._passport && state._passport[state.city]);
      const phoneHud = window.matchMedia('(max-width: 520px)').matches; /* #302 the same breakpoint style.css uses to hide the pill */
      if (stampedHere && state._remember) { lh.hidden = true; } /* #300 one line at a time for the whole first session: the share pill waits until the return line has had its moment */
      else if (stampedHere) { lh.hidden = false; if (mb) mb.hidden = true;
        /* #324 once the spire is stamped this chip used to say "Share this card" while the mission had already moved on to
           collect or the traveler - the one instruction on a phone pointing at a place the player had finished with. Every
           mission step points somewhere now: while collect or the traveler is the current step the chip names it and its
           distance to the nearest live target, and the share line comes back only when there is no such step. */
        /* #325 the rule, not the two cases the reviewer found: the chip names the CURRENT step, always. With a target it
           adds the distance; without one it names the step alone, because on a phone the pill is CSS-hidden and a hidden
           chip would leave that player with a blank slot. The share line only appears when there is no step at all. */
        const stepNow = missionStep(), tgt = stepNow ? missionTarget() : null;
        const STEP_SHORT = { collect: 'Gem', traveler: 'Traveler', trail: 'Next city', stamp: 'Stamp' };
        const STEP_FULL = { collect: 'Collect 5 items', traveler: 'Find the traveler', trail: 'Visit another city', stamp: 'Stamp the spire' };
        /* #326 who carries the line, not whether a target exists: with no target the pill owns the slot when the pill is on
           screen, and the chip only speaks when it is not (a phone, where the pill is CSS-hidden). Never two copies of the
           same sentence stacked. With a target the chip carries the step and the distance. */
        /* #327 who carries the slot is decided in CSS, keyed on the [hidden] ATTRIBUTES of the pill and the daily line, never
           on a computed visibility test: on a phone the pill is CSS-hidden while still not [hidden] in a dozen states, so a
           computed test would say "no pill", put the words in the chip, and the existing CSS would hide the chip's text
           anyway - a blank slot. The chip writes its line; the stylesheet stands it down when the pill or the daily line is
           actually rendering. */
        if (stepNow === 'trail') {
          /* #328 main's call: the pill already reads "next <city>" on the trail step, which is a better line than a bearing
             to a gate, so the pill keeps that step and the chip stands down. The gate target above is still what the beam
             and the chevron point at. */
          lh.hidden = true;
        }
        else if (stepNow) {
          lh.hidden = false; lh.classList.remove('is-share');
          const d = tgt ? Math.round(Math.hypot(tgt.x - player.x, tgt.z - player.z)) : null;
          /* #1641 ONE SURFACE PRINTS THE DISTANCE, AT EVERY WIDTH. The chip used to own it and the card owned the name, which held
             until #1510 hid the chip on phones - after that a phone printed no distance anywhere, and a width condition would have
             made "who says how far" depend on the viewport, which nobody can hold in their head or test without enumerating
             widths. The mission line says the name and the distance; the chip says the step and nothing else. One sentence, true
             everywhere, and no second number beside it. */
          setChip(STEP_FULL[stepNow] || 'Next', true);
        }
        else { lh.hidden = false; lh.classList.add('is-share'); setChip(landmarkPlaceName(nm.replace(/ \([^)]*\)\s*$/, '')) + ' ★ · Share this card', true); } /* #602 the share state was the one caller still on the parenthetical strip alone: one stamp earlier the chip said "Big Ben" and the very next state said "Big Ben, Elizabeth Tower ★ · Share this card" - the same element, the same long name, one state later. Every line that names the landmark now goes through landmarkPlaceName. */
      } else {
        /* #302 incident 1: on a phone the Stamp pill is hidden by CSS (#187) and this chip is meant to carry the stamp
           instruction. Hiding it here too left a player who collected a gem away from the spire with nothing to read.
           The chip shows once the first collect has happened, only on the narrow screens where the pill is hidden, and
           stays out of the way while the return line owns the slot. On a desktop the pill is the instruction, so the
           chip stays out of it. */
        /* #511 the gate that used to be here was `firstCollected() || state._fgStamp`, and firstCollected() counts the first
           MOVE - so it held the chip back from every player before their first step, on every phone session, not from a
           rare case. On a phone the Stamp pill is CSS-hidden (#187), so before that step there was no line naming the
           mission at all, and the fallback meant to speak to that same player was dead (#509/#510 measured it, #512 fixed
           it). #302 held the chip back so it would not compete with the return line at spawn; a brand-new player has no
           return line, so that reason does not apply to them. It still leaves on its own when the thing is done, because
           the mission step moves on the moment the stamp lands. */
        if (phoneHud && !state._remember) {
          lh.hidden = false; lh.classList.remove('is-share'); if (mb) mb.hidden = true;
        }
        else { lh.hidden = true; lh.classList.remove('is-share'); if (mb) mb.hidden = true; }
      } /* #212 alone in the city: the Invite entry in the menu still covers sharing */ const dist = landmarkMetres(player.x, player.z); const hintsOn = prefGet('hints', 'off') === 'on', nmShort = nm.replace(/ \([^)]*\)\s*$/, ''); const nmPlace = landmarkPlaceName(nmShort); state._lmName = nmPlace; /* #1424k the walk card's escalation reads the name from where the chip computes it, so the two cannot
         name different places. The distance stops here: the chip is the only line that prints one now, and #476 is the
         precedent for deleting a number that is written and read nowhere. */ /* #320 on a phone the chip is the instruction, so Hints on does not put the hundred-character legend in it: that player
         gets the short stamp line like everyone else. The legend keeps its desktop rendering. */
      const phoneInstr = phoneHud && !state._remember;
      const hintsLine = 'Landmark (low-poly): ' + nm + ' · ' + dist + ' m' + ((state._passport && state._passport[state.city]) ? ' · ★ stamped in your passport' : ' · ☆ walk up to stamp it') + ((state._travFound && state._travFound[state.city]) ? ' · little traveler met' : ' · find the little traveler');
      const plainLine = nmPlace + ' · ' + metres(dist) + ((state._passport && state._passport[state.city]) ? (state._starLegend ? ' · ★ stamped' : ' · ★') : '');
      /* #318 on a phone the chip IS the instruction, so it wins over the verbose Hints line: that line is a legend, and a
         legend rendered in a 306px chip is a wall of text that runs into the icon rail. */
      /* #1510 the phone-instruction text is not computed any more: on a phone the chip is hidden below, so a string built for it would
         be a value nobody reads. The two remaining cases are the ones that still render. */
      /* #318 whether the chip is carrying an INSTRUCTION is decided here, where the text is chosen, and recorded on the element:
       the phone rule used to test for a "Stamp · " prefix, so with Hints on - where the text is the long hints line - it read
       the chip as a bare distance and showed a player "17 m" with no words at all. */
      /* #1510 THE STAMP CHIP IS GONE ON A PHONE, AT HIS ASK. He circled it on his own frame ("Remove both shit stamp") and the pin plus
         "Stamp · 15 m" was the landmark chip in its phone-instruction state. The mission line is a different element (`#first-goal`,
         "Collect Vada pav 0/5 · 12 m") and it already carries the direction, so nothing is lost and nothing replaces this: the chip
         still carries the landmark name on a desktop and still carries a share line, and only the phone instruction is removed.
         The text is built inside the branch that renders it, so the hidden state computes nothing. */
      if (!stampedHere) {
        if (phoneInstr) { const lh0 = $('landmark-hint'); if (lh0) lh0.hidden = true; }
        else { const t = discovery.hudHint || (hintsOn ? hintsLine : plainLine); setChip(t, !!discovery.hudHint || hintsOn); }
      }
      /* #1585 ONE TEXT SLOT, NOT TWO STACKED BARS. #1099 gave the screen a single text slot and the mission card respects it, but the
         landmark chip did not: on the hub the player saw "Walk to X Layer" in a dark pill and "Next: Stamp a landmark - 2 m - 4 left
         today" in a dark card, one above the other, saying almost the same thing. The first version of this rule was placed at the end
         of the WRONG block - inside the pickup loop, after a `continue` that skipped it for every pickup, so it never ran and the
         chip stayed on screen in a live take. It belongs here, after every branch that writes the chip's hidden state and before the
         arrival logic, and it is the last word on the chip for this frame. */
      if (state._nextThingUp) lh.hidden = true;
      // landmark arrival moment: first entry into the landmark disc per city visit - client-side only, session state only
      if (state._lmCity !== state.city) { state._lmCity = state.city; state._lmArrived = false; hideArrival(); if (state._trailCity !== state.city) { state._trailLine = null; state._trailCity = null; } /* #441 a trail line belongs to the city it was stamped in */ }
      /* #476 state._lmR is gone: the trigger reads the landmark's footprint now, and the ring radius was written twice and read
         nowhere after #475 - the same shape as the dead camBack constant that commit deleted. */
      /* #475 the welcome fires on the landmark's own footprint, not on the distance to the plaza centre: the plaza-centre test
         left 21 cities with a ring inside their own wall (the numbers are in tests/475-welcome-trigger.test.mjs), and it never
         fired at spawn in any city because the spawn is 4 m outside the ring. A gap of 1.5 m to the collider is reachable
         everywhere, because the collider itself stops the player at the boundary plus .55. */
      if (!state._lmArrived && gapToBase(player.x, player.z, worldData && worldData.landmarkBase) <= STAMP_RING) { state._lmArrived = true; state._lmBack = true; showArrival(nm); fireSparkles(player.x, 1.1, player.z); }
      /* #1424i re-entry to a landmark the player has stamped, where they have left a line of their own: the card comes back,
         because "the line I left here" is the thing someone walks back to find. Not the whole arrival - that does other work
         and would repeat it - and not on every pass, only on the pass that crosses the footprint again, which is what
         _lmArrived marks. The fact itself is asked once per city and is recorded on send, so a line written a moment ago is
         already known. */
      const lmGap = gapToBase(player.x, player.z, worldData && worldData.landmarkBase);
      if (stampedHere && state.account && state._lineCity !== state.city) { state._lineCity = state.city; state._lineHere = null; myLineHere(state.city); }
      /* #1424i walking back to a landmark the player stamped, where they left a line of their own, brings the card back: that
         line is the thing someone walks back to find. The card, not the arrival - the arrival stamps, awards, announces and
         fires sparkles, and running it again would repeat all of that. Once per crossing, re-armed only after they are more
         than 2.5 m clear, so standing on the spot does not re-fire it. The line fact is asked once per city and rewritten on
         send, so a line written a moment ago is already known here. */
      if (lmGap > 2.5) state._lmBack = false;
      if (lmGap <= 1.5 && stampedHere && !state._lmBack && state._lineHere === true && state._lineCity === state.city
          && (!state.panel || state.panel === 'none')) { state._lmBack = true; try { reopenStampCard(); } catch (e) {} }
      if (state._fgDist !== dist || state._fgCity !== state.city) { state._fgDist = dist; state._fgCity = state.city; syncFirstGoal(dist); } /* #163 */
    } else { lh.hidden = true; if (mb) mb.hidden = true; } } }
  const time = t / 1000;
  if (state._trav && player && state.stage === 'play') { const tv = state._trav;
    tv.group.position.y = tv.y + Math.sin(time * 2) * .06; // idle bob
    /* #310 when the traveler's mission is up and the player has not closed the distance, the character draws the eye
       itself: a warm pulse on its own materials, faster and brighter once after 20 s. No pop-up, no arrow, no new pill. */
    if (tv.mats) {
      const travUp = state._fgNext && !(state._travFound && state._travFound[state.city]);
      const td = Math.hypot(player.x - tv.x, player.z - tv.z);
      if (travUp && td > 4) {
        const help = _travHelpT0 > 0 && (Date.now() - _travHelpT0) > 20000;
        const k = (help ? .55 : .26) * (.5 + .5 * Math.sin(time * (help ? 3.4 : 1.5)));
        for (const m of tv.mats) m.emissiveIntensity = k;
        tv.group.scale.setScalar(1 + k * .07);
      } else { for (const m of tv.mats) m.emissiveIntensity = 0; tv.group.scale.setScalar(1); }
    }
    if (!(state._travFound && state._travFound[state.city]) && Math.hypot(player.x - tv.x, player.z - tv.z) < 2.5) { (state._travFound = state._travFound || {})[state.city] = 1; markStep('trav'); /* #381 one voice per event: the reward toast names them, so the plain find toast stands down */ fireSparkles(tv.x, 1, tv.z); if (Object.keys(state._travFound).length >= Object.keys(LANDMARK_NAMES).length && !state._travDone) { state._travDone = true; setTimeout(() => { pushToast('You met every little traveler in the world!', 'travall', true); try { sfxTrail(); } catch (e) {} }, 3600) /* #1337 the collection-complete cue: meeting every traveler is the same kind of event as finishing a trail, so it plays the same figure rather than a new one nobody has learned */; } meetTraveler(state.city); } } // #381 the find pays once per traveler per day; the passport star stays session-only
  for (const p of pickups) {
    if (!p.alive) { // collect pop-out: quick overshoot then shrink away while rising; ends hidden with scale reset
      if (p.popT !== undefined) { p.popT += dt; const k = p.popT / .3;
        if (k >= 1) { p.model.visible = false; p.model.scale.set(1, 1, 1); p.popT = undefined; }
        else { const u = k < .4 ? 1 + .45 * (k / .4) : 1.45 * Math.max(0, 1 - (k - .4) / .6);
          p.model.scale.set(u, u, u); p.model.position.y = worldData.groundY() + 1.25 + k * 1.1; } }
      continue; }
    if (p.growT !== undefined) { p.growT += dt; const k = Math.min(1, p.growT / .35); // respawn grow-in: fast ease-out, tiny settle overshoot
      const u = .25 + .75 * (1 - (1 - k) * (1 - k)) + .12 * Math.sin(k * Math.PI);
      if (k >= 1) { p.model.scale.set(1, 1, 1); p.growT = undefined; } else p.model.scale.set(u, u, u); }
    p.model.rotation.y += dt * 1.4;
    p.model.position.y = worldData.groundY() + 1.25 + (p.guided ? .6 : 0) + Math.sin(time * 2 + p.t) * (p.guided ? .32 : .22); /* #331 the guided item floats higher and bobs more */
    if (state._collectRecovery || state._collectPaused || !state._pickupsReady || state._pingAckGen !== state._cityGen || Date.now() < (state._collectHoldUntil || 0)) continue;
    const dx = p.x - (player ? player.x : 1e9), dz = p.z - (player ? player.z : 1e9);
    if (dx * dx + dz * dz < 4.6) onCollect(p);
    /* #1585 ONE TEXT SLOT, NOT TWO STACKED BARS. #1099 gave the screen a single text slot and the mission card respects it, but the
       landmark chip did not: on the hub the player saw "Walk to X Layer" in a dark pill and "Next: Stamp a landmark · 2 m · 4 left
       today" in a dark card, one above the other, saying almost the same thing. Two bars with one message is the thing he asked us to
       stop doing. While the card is up the chip does not draw - the card carries the instruction, and when it is dismissed the chip
       comes back on the next frame. The chip's text is still computed, so nothing is left stale for the frame that shows it again. */
  }
  const rm133 = reducedMotion(); /* #133: reduced motion stops decorative ambient loops (clouds, butterflies, birds, flapping banners, bobbing markers) */
  if (!rm133) for (const c of worldData.clouds) { c.position.x += dt * .7; if (c.position.x > 220) c.position.x = -220; }
  for (const b of (rm133 ? [] : worldData.butterflies)) {
    b.userData.t += dt;
    b.userData.w1.rotation.y = Math.sin(b.userData.t * 14) * .8;
    b.userData.w2.rotation.y = -Math.sin(b.userData.t * 14) * .8;
    b.position.x += Math.sin(b.userData.t * .7) * dt * 1.2;
    b.position.z += Math.cos(b.userData.t * .5) * dt * 1.2;
    b.position.y = 2.2 + Math.sin(b.userData.t * 1.7) * .5;
  }
  /* #67 birds: six small dark birds circle slowly above the player; wings flap, no assets, no effect on collisions */
  if (!birdsGrp) {
    birdsGrp = new Group(); birdsGrp.name = 'birds'; birdsGrp.userData.birds = [];
    const bm = new MeshBasicMaterial({ color: '#f2efe6', side: DoubleSide }), wg = new PlaneGeometry(.9, .32);
    for (let i = 0; i < 6; i++) {
      const g = new Group(), body = new Mesh(new BoxGeometry(.22, .16, .5), bm);
      const l = new Mesh(wg, bm), r = new Mesh(wg, bm); l.position.x = -.5; r.position.x = .5; g.add(body, l, r);
      birdsGrp.add(g); birdsGrp.userData.birds.push({ g, l, r, a: i * 1.05, rad: 22 + i * 3, h: 11 + (i % 3) * 2, sp: (.16 + i * .015) * (i % 2 ? 1 : -1), ph: i });
    }
    scene.add(birdsGrp);
  }
  { const px = player ? player.x : camera.position.x, pz = player ? player.z : camera.position.z, tt = performance.now() / 1000;
    birdsGrp.visible = state.stage === 'play' && !state.monsoon && !rm133;
    if (birdsGrp.visible) for (const b of birdsGrp.userData.birds) {
      b.a += b.sp * dt; const x = px + Math.cos(b.a) * b.rad, z = pz + Math.sin(b.a) * b.rad;
      b.g.position.set(x, b.h + Math.sin(tt * .6 + b.ph) * 1.2, z); b.g.rotation.y = -b.a + (b.sp > 0 ? 0 : Math.PI);
      const fl = Math.sin(tt * 7 + b.ph * 2) * .6; b.l.rotation.z = fl; b.r.rotation.z = -fl;
    } }
  if (rainPts && rainPts.visible) {
    const arr = rainPts.geometry.attributes.position.array;
    /* #27 wind: rain drifts with a slow gust; direction and strength come from the city name */
    let wh = 5; for (const c of String(state.city)) wh = (wh * 31 + c.charCodeAt(0)) >>> 0;
    const wt = performance.now() / 1000, gust = .6 + .4 * Math.sin(wt * .35) * Math.sin(wt * .13 + 1), wa = (wh % 628) / 100, ws = (3 + (wh >> 5) % 6) * gust;
    const wx = Math.cos(wa) * ws, wz = Math.sin(wa) * ws;
    if (rainNode) rainNode.f.frequency.value = 1100 + 500 * gust;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] -= dt * 26; arr[i] += wx * dt; arr[i + 2] += wz * dt;
      if (arr[i + 1] < 0) { arr[i] = camera.position.x + rand(-40, 40); arr[i + 1] = 38; arr[i + 2] = camera.position.z + rand(-40, 40); }
    }
    rainPts.geometry.attributes.position.needsUpdate = true;
  }
  sparksTick(dt);
  updateLabels();
  stageTick(dt);
  footballTick(dt);drivePracticeTick(dt);clothingVenueTick();
  }
  camGuard(); /* #251 the camera may not sit inside world geometry, and it is null-tolerant: camPointBlocked reads worldData only if there is one */
/* #251 camera guard: the spire is the first thing a new player walks into, and walking into it put the camera inside the model. Pull the camera in toward its target until it is outside every collider. */
function camPointBlocked(x, y, z) {
  const cs = worldData && worldData.colliders; if (!cs) return false;
  for (const c of cs) {
    if (c.off) continue;
    const top = typeof c.h === 'number' ? c.h : 1e9;
    if (y > top) continue;
    if (c.hw !== undefined) { if (Math.abs(x - c.x) < c.hw + .7 && Math.abs(z - c.z) < c.hd + .7) return true; }
    else if (typeof c.r === 'number' && Math.hypot(x - c.x, z - c.z) < c.r + .7) return true;
  }
  return false;
}
function camGuard() {
  /* #390 while the join card is up the player has not been placed yet: the pre-reveal position sits inside a collider's
     margin, so this guard fired on 35 of 36 frames and walked the camera from the spawn framing onto the avatar's head -
     a black wedge in the corner of the phone frame and dark planes at 1440. The guard's premise (a player standing
     somewhere with a wall behind them) does not hold before the reveal, so it does not run. From the tap onward nothing
     changes: measured 0 blocked frames out of 9 at play, camera at 9.93 m. */
  if (state.stage === 'onboard') return;
  const t = cam && cam.target; if (!t) return;
  const p = camera.position;
  if (!camPointBlocked(p.x, p.y, p.z)) return;
  for (let f = .9; f > .15; f -= .1) {
    const x = t.x + (p.x - t.x) * f, y = t.y + (p.y - t.y) * f, z = t.z + (p.z - t.z) * f;
    if (!camPointBlocked(x, y, z)) { camera.position.set(x, y, z); return; }
  }
  camera.position.set(t.x + (p.x - t.x) * .15, t.y + (p.y - t.y) * .15, t.z + (p.z - t.z) * .15);
}
  phMark('hud');
  renderer.render(scene, camera);
  phMark('render');
  if (_ph.on) _ph.n++;
  if (state._snapCb) { const cb = state._snapCb; state._snapCb = null; try { renderer.domElement.toBlob(cb, 'image/png'); } catch { cb(null); } } /* photo mode: read the canvas in the same task as the render, no preserveDrawingBuffer needed */
}

/* ---------- #399 share card: one picture of one real place, drawn on the player's own screen ---------- */
function grabFrame() { /* the render loop hands back the canvas in the same task it rendered it, so no preserveDrawingBuffer is needed */
  return new Promise(resolve => {
    let done = false;
    const finish = b => { if (!done) { done = true; resolve(b); } };
    try { state._snapCb = finish; } catch { finish(null); }
    setTimeout(() => finish(null), 2500);
  });
}
function shareTitle() {
  const land = (LANDMARK_NAMES[state.city] || '').replace(/\s*\([^)]*\)\s*$/, '');
  const city = (CITY_DEFS[state.city] || {}).name || state.city;
  return land ? land + ' · ' + city : city;
}
function shareStreak() { const p = $('streak-pill'); const n = p && !p.hidden ? parseInt((p.textContent || '').replace(/[^0-9]/g, ''), 10) : 0; return Number.isFinite(n) ? n : 0; }
async function shareCard() {
  if (!state.account || state.transit) return;
  const btn = $('la-share-btn'); if (btn) btn.disabled = true;
  try {
    /* #410 the share shot gets its own camera. The player's camera is clamped to 4.5-15 units by the phone controls, which is
       right for walking and useless for a photograph, so the card clones a camera, aims it at the landmark from the square,
       renders one 1200x630 frame with it, and puts everything back. Markers (the landmark beacon, rain, ribbons) are hidden
       for that frame: a photograph of a building should not have a light beam brighter than the building in it. */
    let frame = null;
    {
      const R = window.__lk && window.__lk.renderer, S = window.__lk && window.__lk.scene, C = window.__lk && window.__lk.camera;
      const av0 = (window.__lk && window.__lk.player && window.__lk.player.group) || null;
      const w0 = R ? R.domElement.width : 0, h0 = R ? R.domElement.height : 0;
      const hidden = [];
      let av1 = null, avRest = null; /* #1466c declared outside the try: the restore runs after it, and a const inside the block threw there and killed the whole share */
      try {
        const cam2 = C.clone();
        /* #1466 THE CHARACTER STAYS IN THE FRAME. This line hid the avatar so the card was a photograph of a building; the point of
           a share is a photograph of a player standing in a place. The restore below still puts it back exactly as it was. */
        S.traverse(o => {
          if (!o.isMesh || !o.visible) return;
          const m = o.material;
          if (m && m.transparent && (m.opacity === undefined || m.opacity < 0.6)) { hidden.push(o); o.visible = false; }
        });
        /* #416 the shot measures the landmark instead of assuming one distance for all of them. The hand-tuned 30 m framed
           the Westerkerk and left the Giza pyramids sitting in the bottom half of the card under a band of empty sky: a
           church tower and a pyramid do not share a camera. So the shot unions the landmark's own meshes in the square,
           then fits their height and width into the card's field of view. Checked against the frame that was tuned by eye:
           the Westerkerk measures 19.4 m and this returns a 30 m shot with the camera at 9.2 m, which is that frame.
           Meshes wider than 40 m or shorter than 1.2 m are the ground, the roads and the paving, not the landmark. */
        const SQX = 0, SQZ = -26; /* the landmark square is at (0,-26) in every city */
        let lo = 1e9, hi = -1e9, rad = 0, seen = 0;
        {
          /* Two passes, because the square also holds the nave, the plaza and the neighbours' roofs: the height comes from
             everything standing in the square, but the width comes only from the upper mass of the tallest thing there -
             the tower and not the church it stands on, or the row of buildings behind it. The first version measured the
             width of everything and pushed the Westerkerk out to 45 m, smaller than the frame it was tuned to. */
          const bb = new Box3(), cand = [];
          S.traverse(o => {
            if (!o.isMesh || !o.visible || !o.geometry) return;
            bb.setFromObject(o);
            if (!isFinite(bb.min.y) || bb.max.y - bb.min.y < 0.5) return;
            const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
            if (Math.hypot(cx - SQX, cz - SQZ) > 16) return;
            if (Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) > 40) return;
            if (bb.max.y < 1.2) return;
            cand.push({ min: bb.min.clone(), max: bb.max.clone() });
          });
          seen = cand.length;
          for (const c of cand) { lo = Math.min(lo, c.min.y); hi = Math.max(hi, c.max.y); }
          const top = seen ? hi * 0.55 : 0;
          for (const c of cand) {
            if (c.max.y < top) continue;
            for (const px of [c.min.x, c.max.x]) for (const pz of [c.min.z, c.max.z]) {
              const d = Math.hypot(px - SQX, pz - SQZ); if (d > rad) rad = d;
            }
          }
        }
        const LH = seen >= 4 ? Math.max(4, hi - lo) : 19.4; /* nothing measurable: the Westerkerk numbers */
        const LR = seen >= 4 ? Math.max(2.5, rad) : 4;
        const T2 = Math.tan(42 * Math.PI / 360);
        /* Height decides the distance. Width does not, and that is a measured choice: the card is 1.9:1, so a shot that
           fits the height already shows about 45 m of city at the Westerkerk's distance and 28 m at the pyramids', which
           covers every landmark whose width is not several times its height. A width term was tried first and pushed the
           Westerkerk out to 40 m, smaller than the frame it was tuned to, because the square's neighbours came along in
           the measurement. LR is kept in the debug record for the day a landmark needs it. */
        const fitH = (LH / 2) / T2;
        /* #1466c a rig can shoot the tighter variant without a second build, so both cards in the comparison come from the same code */
        const dist = Math.min(120, Math.max(10, fitH * 1.18)) * (window.__lkShareDistScale || 1);
        const aimY = seen >= 4 ? lo + LH * 0.45 : 9.2;
        cam2.fov = 42; cam2.aspect = 1200 / 630;
        /* #1466d THE AIM IS PART OF THE COMPOSITION. Moving the player toward a camera that looks horizontally at the spire's
           mid-height puts him lower in the frame the closer he comes - at 0.62 of the distance from the camera he projects 16
           degrees below centre, which is 79% of the way to the bottom edge, behind the name band. So the shot takes its height
           from the ground the player is standing on rather than from the spire's midpoint, and the spire still frames whole
           because the distance is unchanged and the aim stays on the landmark. */
        /* #1466e MEASURED, THEN PUT BACK. The card that read well (#928) shot from the spire's mid-height with the player where
           he stood. Three compositions were shot against the live build - eye height with him 0.38 forward, 0.55 forward, and the
           tighter pull-in - and none of them beats it: the spire is 20.6 m at 31.66 m, 33 degrees of a 42 degree frame, so there
           is no vertical room left to lift a 40-60px figure clear of the name band. Bringing him forward makes him bigger and
           drops him into the band; bringing him back crops him at the edge. The defaults are the #928 shot, and the hooks stay
           for the day the band or the framing changes. */
        const eyeH = (typeof window.__lkShareEye === 'number' && isFinite(window.__lkShareEye)) ? window.__lkShareEye : aimY;
        cam2.position.set(SQX, eyeH, SQZ + dist);
        cam2.lookAt(SQX, aimY, SQZ);
        cam2.updateProjectionMatrix();
        window.__lkShareCam = { dist: +dist.toFixed(2), aimY: +aimY.toFixed(2), h: +LH.toFixed(2), r: +LR.toFixed(2), meshes: seen };
        if (R) R.setSize(1200, 630, false);
        /* #1466c THE PLAYER READS AS A PERSON, NOT A SMUDGE. He stands at the landmark's foot, so he and the spire are the same
           distance from this camera and their sizes are locked together: 2-3x on the figure is 2-3x on the spire, which does
           not fit a 630px card. So the shot composes him a few metres toward the camera, the way a photograph of a person at a
           landmark does, and puts him back exactly where he stood afterwards. Measured against the same card before this line:
           the figure went from ~20px to the size a person reads at in a thumbnail. */
        av1 = (window.__lk && window.__lk.player && window.__lk.player.group) || null;
        /* #1466f NO MOVE UNLESS ASKED FOR. The default here was 1.0, meaning `SQZ + dist`, which is the CAMERA's own z: the
           avatar was put at the lens for every share and the card lost him entirely - three variants came back byte-identical
           because all three had him behind the camera. A null default leaves him where he stands, which is the #928 shot; a rig
           asks for a fraction and gets the composed version. */
        const fwd = (typeof window.__lkShareAvZ === 'number' && isFinite(window.__lkShareAvZ)) ? window.__lkShareAvZ : null;
        if (av1 && fwd !== null) {
          avRest = { x: av1.position.x, y: av1.position.y, z: av1.position.z, ry: av1.rotation.y };
          av1.position.set(SQX + 2.0, av1.position.y, SQZ + dist * fwd);
          av1.updateMatrixWorld(true);
        }
        R.render(S, cam2);
        frame = await (await fetch(R.domElement.toDataURL('image/jpeg', 0.9))).blob();
      } catch { frame = null; }
      for (const o of hidden) o.visible = true;
      if (av0) av0.visible = true;
      if (avRest && av1) { av1.position.set(avRest.x, avRest.y, avRest.z); av1.rotation.y = avRest.ry; av1.updateMatrixWorld(true); }
      if (R) { try { R.setSize(w0, h0, true); } catch { /* the loop resets it next frame */ } }
    }
    if (!frame) frame = await grabFrame();
    const W = 1200, H = 630, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'); g.fillStyle = '#07090b'; g.fillRect(0, 0, W, H);
    /* The phone frame is portrait and the card is landscape, so the card takes the middle band of it - and takes it tight:
       the third-person camera cannot pull back past 15 units (cam.dist is clamped), so cropping is what makes the landmark
       the subject instead of one object in a cityscape. */
    if (frame) { try {
      const bmp = await createImageBitmap(frame);
      /* a true 1.9:1 slice, 62% of the frame width, centred on the landmark: cropping width and height together is what
         zooms without stretching, and the phone camera cannot pull back past 15 units to do it optically */
      const sameAspect = Math.abs(bmp.width / bmp.height - W / H) < 0.05; /* the shot camera already renders the card aspect */
      const bandW = bmp.width * (sameAspect ? 1 : 0.62);
      const bandH = bandW * (H / W);
      const sx = Math.max(0, (bmp.width - bandW) / 2);
      const sy = Math.max(0, Math.min(bmp.height - bandH, bmp.height * 0.5 - bandH / 2));
      g.drawImage(bmp, sx, sy, bandW, bandH, 0, 0, W, H);
    } catch { /* a card of the place name alone is still true */ } }
    const grad = g.createLinearGradient(0, H * .38, 0, H); grad.addColorStop(0, 'rgba(7,9,11,0)'); grad.addColorStop(1, 'rgba(7,9,11,.94)');
    g.fillStyle = grad; g.fillRect(0, H * .38, W, H * .62);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = '#ff8a2a'; g.font = '800 30px system-ui, sans-serif'; g.fillText('VAGRO', 56, 84);
    const land = (LANDMARK_NAMES[state.city] || '').replace(/\s*\([^)]*\)\s*$/, '');
    const city = (CITY_DEFS[state.city] || {}).name || state.city;
    g.fillStyle = '#f7f3ec'; g.font = '800 66px system-ui, sans-serif'; g.fillText(land || city, 56, H - 150, W - 112);
    g.fillStyle = 'rgba(247,243,236,.78)'; g.font = '600 34px system-ui, sans-serif'; g.fillText(city, 56, H - 100, W - 112);
    const nm = String((state.account.name || '')).trim();
    const st = shareStreak();
    g.fillStyle = '#ffd98a'; g.font = '700 30px system-ui, sans-serif';
    g.fillText(nm + (st > 0 ? ' · ' + st + (st === 1 ? ' day streak' : ' days in a row') : ''), 56, H - 44, W - 112);
    let b64 = '';
    for (const q of [0.82, 0.7, 0.6, 0.5]) {
      const data = c.toDataURL('image/jpeg', q);
      b64 = data.slice(data.indexOf(',') + 1);
      if (Math.floor(b64.length * 3 / 4) <= 300 * 1024) break;
    }
    /* #419 a probe sets window.__lkDryShare: the capture, the words and the encode are the same code, but the post is a dry
       run, so a marked test account gets the finished image back and publishes nothing. */
    const dryRun = !!window.__lkDryShare;
    const r = await api('/share', { method: 'POST', body: JSON.stringify({ playerId: state.account.playerId, city: state.city, at: MEET_LANDMARKS[state.city] || '', title: shareTitle(), jpeg: b64, dry: dryRun || undefined }) });
    if (dryRun) { if (r && r.jpeg) { window.__lkDryCard = r.jpeg; pushToast('Dry run: the card is rendered, nothing was published'); } else pushToast('Dry run failed: ' + ((r && r.error) || 'no image back')); return; }
    if (!r || !r.url) { refuse('Could not make the card'); return; }
    const text = shareTitle() + ' - ' + nm + ' in Vagro';
    if (navigator.share) { try { await navigator.share({ title: text, text, url: r.url }); return; } catch { /* they closed the sheet: fall through to copying */ } }
    try { await navigator.clipboard.writeText(r.url); pushToast('Card link copied'); } catch { pushToast('Card link: ' + r.url); }
  /* #1389 every refusal the share route can send is a sentence the player can act on - sign in, unknown city, a JPEG
     under 300 KB, test accounts do not publish - and all of them arrived as this one line. Same rule as #1383/#1386. */
  } catch (e) { refuse(refusalText(e, 'Could not make the card'), 'card'); }
  finally { if (btn) btn.disabled = false; }
}
/* ---------- landmark arrival moment (client-side only; no points, no persistence, no sharing) ---------- */
let arrivalTimer = 0;
/* #572 the card is the one moment every new player meets, and in a city with no trail on it the card ended with "in your
   passport" and no next step - the hub is exactly that case. One line, the same nouns the chip uses, and only when the trail
   line is not already saying it.
   #596 one writer, called from two places: the card's own open, and the frame loop when the mission step moves under a card
   that is still up. 1299 lets the card live its full eight seconds, which is long enough to finish the step the line names
   while the line is still on screen - measured on the live build, collecting the last item with the card open left "Next:
   collect the glowing items here" up for the rest of the card's life. */
function syncCardNext() {
  const nx = $('la-next'); if (!nx) return;
  let line = '';
  /* #1424i a card opened by someone walking back to a place they have already been is not an arrival, and it must not talk to
     them as if it were. "Next: collect the glowing items here" is the first-visit instruction; on a walk-back the card has already
     said the thing they came for, in the passport line above, and repeating the arrival's next step tells a returning player to
     do what they did last time. The flag is set where the card is reopened and cleared where it is closed. */
  if (!state._cardReturn) {
    if (!(state._trailLine && state._trailCity === state.city)) {
      const step = missionStep();
      if (step === 'collect') line = 'Next: collect the glowing items here';
      else if (step === 'traveler') line = 'Next: find the little traveler hiding nearby';
    }
  }
  if (nx.textContent !== line) nx.textContent = line;
  nx.hidden = !line;
}
function showArrival(nm) {
  const el = $('landmark-arrival'); if (!el) return;
  state._cardReturn = false; /* an arrival is an arrival: the next-step line belongs on it */
  prefSet('fgstampcity', state.city); /* #214 the next-step pill retires once the player reaches a different city */
  if (prefGet('starkey', '') !== '1') { prefSet('starkey', '1'); state._starLegend = true; } /* #215 the star says what it means, in place, for the first stamp only */
  bumpGoal('stamp', null, 1, { quiet: true }); sfxStamp(); markStep('stamp'); try { touch('_firstStampMs'); } catch (e) {} /* #593 the answer was only ever used for the card's Goal done line, which is gone: the points line under it already confirms the stamp, and it was the one sentence on the card telling the player something they had just done themselves */
  /* #299 the line a first session ends on. It is armed only when the player arrived with no stamp at all, in any city:
     the rule is about the session, not about which spire. The number is the streak the server returned for this visit. */
  /* #303 the line is armed from the stamp route's answer (stampsEver === 1), not here: the only honest first-ever test is
     the server's lifetime count, and the local passport and goal store both answer a different question. */ /* #198 batch 2 */
  (state._passport = state._passport || {})[state.city] = nm; // session-only landmark stamps; never persisted, no points
  try { recordVisit(localStorage, state.account?.playerId, state.city); } catch { /* Session stamps work without storage. */ }
  try { // trail progress toast: tell the player how far each trail has come when this city is a stop on it
    const vis = c => { try { return savedVisit(localStorage, state.account?.playerId, c); } catch { return false; } };
    const wc = window.LWElysium?.collection?.()?.cities || [];
    /* #441 the trail line belongs on the card, not in a toast that vanishes: it is the only sentence in that moment about
       what to do next, so it stays where the player is already reading and the pill takes it over when the card closes. */
    state._trailLine = null; state._trailCity = null;
    for (const t of trails) if (t.cities.includes(state.city)) {
      const r = trailProgress(t, state._passport, wc, vis);
      if (r.next) { state._trailLine = { name: t.name, count: r.count, stops: r.stops.length, next: r.next }; state._trailCity = state.city; }
      /* #1339 finishing a trail is a one-time event, and this branch runs on every arrival at any city that is a stop on it,
         so the line and the cue used to fire every time the player walked back to the same landmark. The #1331 comment
         claimed once per trail and the code did not: showArrival is per arrival, guarded only by _lmArrived, which resets on
         a city change. Announced once per trail, ever, by a pref keyed on the trail's own name. */
      /* #1344 the guard has to fail closed when storage does. prefSet swallows a failed write and prefGet returns the default,
         so with storage blocked - private mode, quota, storage switched off - the pref read back empty every time and the
         same trail announced on every arrival: the exact defect #1322 fixed for the share window. The in-memory set is the
         authority for this session; the pref only carries it across reloads. Per device, not per account, on purpose: the
         announcement is about what this screen has already told the person holding it, and a second player on the same
         device should not be told a trail they never walked is complete. */
      else if (!(state._trailAnn && state._trailAnn[t.name]) && prefGet('trailann:' + t.name, '') !== '1') {
        (state._trailAnn = state._trailAnn || {})[t.name] = 1; prefSet('trailann:' + t.name, '1');
        pushToast(t.name + ' complete. Badge earned in your Passport.', 'trail-progress'); try { sfxTrail(); } catch (e) {} }
      break;
    }
    { const tl = $('la-trail'); if (tl) {
        const L = state._trailLine;
        tl.textContent = L ? (L.name + ' \u00b7 ' + L.count + ' of ' + L.stops + ' \u00b7 next ' + ((CITY_DEFS[L.next] || {}).name || L.next)) : '';
        tl.hidden = !L;
    } }
    syncCardNext(); /* #596 the same line the frame loop redraws when the step changes */
  } catch { /* toast is cosmetic */ }
  window.LW_SESSION_PASSPORT = state._passport; window.LW_PLAYER_NAME = (state.account && state.account.name) || window.LW_PLAYER_NAME; if (window.LWElysium && window.LWElysium.sessionStamp) window.LWElysium.sessionStamp(state.city);
  if (Object.keys(state._passport).length >= Object.keys(LANDMARK_NAMES).length && !state._passportDone) { state._passportDone = true; for (let i = 1; i <= 3; i++) setTimeout(() => { if (player) fireSparkles(player.x, 1.1 + i * .5, player.z); }, i * 450); } // full passport: one extra sparkle salute, session flag only
  /* #393 the city is already in the brand bar at the top of the screen, so the card does not say it again: the title keeps the
     name of the place and the description keeps the sentence about it. A landmark with no fact gets no description line. */
  $('la-name').textContent = nm.replace(/\s*\([^)]*\)\s*$/, '');
  const fact = LANDMARK_FACTS[state.city] || '';
  { const sub = $('la-sub'); if (sub) { sub.textContent = fact; sub.dataset.base = fact; sub.hidden = !fact; } }
  /* #593 the card no longer says Goal done: Stamp a landmark. Measured on the live build, a first stamp's card carried six lines
     and three buttons: the name, the landmark fact, the goal line, the points line, the passport line and the next step. The goal
     line is the only one that tells the player something they did themselves, and the points line under it confirms it better.
     The element stays and is cleared here, because reopening the card (#423) draws the same card and it must never inherit text. */
  { const gl = $('la-goal'); if (gl) { gl.textContent = ''; gl.hidden = true; } }

  const panelOpen = state.panel && state.panel !== 'none';
  el.hidden = !!panelOpen; // stamp lands either way; the banner yields to any open side panel
  try { postcardsShow(state.city); state._pcShownAt = Date.now(); } catch { /* a postcard never blocks a stamp */ } /* #372 */
  try { claimStamp(state.city); } catch { /* a reward must never block a stamp */ } /* #380 */
  if (!panelOpen) { clearTimeout(arrivalTimer); arrivalTimer = setTimeout(hideArrival, 8000); state._cardAt = player ? { x: player.x, z: player.z, t: Date.now() } : null; state._cardStep = missionStep(); }
}
/* #339 the stamp card is a reward, not a wall, and it gives way to the player: walking 2.5 m away from where it opened, after
   a 1.5 s beat so a glance is not a dismissal, closes it. A player who stands still and reads keeps the full eight seconds.
   #592 a pickup no longer closes it. Measured on the live build at 360x640 with a gem inside the stamp ring: the card opened
   and was gone again in 110 ms in one run and 242 ms in another, so the one moment the loop tells a player they did something
   - the landmark name and fact, the points line and the passport line - was never read. The
   pickup rule was standing in for "the player has moved on", and the walk-away rule says that itself. */
function hideArrival() { const el = $('landmark-arrival'); if (el) { el.hidden = true; el.classList.remove('is-cards'); } state._cardReturn = false;
  /* #1424i and the next-step line leaves with the card. Clearing it only on the reopen path (the previous commit) is correct today
     only because both openers rewrite the line before it is read; that made the blank load-bearing, so it moves here, where the
     card stops existing. Two openers is still what holds the kind of a card together - showArrival sets it false, reopenStampCard
     sets it true - and this clear is what stops the text outliving either of them. */
  { const nx = $('la-next'); if (nx) { nx.textContent = ''; nx.hidden = true; } }
  clearTimeout(arrivalTimer); state._cardAt = null;
}
/* #423 the stamp card used to be a one-shot: it hid itself after eight seconds and nothing in that city brought it back.
   The landmark line and the passport row now re-open the same card. Re-opening stamps nothing, awards nothing and records
   nothing - it only redraws what the stamp already earned. */
/* #1424i whether this player has left a line at this city, asked once per city when they are standing on the landmark. The
   answer only makes the chip open the card, so a failure is recorded as no line rather than retried. */
async function myLineHere(city) {
  try {
    const r = await api('/players/' + state.account.playerId + '/postcards?city=' + encodeURIComponent(city));
    state._lineHere = !!((r && r.cards) || []).some(c => c.mine);
  } catch { state._lineHere = false; }
}
function reopenStampCard() {
  const el = $('landmark-arrival');
  if (state.transit) return; /* a crossing is not a city: no stamp card belongs over it */
  const nm = LANDMARK_NAMES[state.city];
  if (!el || !nm || !(state._passport && state._passport[state.city])) return;
  if (state.panel && state.panel !== 'none') { try { setPanel('none'); } catch { /* the card can still open over it */ } }
  el.classList.remove('is-cards');
  $('la-name').textContent = nm.replace(/\s*\([^)]*\)\s*$/, '');
  const fact = LANDMARK_FACTS[state.city] || '';
  { const sub = $('la-sub'); if (sub) { sub.textContent = fact; sub.dataset.base = fact; sub.hidden = !fact; } }
  { const gl = $('la-goal'); if (gl) { gl.textContent = ''; gl.hidden = true; } }
  { const aw = $('la-award'); if (aw) aw.hidden = true; }
  el.hidden = false;
  state._cardReturn = true; /* this card was reopened by the player, not opened by an arrival: syncCardNext reads it */
  /* and the line an earlier arrival wrote is cleared here, because the flag stops new writes and does not erase an old one:
     measured on the walk-back after the flag landed, the card still carried "Next: collect the glowing items here" from the
     arrival that stamped this city. */
  { const nx = $('la-next'); if (nx) { nx.textContent = ''; nx.hidden = true; } }
  try { postcardsShow(state.city); } catch { /* a postcard never blocks the card */ }
  clearTimeout(arrivalTimer); arrivalTimer = setTimeout(hideArrival, 8000);
  state._cardAt = player ? { x: player.x, z: player.z, t: Date.now() } : null;
}
/* #381 meeting a city's traveler: the server decides the reward and the once-a-day rule, and the toast names the person and
   where they came from, so the reward teaches what it is rewarding. */
async function meetTraveler(city) {
  if (!state.account || !state.account.playerId) return;
  try {
    const r = await api('/players/' + state.account.playerId + '/traveler', { method: 'POST', body: JSON.stringify({ city }) });
    if (!r || !r.ok) return;
    if (typeof r.points === 'number') setPoints(r.points);
    /* #382 a real person, or nothing: the last player who actually arrived here, with how long ago */
    if (r.none) { pushToast('Nobody has walked in here yet', 'travmeet', true); /* #1350 this is an answer, not a refusal: the player tapped the arrival chip and got the true state of a quiet city (#334). #1347 classified it by its words and made the game rude; the cue belongs to the act of refusing, not to the vocabulary of the line. */ state._lastArrival = null; return; }
    const ago = r.agoMin == null ? '' : (r.agoMin < 60 ? r.agoMin + ' min ago' : r.agoMin < 1440 ? Math.round(r.agoMin / 60) + ' h ago' : Math.round(r.agoMin / 1440) + ' days ago');
    const who = r.name + (r.country ? ', ' + r.country : '') + (ago ? ' \u00b7 here ' + ago : '');
    /* #334 the only sentence on screen that proves another person exists, kept past the three seconds the toast lives: the slot
       that goes dead after the chain carries it, and a tap opens the travel list. The server only sends a human arrival, so an
       empty slot is the honest state when nobody has been here. */
    state._lastArrival = { name: r.name, country: r.country || null, at: Date.now() - (Number(r.agoMin) || 0) * 60000, city: state.city };
    /* #337 when the arrival line can carry the sentence it does, and the toast stays quiet: two copies stacked for 3.4 s read as a
       stutter, and the line is the copy that lasts. The toast keeps its job only where the line cannot show - the goal pill owns the
       screen there - because there it is the only carrier. */
    let carried = false;
    try { syncDailyLine(); const dl0 = $('daily-line'); carried = !!(dl0 && dl0.getBoundingClientRect().width > 0 && / was here /.test(dl0.textContent || '')); } catch (e) {}
    if (!carried) { if (Number(r.awarded) > 0) pushToast('Last arrival: ' + who + ' \u00b7 +' + r.awarded + ' points', 'travmeet', true);
    else pushToast('Last arrival: ' + who + ' \u00b7 met today', 'travmeet', true); try { sfxMeet(); } catch (e) {} }
  } catch { pushToast('You found the little traveler!', 'trav', true); /* offline: still tell them they found someone */ }
}
/* #380 the first stamp of a landmark pays, and the card says so next to the score: the number moves at the moment they did
   the thing. The server decides - the insert into stamps is the test - so a re-stamp of the same landmark pays nothing and
   two taps in flight cannot pay twice.

   #1463 A STAMP THAT NEVER REACHED THE SERVER IS NOT A STAMP, and it used to vanish without a word: the catch below was a
   comment. Measured on the rig with this POST failed at the transport (ops/rig/stamp-fail.mjs, 14 one-second samples of the
   arrival card): no line on screen anywhere, apiDown untouched, one stamp request for the whole run and still one after the
   network came back, and the server's own answer `stamped:[] stampsEver:0 points:15` while the card read "In your passport".
   The passport it named is `state._passport`, written by showArrival before this call and session-only; this POST is the only
   thing that persists the stamp, and it pays 120 points, the biggest single reward of a first session.

   So a failed stamp is queued, said once, and retried on the same two release points the collect pause already uses - any
   request that came back (api()) and the online event - never on a clock. The retry cannot double-pay: the server's insert
   into `stamps` is the test, so a second POST pays 0. Three attempts is the bound - the first failure tells the player, the
   entry survives one more, the third drops it (#1463c) - because a fourth would be a loop on every poll. */
async function claimStamp(city) {
  const el = $('la-award'); if (el) { el.hidden = true; el.textContent = ''; }
  if (!state.account || !state.account.playerId) return;
  const pend = () => (state._stampPending && state._stampPending.city === city) ? state._stampPending : null;
  try {
    const r = await api('/players/' + state.account.playerId + '/stamp', { method: 'POST', body: JSON.stringify({ city }) });
    const wasPending = !!pend(); /* #1463e the last thing this player was told was "did not reach the server"; a retry that lands owes them the correction, and a re-stamp pays 0 so the award line cannot carry it */
    if (pend()) state._stampPending = null; /* this call is the retry that landed, or the first one: either way nothing is owed */
    if (!r || !r.ok) return; /* the server answered and declined: nothing to retry, and nothing was paid */
    if (typeof r.points === 'number') setPoints(r.points);
    /* #303 incident 2: the line is for a genuinely first-ever stamp, and only the server knows that: goalState().n.stamp
       counts today's goals, so a returning player stamping on a new day used to get the line. */
    if (r.stampsEver === 1 && Number(r.awarded) > 0 && !state._remember) { state._remember = { at: Date.now(), city };  /* #322 the stamped city, not state.city: the response can land after a travel, and the line describes a spire in the old city */ try { syncDailyLine(); } catch (e) {} } /* awarded > 0: this stamp was new, so a repeat visit to the same spire cannot arm it again */
    if (wasPending && !(Number(r.awarded) > 0)) pushToast('Your stamp saved.', 'stamp', true); /* the response that was lost had already written it */
    if (Number(r.awarded) > 0) { const aw = $('la-award'), card = $('landmark-arrival');
      /* the card is the carrier while it is up; the retry can land after it closed, and the points are the same fact either way,
         so the toast is the carrier that still exists then (#1463) */
      if (aw && card && !card.hidden) { aw.textContent = '+' + r.awarded + ' points \u00b7 first stamp here'; aw.hidden = false; }
      else pushToast('+' + r.awarded + ' points \u00b7 first stamp here', 'stamp', true); }
    try { localMap.clearStampedLandmark(); } catch { /* a nav marker must never fail a stamp */ } /* #551 the bar stops naming a landmark that is already in the passport */
  } catch (e) {
    /* a refusal with a status is the server's answer: it decided, so asking again would be asking it to change its mind */
    if (e && e.status) { if (pend()) state._stampPending = null; return; }
    /* #1463c THREE attempts, not two: the first failure tells the player, the entry survives one more, the third drops it. The
       rule lives in public/stamp-retry.js so a test drives it rather than reading this expression - the expression was right and
       the sentence beside it was wrong, and a test that reads the expression cannot tell. */
    const other = state._stampPending && state._stampPending.city !== city ? state._stampPending.city : null;
    const tries = (pend() ? pend().tries : 0) + 1;
    state._stampPending = nextPending(pend() ? pend().tries : 0, city);
    /* #1463d one slot, and the overwrite is announced: the earlier stamp was already told "trying again", so replacing it
       silently would leave the player waiting for a retry that no longer exists. */
    if (other) { const onm = (LANDMARK_NAMES[other] || other); refuse('Your stamp at ' + onm + ' did not save. Walk back and stamp it again.', 'stamp'); }
    if (shouldTell(tries)) refuse('Not saved - your stamp did not reach the server. Trying again when you are back.', 'stamp');
  }
}
/* the retry, released by a request that came back (api()) or the online event. `stampRetry` is what stops the retry's own
   successful request from releasing it again: the flag is set before claimStamp's fetch can resolve, and the pending entry is
   cleared by the call that lands. */
let stampRetry = null;
function retryPendingStamp() {
  const p = state._stampPending;
  if (!p || stampRetry || !state.account || !state.account.playerId) return;
  stampRetry = claimStamp(p.city).finally(() => { stampRetry = null; });
}
/* ---------- #372 postcards: one screened line left at a landmark, read by whoever lands there next ---------- */
async function postcardsShow(city, opts) {
  const wrap = $('la-cards'), leave = $('la-leave'), compose = $('la-compose');
  if (!wrap) return 0;
  wrap.replaceChildren(); wrap.hidden = true; if (compose) compose.hidden = true;
  const stamped = !!(state._passport && state._passport[city]);
  if (leave) leave.hidden = !stamped || !state.account;
  if (!state.account) return 0;
  let cards = [], total = 0;
  try {
    const r = await api('/players/' + state.account.playerId + '/postcards?city=' + encodeURIComponent(city));
    cards = (r && r.cards) || [];
    total = Number(r && r.total) || 0;
  } catch { return 0; }
  /* #387 the passport line belongs on the stamp card even when nobody has left a line here yet */
  if (!cards.length && !(state._passport && state._passport[city])) return 0;
  const setSub = (shown, total) => { const sub = $('la-sub'); if (!sub) return; const base = (sub.dataset.base || (sub.dataset.base = sub.textContent)); if (shown === total) sub.textContent = base; else sub.textContent = shown + ' of ' + total + ' shown'; }; /* #373e the header number must agree with the list under it */
  const add = (c) => {
    const d = document.createElement('div'); d.className = 'lk-pc'; d.dataset.id = c.id;
    const t = document.createElement('p'); t.textContent = c.text;
    /* #390 who wrote it and where they are from, never the city the card is sitting in */
    const w = document.createElement('b'); w.textContent = (c.mine ? 'You' : (c.author || 'An explorer')) + (c.mine ? ' \u00b7 your line' : (c.country ? ' \u00b7 ' + c.country : ''));
    const rb = document.createElement('button'); rb.type = 'button'; rb.className = 'lk-pc-report'; rb.textContent = 'Report'; rb.setAttribute('aria-label', 'Report this postcard');
    rb.addEventListener('click', async () => { /* #373 one tap: the line goes for this player, and two reports hide it for everyone */
      try { const r = await api('/players/' + state.account.playerId + '/postcards-report', { method: 'POST', body: JSON.stringify({ id: c.id }) }); if (r && r.ok) { d.remove(); pushToast('Reported'); setSub(wrap.querySelectorAll('.lk-pc').length, total || cards.length); } } catch (e) { refuse(refusalText(e, 'Could not report that'), 'report'); }
    });
    const foot = document.createElement('div'); foot.className = 'lk-pc-foot'; foot.append(w, rb);
    d.append(t, foot); wrap.append(d);
  };
  cards.slice(0, 3).forEach(add);
  wrap.hidden = false;
  try { takeReadReceipts(); } catch { /* a receipt never breaks a card */ }
  if ((total || cards.length) > wrap.querySelectorAll('.lk-pc').length) setSub(wrap.querySelectorAll('.lk-pc').length, total || cards.length); /* #388 every number on this card is the same number */
  /* #387 the stamp's meaning, in the same slot as the reward and only when this city is in their passport */
  { const pl = $('la-passport'); if (pl) {
      if (state._passport && state._passport[city]) {
        /* #428 the total now includes the reader's own line, so it cannot call every one of them another traveller's */
        const mineN = cards.filter(c2 => c2.mine).length;
        const others = Math.max(0, total - mineN);
        pl.textContent = mineN && !others ? 'In your passport \u00b7 your line is here'
          : others > 0 ? ('In your passport \u00b7 ' + others + (others === 1 ? ' line' : ' lines') + ' here from other travellers')
          : 'In your passport \u00b7 the first line here will be yours';
        pl.hidden = false;
      } else { pl.hidden = true; pl.textContent = ''; }
    } }
  { const host0 = $('landmark-arrival'); if (host0) host0.classList.add('is-cards'); } /* #373c a card with lines lifts clear of the thumb pad and paints over the walk hint instead of being crossed by it */
  /* #373 the card must not swallow the screen: over 40% of the viewport, show two and count the rest */
  const host = $('landmark-arrival');
  if (host && (total || cards.length) > 2) {
    const h = host.getBoundingClientRect().height;
    if (h > innerHeight * 0.4) {
      const extra = wrap.querySelectorAll('.lk-pc'); if (extra.length > 2) extra[extra.length - 1].remove();
      const more = document.createElement('div'); more.className = 'lk-pc-more'; more.textContent = 'and ' + Math.max(0, (total || cards.length) - 2) + ' more here'; wrap.append(more);
      setSub(2, total || cards.length); /* #388 one number on the card: the count that exists, not the count that fit */
    }
  }
  return total || cards.length; /* #388 the card reports the count that exists */
}
/* #426 the author hears it: someone read the line they left, and where. One line, no counts, no likes. The server hands
   each receipt over once, so it is news the first time and never a number to farm. */
function takeReadReceipts() {
  const acc = state.account;
  if (!acc || !acc.playerId || state._rcBusy) return;
  if (state._rcAt && Date.now() - state._rcAt < 60000) return;
  state._rcAt = Date.now(); state._rcBusy = true;
  boundedRead('/players/' + encodeURIComponent(acc.playerId) + '/postcard-reads').then(r => {
    state._rcBusy = false;
    const cities = (r && r.cities) || [];
    if (!cities.length) return;
    state._readCities = state._readCities || {};
    for (const c of cities) state._readCities[c] = (state._readCities[c] || 0) + 1;
    const here = cities.find(c => c === state.city);
    if (here) { const nm = (CITY_DEFS[here] || {}).name || here; pushToast('Someone read the line you left in ' + nm); }
    if (state.panel === 'passport') { try { renderPassport(); } catch { /* the panel repaints next open */ } }
  }).catch(() => { state._rcBusy = false; });
}
/* #373 landing in a city that has postcards shows them, stamp or no stamp: the whole point is seeing that someone was here */
let _pcCity = null;
async function postcardsArrive(city) {
  if (!state.account || state.stage !== 'play' || state.transit) return;
  if (state._pcShownAt && Date.now() - state._pcShownAt < 20000) return;
  const el = $('landmark-arrival'); if (!el || !el.hidden) return;
  const n = await postcardsShow(city); if (!n) return;
  const nm = (CITY_DEFS[city] && CITY_DEFS[city].name) || 'This place';
  const nmEl = $('la-name'), sub = $('la-sub'), goal = $('la-goal');
  if (nmEl) nmEl.textContent = ''; /* #389 the card header no longer repeats the city: the brand bar says VAGRO · Amsterdam and the count line carries the news */
  if (sub) { const shown = document.querySelectorAll('#la-cards .lk-pc').length; sub.textContent = shown < n ? (shown + ' of ' + n + ' shown') : (n === 1 ? 'Someone left a postcard here' : n + ' postcards left here'); } /* #388 the header never claims more than the list shows */
  if (goal) { goal.textContent = ''; goal.hidden = true; }
  state._lmCity = city; /* #373 the landmark HUD hides the arrival card on a city change; claim the change first so the card we just showed survives the next frame */
  el.hidden = false; state._pcShownAt = Date.now();
  clearTimeout(arrivalTimer); arrivalTimer = setTimeout(hideArrival, 9000);
}
setInterval(() => { try { if (_pcCity === state.city) return; _pcCity = state.city; if (state.city) postcardsArrive(state.city); } catch { /* never let a postcard break a frame */ } }, 2500);
/* #373d one rule, not a patch: while the bottom card is up, the walk hint and the thumb cue are hidden. The card is what
   the player is reading; a hint drawn across it is unreadable text on both. */
setInterval(() => { try { const el = $('landmark-arrival'); document.body.classList.toggle('lk-card-up', !!(el && !el.hidden)); } catch { /* cosmetic */ } }, 400);
{ const cb = $('la-close'); if (cb && !cb.dataset.on) { cb.dataset.on = '1'; cb.addEventListener('click', () => { hideArrival(); }); } } /* #550 the card's own way out */
{ const sb = $('la-share-btn'); if (sb && !sb.dataset.on) { sb.dataset.on = '1'; sb.addEventListener('click', () => { shareCard(); }); } }
{ const lh = $('landmark-hint'); if (lh && !lh.dataset.shareon) { lh.dataset.shareon = '1'; lh.addEventListener('click', () => { if (lh.classList.contains('is-share')) reopenStampCard(); }); } }
{ const lb = $('la-leave-btn'); if (lb && !lb.dataset.on) { lb.dataset.on = '1';
  lb.addEventListener('click', () => { clearTimeout(arrivalTimer); const c = $('la-compose'); if (c) { c.hidden = false; lb.hidden = true; const i = $('la-text'); if (i) { i.focus(); if (!i.dataset.keep) { i.dataset.keep = '1'; i.addEventListener('input', () => { clearTimeout(arrivalTimer); arrivalTimer = setTimeout(hideArrival, 20000); }); } } } arrivalTimer = setTimeout(hideArrival, 20000); }); /* #372 one instruction at a time: the button that opened the box stands down while the box is open. #379 and the card still leaves: opening the composer used to cancel the only timer and nothing restarted it, so a player who opened the box and walked away kept a full-screen card over the world for good. */
} }
{ const sb = $('la-send'); if (sb && !sb.dataset.on) { sb.dataset.on = '1';
  sb.addEventListener('click', async () => {
    const i = $('la-text'), text = String((i && i.value) || '').replace(/\s+/g, ' ').trim().slice(0, 90);
    if (!text || !state.account) return;
    sb.disabled = true;
    try {
      const r = await api('/players/' + state.account.playerId + '/postcards', { method: 'POST', body: JSON.stringify({ city: state.city, text }) });
      if (r && r.ok) { sfxSend(); /* #198 batch 6 */ if (i) i.value = ''; const c = $('la-compose'); if (c) c.hidden = true; pushToast('Postcard left here');
        /* #427 the card said "the first line here will be yours" to the person who has just written one. Once the line is
           in, the passport line says what is true. */
        { const sub = $('la-sub'); if (sub) { sub.dataset.base = 'In your passport \u00b7 your line is here'; sub.textContent = sub.dataset.base; } }
        postcardsShow(state.city); clearTimeout(arrivalTimer); arrivalTimer = setTimeout(hideArrival, 8000);
        /* #1424i the chip's fact is cached once per city, so the player who has just left a line is the one case it cannot wait
           to learn from a later read: they are standing on the landmark and the card they wrote in is the thing the chip should
           open. Set here, where the write is known to have succeeded. */
        state._lineHere = true; state._lineCity = state.city; }

    } catch (e) {
      /* #1383 api() throws on any non-2xx, so the branch above never sees a refusal: the 429 ("a few postcards an hour is
         plenty") and the 422 ("keep it friendly: no links, handles or contact details") both arrived as "Could not post
         that". The server's own sentence is the useful one, so a 4xx says it and only a failure keeps the generic line -
         the same rule the chat box uses. */
      refuse(refusalText(e, 'Could not post that'), 'postcard');
    }
    finally { sb.disabled = false; }
  });
} }
/* ---------- little traveler hide-and-seek (client-side, session-only; no points, no persistence, no sharing) ---------- */
function spawnTraveler(id) {
  let a = 0; for (const ch of id) a = (a * 31 + ch.charCodeAt(0)) % 628; a /= 100; // deterministic per-city angle
  let dr = (worldData && worldData.landmarkArrivalR) || 8; dr += 5.5; /* #451 the traveller hides outside the landmark's ring, read from the ring's own number rather than from a collider that is now a box */
  let x = 0, z = 0, ok = false;
  for (let i = 0; i < 12 && !ok; i++) { x = Math.sin(a) * dr; z = -26 + Math.cos(a) * dr; ok = true;
    /* #458 the traveller avoids a box collider as a box, the way the player's own collision does. Before this it skipped
       anything without a numeric r, so a landmark that is now a box was invisible to its avoidance and the traveller could be
       put inside the cathedral. */
    for (const c of (worldData.colliders || [])) { if (c.off || typeof c.x !== 'number') continue;
      const hit = c.hw !== undefined ? Math.abs(x - c.x) < c.hw + .8 && Math.abs(z - c.z) < c.hd + .8 : (typeof c.r === 'number' && Math.hypot(x - c.x, z - c.z) < c.r + .8);
      if (hit) { ok = false; break; } }
    if (!ok) a += .55; }
  const g = new Group(), travMats = [], mm = c => { const m = new MeshStandardMaterial({ color: c, roughness: .8 }); m.emissive.set('#ff8a2b'); m.emissiveIntensity = 0; travMats.push(m); return m; }; // #310 the traveler carries its own cue material
  g.userData.dynamic = 1; /* marked so the geometry signature can tell the server's traveller apart from the city */
  const add = (m, px, py, pz) => { m.position.set(px, py, pz); m.castShadow = true; g.add(m); };
  add(new Mesh(new CylinderGeometry(.28, .34, .7, 8), mm('#7a4ae8')), 0, .55, 0); // body
  add(new Mesh(new SphereGeometry(.26, 10, 8), mm('#f2c98a')), 0, 1.1, 0); // head
  add(new Mesh(new ConeGeometry(.3, .42, 8), mm('#e83a6a')), 0, 1.42, 0); // hat
  add(new Mesh(new BoxGeometry(.3, .34, .16), mm('#3a6ae8')), 0, .62, -.3); // little backpack
  const gy = worldData.groundY ? worldData.groundY(x, z) : 0;
  g.position.set(x, gy, z); worldData.group.add(g);
  state._trav = { x, z, y: gy, group: g, mats: travMats };
}
let sparks = null;
function fireSparkles(x, y, z) {
  if (!sparks) {
    const n = 70, pos = new Float32Array(n * 3);
    const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(pos, 3));
    sparks = { pts: new Points(geo, new PointsMaterial({ color: '#ffd873', size: .2, transparent: true, opacity: .95 })), vel: new Float32Array(n * 3), t: 0 };
    sparks.pts.visible = false; scene.add(sparks.pts);
  }
  const a = sparks.pts.geometry.attributes.position.array, v = sparks.vel;
  for (let i = 0; i < a.length; i += 3) {
    a[i] = x; a[i + 1] = y; a[i + 2] = z;
    const an = Math.random() * 6.283, sp = 1.5 + Math.random() * 3;
    v[i] = Math.cos(an) * sp; v[i + 1] = 2.5 + Math.random() * 3.5; v[i + 2] = Math.sin(an) * sp;
  }
  sparks.t = 1.4; sparks.pts.material.opacity = .95; sparks.pts.visible = true;
  sparks.pts.geometry.attributes.position.needsUpdate = true;
  sparks.pts.geometry.computeBoundingSphere();
}
function sparksTick(dt) {
  if (!sparks || !sparks.pts.visible) return;
  sparks.t -= dt;
  const a = sparks.pts.geometry.attributes.position.array, v = sparks.vel;
  for (let i = 0; i < a.length; i += 3) { v[i + 1] -= dt * 6; a[i] += v[i] * dt; a[i + 1] += v[i + 1] * dt; a[i + 2] += v[i + 2] * dt; if (a[i + 1] < .1) a[i + 1] = .1; }
  sparks.pts.material.opacity = Math.max(0, sparks.t / 1.4) * .95;
  sparks.pts.geometry.attributes.position.needsUpdate = true;
  sparks.pts.geometry.computeBoundingSphere();
  if (sparks.t <= 0) sparks.pts.visible = false;
}

/* ---------- monsoon ---------- */
function setMonsoon(on) {
  state.monsoon = on;
  rainPts.visible = on;
  const atmosphere=worldData.group&&worldData.group.getObjectByName('prague-atmosphere');if(atmosphere)atmosphere.visible=!on;
  scene.background.set(on ? '#5e7d8c' : (worldData.sky || DUSK_SKY));
  scene.fog.color.set(on ? '#6e8b99' : (worldData.fog || '#a8dcee'));
  scene.fog.near = on ? 40 : 70; scene.fog.far = on ? 200 : 320;
  sun.intensity = on ? .8 : (worldData.sun ? worldData.sun[1] : 1.72); hemi.intensity = on ? .55 : .95;
  $('btn-monsoon').classList.toggle('is-on', on);
  rainSound(on);
  if (on) sfxThunder(); /* #198 batch 6 */
  if (on) pushToast('Monsoon rain!', null, true);
}

/* ---------- leaderboard ---------- */
let boardTab = 'players', boardSeq=0;
const boardClock = seasonClock($('board-clock'), renderBoard);
/* list item 43: a tiny haptic tick on HUD and ride buttons (Android; iPhone Safari has no vibrate and ignores it). Skipped for reduced-motion users and when sound-off is not relevant: it is only 8ms. */
addEventListener('pointerdown', e => { try { if (!navigator.vibrate || !e.isTrusted || reducedMotion()) return; const t = e.target && e.target.closest && e.target.closest('button.lk-icon, button.lk-ridebtn, #btn-enter, #btn-shutter'); if (t && !t.disabled) navigator.vibrate(8); } catch { /* haptics are optional */ } }, { passive: true });
/* list item 54: keep the screen awake while playing. Needs a user gesture; re-requested after the tab returns (the browser drops the lock when hidden). Silent no-op where unsupported or refused. */
let wakeLock = null;
async function keepAwake() { try { if (!navigator.wakeLock || document.hidden || wakeLock) return; wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } catch { wakeLock = null; } }
addEventListener('pointerdown', () => { if (state.stage === 'play') keepAwake(); }, { passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.stage === 'play') keepAwake(); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state.panel === 'board' && boardTab === 'players') renderBoard();
});
async function renderBoard() {
  const seq=++boardSeq,tab=boardTab;
  resyncPoints(); // #134: the header shares the pill's value — refresh it when the board opens so it can never sit at the boot default while the tabs show the true total
  document.querySelectorAll('[data-board]').forEach(b=>{b.classList.toggle('is-on',b.dataset.board===tab);b.setAttribute('aria-selected',String(b.dataset.board===tab));}); /* Jason A-4: the active leaderboard tab is exposed, not just a CSS class */
  $('board-list').innerHTML='<li class="lk-sub">Loading scores...</li>';
  boardClock.stop();
  $('board-season').hidden = true;
  if (state.account) $('board-you-note').textContent = state.account.name + (tab === 'weekly' ? ' · lifetime points (not this week)' : ' · lifetime points');
  const account = state.account;
  let data, personal;
  try {
    if (tab === 'players') {
      [data, personal] = await Promise.all([
        boundedRead('/season'),
        account?.token ? boundedRead('/season/me?id=' + encodeURIComponent(account.playerId)).catch(() => null) : null
      ]);
    } else if (tab === 'weekly') data = await boundedRead('/cities/weekly?city=' + encodeURIComponent(state.city));
    else data = await boundedRead('/leaderboards');
  } catch { data = null; }
  if(seq!==boardSeq||tab!==boardTab||state.panel!=='board'||account!==state.account)return;
  if(!data){$('board-list').innerHTML='<li class="lk-sub">Scores are unavailable right now. This does not reset your points.</li>';const retry=document.createElement('button');retry.id='board-retry';retry.type='button';retry.className='lk-btn';retry.textContent='Retry scores';retry.onclick=renderBoard;const li=document.createElement('li');li.append(retry);$('board-list').append(li);return;}
  let rows = [];
  if (boardTab === 'players') {
    $('board-season').hidden = false;
    boardClock.sync(data);
    const standing = personal?.standing;
    const label = data.status === 'ended' ? 'Your final rank' : 'Your rank';
    $('board-rank').textContent = standing ? label + ': #' + standing.rank + ' · ' + standing.points + ' points'
      : personal?.joinedAfterSeason ? 'You joined after Season 1.' : account?.token ? 'Your rank is unavailable.' : '';
    rows = data.top.map(p => ({ name: p.name, sub: p.founder ? 'Founder #' + p.founder : 'Explorer',
      points: p.points, you: p.rank === standing?.rank }));
  } else if (boardTab === 'weekly') { /* #3 weekly city board */
    $('board-season').hidden = false;
    { const wr = data.rows || [], mi = wr.findIndex(r => r.id === state.city), rank = mi >= 0 ? mi + 1 : (data.you ? data.you.rank : 0); $('board-rank').textContent = 'Cities ranked by points earned this week' + (rank ? ' · ' + ((CITY_DEFS[state.city] && CITY_DEFS[state.city].name) || state.city) + ' is #' + rank : ''); }
    $('board-clock').textContent = data.resetsAt ? 'Resets ' + new Date(data.resetsAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : '';
    rows = (data.rows || []).map(r => ({ name: (CITY_DEFS[r.id] && CITY_DEFS[r.id].name) || r.id, sub: (CITY_DEFS[r.id] && CITY_DEFS[r.id].country) || '', points: r.points, you: r.id === state.city }));
    if (data.you) rows.push({ name: (CITY_DEFS[state.city] && CITY_DEFS[state.city].name) || state.city, sub: (CITY_DEFS[state.city] && CITY_DEFS[state.city].country) || '', points: data.you.points, you: true, rank: data.you.rank });
  } else if (boardTab === 'districts') {
    const ds = data.districts;
    const myId = state.account ? state.account.district : null; // Dec 1: country id directly
    rows = ds.map(d => ({ name: d.name, sub: (d.playing || 0) + ' picked', points: d.points, you: d.id === myId && d.points > 0 }));
  } else if (boardTab === 'countries') {
    const by = {};
    for (const c of (data ? data.cities : [])) { by[c.country] = by[c.country] || { name: c.country, sub: '', points: 0, online: 0 }; by[c.country].points += c.points; by[c.country].online += c.online; }
    rows = Object.values(by).sort((a, b) => b.points - a.points || String(a.name).localeCompare(String(b.name))).map(c => ({ name: c.name, sub: c.online + ' online', points: c.points }));
  } else {
    rows = (data ? data.cities : []).map(c => ({ name: c.name, sub: c.country + ' · ' + c.online + ' online', points: c.points, you: c.id === state.city }));
  }
  $('board-list').innerHTML = rows.length ? rows.map((d, i) =>
    '<li class="lk-board-row' + (d.you ? ' is-you' : '') + '"><span class="lk-rank">' + (d.rank || (i + 1)) + '</span>' +
    '<span class="lk-board-name"><strong>' + esc(d.name) + '</strong><span class="lk-ml">' + esc(d.sub || '') + '</span></span>' +
    '<span class="lk-score">' + d.points + '</span></li>').join('') : '<li class="lk-sub">No scores yet.</li>';
}

/* ---------- look panel ---------- */
let lookDraft = null,lookSaving=false,lookPlaceOnly=false,lookMotion='idle';
function chipRow(el, items, selected, onPick, render) {
  el.innerHTML = '';
  items.forEach((it, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'lk-chip' + (i === selected ? ' is-on' : '');
    if (render) render(b, it, i); else b.textContent = typeof it === 'string' ? it : it.name;
    b.onclick = () => { onPick(i); renderLook(); applyLookDraft(); };
    el.appendChild(b);
  });
}
function renderLook() {
  if (!lookDraft) lookDraft = Object.assign({ preset: 0, skin: 3, hair: 0, hairColor: 0 }, state.account ? state.account.look : null);
  renderWardrobe();
  chipRow($('look-outfits'), OUTFITS, lookDraft.outfit | 0, i => { lookDraft.outfit = i; lookDraft.outfitVar = 0; });
  chipRow($('look-outfitvars'), (OUTFITS[lookDraft.outfit | 0].pal || []).length > 1 ? ['Style A', 'Style B', 'Style C'] : [], lookDraft.outfitVar | 0, i => lookDraft.outfitVar = i);
  chipRow($('look-presets'), PRESETS, lookDraft.preset, i => lookDraft.preset = i);
  chipRow($('look-skins'), SKIN_TONES, lookDraft.skin, i => lookDraft.skin = i, (b, c, i) => { b.style.background = c; b.classList.add('lk-chip-swatch'); b.setAttribute('aria-label', 'Skin tone ' + (i + 1)); });
  chipRow($('look-hairs'), HAIR_STYLES, lookDraft.hair, i => lookDraft.hair = i);
  chipRow($('look-haircolors'), HAIR_COLORS, lookDraft.hairColor, i => lookDraft.hairColor = i, (b, c, i) => { b.style.background = c; b.classList.add('lk-chip-swatch'); b.setAttribute('aria-label', 'Hair colour ' + (i + 1)); });
  $('look-colorway-label').hidden = (OUTFITS[lookDraft.outfit | 0].pal || []).length < 2;
  lookPreviewStart();
}
function renderWardrobe(){
 const host=$('look-wardrobe');if(!host)return;host.replaceChildren();
 const city=state.city||'kerala',selected=OUTFITS[lookDraft.outfit|0]||OUTFITS[0];
 $('look-selection').textContent=selected.name+' · '+(selected.desc||'Your base outfit')+' · Free';
 const local=OUTFITS.some(o=>o.city===city);const filter=$('look-filter');filter.disabled=!local;filter.textContent=local?(lookPlaceOnly?'Show all styles':'Styles for this place'):'All world styles';filter.setAttribute('aria-pressed',String(lookPlaceOnly&&local));
 const styles=OUTFITS.map((o,i)=>({o,i})).filter(({o,i})=>!lookPlaceOnly||!local||o.city===city||i===0).sort((a,b)=>Number(b.o.city===city)-Number(a.o.city===city));
 for(const{o,i}of styles){const b=document.createElement('button');b.type='button';b.className='lk-style-card'+(i===(lookDraft.outfit|0)?' is-on':'');b.setAttribute('aria-pressed',String(i===(lookDraft.outfit|0)));
 const title=document.createElement('strong');title.textContent=o.name;const desc=document.createElement('span');desc.textContent=o.desc||'Your base outfit';const palette=document.createElement('span');palette.className='lk-style-palette';for(const c of o.pal[0]){const sw=document.createElement('i');sw.style.background=c;palette.append(sw);}const status=document.createElement('small');status.textContent=i===(lookDraft.outfit|0)?'Trying on · Free':o.city===city?'Featured here · Free':'Try on · Free';b.append(title,desc,palette,status);
 b.onclick=()=>{lookDraft.outfit=i;lookDraft.outfitVar=0;renderLook();applyLookDraft();};host.append(b);}
}
/* turntable preview inside the Look panel: the panel covers the whole screen on phones, so the player could not see the outfit before saving */
let lookPrev = null;
function lookPreviewStart() {
  const host = $('look-preview'); if (!host) return;host.style.position='relative';
  if (!lookPrev) {
    const r = new WebGLRenderer({ antialias: true, alpha: true }); r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); r.setSize(240, 240);
    const sc = new Scene(); sc.add(new HemisphereLight('#ffffff', '#6a7a88', 1.15)); const dl = new DirectionalLight('#ffffff', 1.5); dl.position.set(3, 6, 5); sc.add(dl);
    const cm = new PerspectiveCamera(30, 1, .1, 50); cm.position.set(0, 1.25, 6.2); cm.lookAt(0, 1.05, 0);
    const notice=document.createElement('p');notice.id='look-preview-status';notice.className='lk-sub';notice.style.cssText='position:absolute;inset:32px 16px;margin:0;text-align:center';notice.setAttribute('role','status');notice.hidden=true;notice.textContent='Preview paused. Waiting for graphics to return. Your selection is kept here.';
    lookPrev = { r, sc, cm, g: null, key: '', down:false, yaw:0, spin:false, pointer:null };host.append(r.domElement,notice);
    const canvas=r.domElement;canvas.tabIndex=0;canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Outfit preview. Use left and right arrow keys to turn. Home returns to front.');canvas.setAttribute('aria-describedby','look-turn-hint');
    const sync=()=>{for(const[id,on]of[['look-front',!lookPrev.spin&&Math.abs(Math.sin(lookPrev.yaw/2))<.001],['look-back',!lookPrev.spin&&Math.abs(Math.cos(lookPrev.yaw/2))<.001],['look-spin',lookPrev.spin]]){const b=$(id);b.classList.toggle('is-on',on);b.setAttribute('aria-pressed',String(on));}};
    const turn=yaw=>{lookPrev.spin=false;lookPrev.yaw=yaw;sync();};
    $('look-front').onclick=()=>turn(0);$('look-back').onclick=()=>turn(Math.PI);$('look-spin').onclick=()=>{lookPrev.spin=!lookPrev.spin;sync();};
    canvas.addEventListener('pointerdown',e=>{if(lookPrev.down||lookPrev.pointer!==null||e.button!==0)return;lookPrev.pointer=e.pointerId;lookPrev.pointerX=e.clientX;lookPrev.spin=false;sync();try{canvas.setPointerCapture(e.pointerId);}catch{}canvas.focus({preventScroll:true});});
    canvas.addEventListener('pointermove',e=>{if(lookPrev.pointer!==e.pointerId)return;lookPrev.yaw+=(e.clientX-lookPrev.pointerX)*.018;lookPrev.pointerX=e.clientX;sync();});
    const release=e=>{if(lookPrev.pointer===e.pointerId){lookPrev.pointer=null;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);}};canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',release);canvas.addEventListener('lostpointercapture',()=>{lookPrev.pointer=null;});
    canvas.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'||e.key==='Home'){e.preventDefault();turn(e.key==='Home'?0:lookPrev.yaw+(e.key==='ArrowRight'?1:-1)*Math.PI/8);}});
    /* #253b turning was only wired to the canvas, so a keyboard player who never clicked the world could not turn at all. Same keys on window, skipped when the canvas already handled them or a text field has focus. */
    addEventListener('keydown',e=>{
      if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight'&&e.key!=='Home')return;
      if(document.activeElement===canvas)return;
      const t=e.target; if(t&&t.closest&&t.closest('input,select,textarea,[contenteditable]:not([contenteditable="false"])'))return;
      if(state.stage!=='play')return;
      e.preventDefault(); turn(e.key==='Home'?0:lookPrev.yaw+(e.key==='ArrowRight'?1:-1)*Math.PI/8);
    });

    r.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();if(lookPrev?.r!==r)return;lookPrev.down=true;r.domElement.style.visibility='hidden';notice.hidden=false;});
    r.domElement.addEventListener('webglcontextrestored',()=>{if(lookPrev?.r!==r)return;lookPrev.down=false;r.domElement.style.visibility='';notice.hidden=true;});
  }
  const tick = now => {
    const dt=lookPrev?.lastTime?Math.min(.05,Math.max(0,(now-lookPrev.lastTime)/1000)):1/60;if(lookPrev)lookPrev.lastTime=now;
    if ($('panel-look').hidden || !lookPrev) { if(lookPrev){lookPrev.running=false;lookPrev.pointer=null;lookPrev.lastTime=0;}return; }
    if(lookPrev.down||lookPrev.r.getContext().isContextLost()){requestAnimationFrame(tick);return;}
    const key = JSON.stringify(lookDraft);
    if (key !== lookPrev.key) { if (lookPrev.g) { lookPrev.sc.remove(lookPrev.g); disposeModel(lookPrev.g); } lookPrev.g = buildAvatar(lookDraft); lookPrev.sc.add(lookPrev.g); lookPrev.key = key; }
    if(lookPrev.spin)lookPrev.yaw=(lookPrev.yaw+dt*.45)%(Math.PI*2);lookPrev.g.rotation.y=lookPrev.yaw;animateAvatar(lookPrev.g,dt,lookMotion!=='idle',lookMotion==='run'?1.4:1,false,null);lookPrev.r.render(lookPrev.sc, lookPrev.cm); requestAnimationFrame(tick);
  };
  if (!lookPrev.running) { lookPrev.running = true; requestAnimationFrame(tick); }
}
function applyLookDraft() {
  if (!player) return;
  const pos = { x: player.x, z: player.z, dir: player.dir };
  occRestore(); // Restore/dispose temporary rider x-ray clones before replacing their owner.
  scene.remove(player.group); disposeModel(player.group);
  player.group = buildAvatar(lookDraft); setRidePose(player.group, !!(player.vkind && VEH[player.vkind] && !VEH[player.vkind].hide));
  player.group.visible = !(player.vkind && VEH[player.vkind]?.hide);
  player.group.position.set(pos.x, worldData.groundY(pos.x, pos.z), pos.z);
  player.group.rotation.y = pos.dir;
  scene.add(player.group);
}
function lookSaveStatus(text){let el=$('look-save-status');if(!el){el=document.createElement('p');el.id='look-save-status';el.className='lk-sub';el.setAttribute('role','status');$('look-save').parentElement.after(el);}el.textContent=text;}
async function saveLook() {
  if (!lookDraft || lookSaving) return;
  const submitted={...lookDraft},account=state.account,button=$('look-save');
  lookSaving=true;button.disabled=true;button.textContent='Saving...';lookSaveStatus('Saving this look...');
  try {
    if(account?.token){await api('/players/'+account.playerId+'/look',{method:'PATCH',body:JSON.stringify(submitted)});}
    if(account!==state.account)return;
    if(account){account.look={...submitted};saveAccount();}
    const unchanged=JSON.stringify(lookDraft)===JSON.stringify(submitted);
    document.querySelectorAll('#toasts [data-key="look-save"]').forEach(el=>el.remove());
    lookSaveStatus(account?.token?'Look saved.':'Look applied here. Online sharing is unavailable.');
    try { sfxSaved(); } catch (e) {} /* #1342 a save confirms: the same note the calendar file gets, because it is the same event - something the player changed was written down. It sits on the save, not on the toast, so a player whose look is saved without the panel closing still hears it. */
    if(unchanged&&state.panel==='look'){setPanel('none');pushToast(account?.token?'Look saved':'Look applied here. Online sharing is unavailable.','look-save');}
    else if(!unchanged)lookSaveStatus('Previous look saved. Your newer changes still need Save.');
  } catch {
    if(account===state.account){lookSaveStatus('Could not save. Your preview is kept here. Try Save again.');if(state.panel!=='look')refuse('Could not save your look. Reopen Look to retry.','look-save');}
  } finally {lookSaving=false;button.disabled=false;button.textContent='Save';}
}

/* ---------- join ---------- */
/* ---------- Wallet: X Layer connect + verified sign-in (Dec 1). X Layer = Kinetiq's Hyperliquid L2, chain id 99901, OKB gas. Verified sign-in = EIP-191 personal_sign, no gas, no on-chain write. ---------- */
const ELY_CHAIN = { chainId: '0x' + CHAIN.chainId.toString(16), chainName: CHAIN.chainName, nativeCurrency: CHAIN.currency, rpcUrls: [CHAIN.rpc], blockExplorerUrls: [CHAIN.explorer] };
async function walletEnsureChain() {
  const current = await window.ethereum.request({ method: 'eth_chainId' });
  if (String(current).toLowerCase() === ELY_CHAIN.chainId) return;
  try { await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: ELY_CHAIN.chainId }] }); }
  catch (e) {
    if (e && (e.code === 4902 || /unrecognized|unknown chain|not added/i.test(String((e && e.message) || '')))) {
      await window.ethereum.request({ method: 'wallet_addEthereumChain', params: [ELY_CHAIN] });
    } else throw e;
  }
}

async function walletConnect() {
  if (!window.ethereum) { pushToast('No EVM wallet found in this browser. Install MetaMask or another EVM wallet, or just play as a guest.'); return null; }
  try {
    const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
    const address = String((accounts && accounts[0]) || '').toLowerCase();
    if (!address) return null;
    await walletEnsureChain();
    state.wallet = address; state.walletVerified = false;
    try { localStorage.setItem('lk.wallet', address); } catch {}
    walletBadgeRender();
    if (state.account && state.account.playerId) { await walletLink().catch(() => {}); walletSignIn().catch(() => {}); }
    return address;
  } catch (e) { refuse(e && e.code === 4001 ? 'Wallet connection cancelled.' : 'Could not switch the wallet to ' + CHAIN.chainName + '. You can switch networks in your wallet and retry.'); return null; }
}

async function walletSignIn() { /* one signature proves wallet ownership; no gas, no transaction */
  if (!state.wallet || !state.account || !state.account.playerId || !window.ethereum) return false;
  /* #1535 THE LINK CLAIM NAMES THE CHAIN THE PAGE IS ON, NOT THE ONE IT WAS WRITTEN ON. This string is inside the message the player
     signs, so on X Layer it certified a sign-in that said X Layer (99901) - a green suite and a wrong claim. Built from the same
     config the rest of the page reads; on X Layer the text is byte-identical to what it replaced, so existing claims still verify.
     The server checks the prefix, the ts field and the signature over the exact message, and never matches this line. */
  const message = 'Vagro wallet link\nplayer:' + state.account.playerId + '\nts:' + Date.now() + '\nchain: ' + CHAIN.chainName + ' (' + CHAIN.chainId + ')';
  try {
    const signature = await window.ethereum.request({ method: 'personal_sign', params: [message, state.wallet] });
    const r = await api('/players/' + state.account.playerId + '/wallet/verify', { method: 'POST', body: JSON.stringify({ address: state.wallet, message, signature }) });
    state.walletVerified = Boolean(r && r.player && r.player.walletVerified);
    walletBadgeRender();
    if (state.walletVerified) pushToast('Wallet verified on ' + CHAIN.chainName + '. Signed only - no gas spent.');
    return state.walletVerified;
  } catch { pushToast('Wallet verification was not completed. Your play is unaffected.'); walletBadgeRender(); return false; }
}

function walletBadgeRender() {
  const badge = $('wallet-badge'); if (!badge) return;
  if (!state.wallet) { badge.hidden = true; return; }
  badge.hidden = false;
  badge.textContent = (state.walletVerified ? '\u2b21 ' + CHAIN.chainName + ' \u00b7 ' : '\u2b21 ') + walletShort(state.wallet) + (state.walletVerified ? ' \u2713' : ' \u00b7 tap to verify');
  badge.classList.toggle('lk-wallet-verified', Boolean(state.walletVerified));
  badge.setAttribute('aria-label', state.walletVerified ? 'Wallet verified. ' + walletShort(state.wallet) : 'Wallet ' + walletShort(state.wallet) + ', tap to verify');
}

async function walletLink() {
  if (!state.wallet || !state.account || !state.account.playerId) return;
  await api('/players/' + state.account.playerId + '/wallet', { method: 'PUT', body: JSON.stringify({ address: state.wallet }) });
}

function walletShort(a) { return a ? a.slice(0, 6) + '\u2026' + a.slice(-4) : ''; }

/* #394 the card's own line for a refusal. The refusal is the only caller, so it lives next to join(). */
function showJoinRefusal(text) {
  const n = document.getElementById('ob-note');
  if (n) { const t = String(text || 'The world is very busy right now, please try again in a minute.').trim();
    n.textContent = t ? t[0].toUpperCase() + t.slice(1) : ''; n.hidden = false; }
  const b = document.getElementById('ob-join'); if (b) b.textContent = 'Try again';
}

async function join(name, districtId) { // Dec 1: districtId is a country id string ('none' when unpicked)
  const district = districtId && districtId !== 'none' ? districtId : 'none';
  const rnd = n => Math.floor(Math.random() * n); // new explorers get a random look from the existing options; they can change it any time in Look
  const look = { preset: rnd(8), skin: rnd(8), hair: rnd(8), hairColor: rnd(4) };
  try {
    const r = await api('/join', { method: 'POST', body: JSON.stringify({ name, district, adult: true, look, tz: -new Date().getTimezoneOffset(), ref: ((typeof document !== 'undefined' ? document.referrer : '') || _inviteRef || ''), invite: _inviteLinkCode || '', card: _cardRef || '' }) }); /* #375 */ /* #446 */ /* #516 the invite code travels in its own field so the server can rank a deliberate act above an accidental Referer */
    state.account = { playerId: r.player.id, token: r.token, name: r.player.name, district, look: r.player.look };
    state._stampsEver = Number(r.player.stampsEver) || 0; seedPassport(r.player); /* #349 */
    saveAccount();
    /* #1510 the join reply names the city the server has; a stored one that disagrees is stale, not a place the player is in */
    if (adoptServerCity(r.player.city)) { try { await loadCity(state.city, { silent: true }); } catch { /* the next ping still carries the server's city */ } }
    setPoints(r.player.points);
    window.LW_PLAYER_NAME = r.player.name; if (window.LWElysium && window.LWElysium.sessionStamp) window.LWElysium.sessionStamp(state.city);
    try { resyncPoints(); } catch { /* #377 seed the streak pill on the very first session: nothing called showVisit until a later resync, so a day-one player never saw "1 day streak" */ }
    if (state.wallet) walletLink().then(() => walletSignIn()).catch(() => {});
    if (state.emailTicket) { const tk = state.emailTicket; state.emailTicket = null; api('/privy/verify', { method: 'POST', body: JSON.stringify({ mode: 'link', ticket: tk, playerId: r.player.id }) }).then(() => pushToast('Explorer saved to your email', 'invite', true)).catch((e) => refuse(refusalText(e, 'Could not save the email, try the Email button in the menu'), 'email')); }
  } catch (err) {
    /* #394 a refused join is not a session. The server answers 429 with one plain sentence when its own guard turns a
       player away, and that refusal used to be swallowed here: the player was dropped into a session that could never
       save, with no message, no retry, and apiDown stopping the ping so nothing later corrected it. That is exactly the
       launch-wave case the guard exists for. A refusal says its sentence on the card and stops, with the button live;
       only a real network failure still gets the local session, so a player on a bad connection keeps the world. */
    if (isJoinRefusal(err && err.status)) {
      state.apiDown = false;
      showJoinRefusal(err.message);
      return false;
    }
    state.account = { playerId: null, token: null, name, district, look };
    saveAccount();
    setPoints(state.points + 15);
    state.apiDown = true;
    /* #1462 A JOIN THAT NEVER REACHED THE SERVER IS A SESSION THAT WILL NEVER BE SAVED. The player goes into the world on a local
       account with no player id, and until now nothing said so: the offline banner follows `navigator.onLine`, which is still true
       when one request fails. Measured on the rig with the join failed at the transport: the world started, +15 points, no message.
       The words the banner already carries are the honest ones - offline, reconnecting - so it is shown rather than rewritten. */
    /* #921e THE LINE THAT STOOD HERE WAS A BELT OVER NOTHING, and its comment named two paths that do not reach it. A stale
       session goes through `recoverStaleSession`, which posts its own `/join` and never calls this function; a card shown again
       after a refusal returns at the top of the catch, before `setStage('play')`. And the case the comment claimed the creation
       could not cover is covered by the creation: `startPresence` builds the banner and ends with
       `set(navigator.onLine === false || state.apiDown === true)`, and this branch has already set `apiDown = true` before
       `startPresence()` runs four lines below - so on the only join that can reach here the element does not exist yet and the
       line was a no-op. Deleted rather than re-commented: a guard nobody can name is worse than no guard. */
    /* The banner's words are "offline, reconnecting" and in THIS case they promise more than the code keeps: the local account has
       no token, so `ping()` returns at its guard and nothing clears apiDown without a reload. The sentence is still the right one
       to show - the session is not being saved - but do not read it as a retry that will land on its own. */
  }
  state.districtIdx = -1;
  const { zc } = districtZone(3); // the country pick no longer moves the Kerala spawn (Ernakulam default)
  spawnPlayer(-20, zc + 8);
  syncPickups(); /* #291 items come only from the server's slots */
  setStage('play');
  startPresence();
  /* #1583z THE JOIN BONUS IS NOT A POP-UP. The toast said "+15 points" while the top row already said 15 pts, so a player joining
     read the same number twice and had two lines of text over the world at once - the thing he asked us to delete. The pill carries
     it now: it flashes once as the bonus lands, and the pill changing is the feedback. No replacement toast anywhere. */
  { const pill = document.getElementById('points-pill'); if (pill) { pill.classList.remove('lk-points-bump'); void pill.offsetWidth; pill.classList.add('lk-points-bump'); setTimeout(() => pill.classList.remove('lk-points-bump'), 1200); } }
  /* #217 then #1424h the returning marker is decided by the server, not by this device: a join creates a new account, so it is
     never a return, and the pref is only kept so an older server that never sends the fact still leaves a first visit looking
     like one. */
  state._returning = false; prefSet('seenplay', '1');
  /* #218 a returning player resumes the last city they were in; a first visit, or a city that no longer exists, starts at the hub */
  let startCity = 'elysiumhub';
  try { const rc = JSON.parse(localStorage.getItem('vagro.pref.recent') || '[]'); const cand = rc.find(x => x && x !== 'elysiumhub' && CITY_DEFS[x]); if (cand) startCity = cand; } catch { /* no recent list: hub */ }
  state.panel = 'none'; setPanel('none'); await revealPrebuild(startCity); inviteJoin(); meetJoin(); inviteFromUrl(); // new players start at the X Layer Hub, the map is one tap away in the menu
  chime([392, 523, 659], .4);
}


document.addEventListener('click', e => { if (e.target && e.target.id === 'btn-enter') useParkedButton(); });
for (const [id, k] of [['btn-fup', 'flyUp'], ['btn-fdown', 'flyDown']]) { const e = document.getElementById(id); if (!e) continue; let owner=null; e.addEventListener('pointerdown', ev => { ev.preventDefault(); if(worldInputOwned()||state[k])return; owner=ev.pointerId;state[k] = true; }); for (const t of ['pointerup', 'pointerleave', 'pointercancel']) e.addEventListener(t, ev => { if(ev.pointerId===owner){owner=null;state[k] = false;} }); }
/* ---------- parked vehicles: walk up and get in (per city, not Kerala) ---------- */
const PARK_KINDS = ['taxi', 'roadster', 'supercar', 'suv', 'pickup', 'van', 'bike', 'car', 'flyster']; // Dec 3 (Main 1:07, user order): no street-parked aircraft - planes/helis live at airports (buildParked apron block)
const PARK_COLORS = { heli: '#f2a13a', plane: '#e84a3a', flyster: '#22d3c5', roadster: '#c8372d', supercar: '#2f7fd1', suv: '#2c3e50', pickup: '#2fa86a', van: '#e8e4d8', bike: '#8a4fc7', car: '#d94b3d' };
const parked = [];
function clearParked() {
  invalidateTaxiNavigation();
  for (const p of parked) { scene.remove(p.mesh); disposeVehicleModel(p.mesh); }
  parked.length = 0; if (typeof parkMarker !== 'undefined' && parkMarker) parkMarker.visible = false; const b = $('btn-enter'); if (b) b.style.display = 'none';
}
function poolRectHit(x, z, m) { const p = worldData.pool; return !!(p && Math.abs(x - p.x) < p.hw + m && Math.abs(z - p.z) < p.hd + m); } // vehicle body margin off the water, not just the centre point
const VEH_FOOT = { car: [.99, 1.6], scooter: [.45, 1.08], roadster: [1.12, 2.15], supercar: [1.25, 2.32], suv: [1.14, 2.09], pickup: [1.14, 2.23], van: [1.14, 2.17], taxi: [1.04, 1.93], bike: [.45, 1.21], bicycle: [.35, 1.15], flyster: [1.26, 2.37], plane: [3.7, 2.95], heli: [2.9, 3.85] }; // measured mesh xz half-extents (side, forward)
function taxiBodyOffRoad(x, z, dir) { // any oriented corner off the asphalt union = violation (centre-band routing alone lets the body cut fields at turns)
  if (!worldData.roadAsphalt) return false;
  const ft = VEH_FOOT.taxi, hx = ft[0], hz = ft[1], s = Math.sin(dir), c = Math.cos(dir);
  for (const a of [-1, 1]) for (const b of [-1, 1]) if (!worldData.roadAsphalt(x + a * hx * c + b * hz * s, z - a * hx * s + b * hz * c, 0)) return true;
  return false; }
function poolBodyHit(x, z, dir, kind) { // oriented actual footprint vs pool water rect: SAT on 4 axes, so no heading can overhang
  const p = worldData.pool; if (!p) return false;
  const ft = VEH_FOOT[kind] || [1.1, 2], hx = ft[0], hz = ft[1], s = Math.sin(dir), c = Math.cos(dir);
  const corners = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) corners.push([x + a * hx * c + b * hz * s, z - a * hx * s + b * hz * c]);
  const axes = [[1, 0], [0, 1], [s, c], [c, -s]];
  for (const ax of axes) { let mnA = 1e9, mxA = -1e9, mnB = 1e9, mxB = -1e9;
    for (const q of corners) { const d = q[0] * ax[0] + q[1] * ax[1]; if (d < mnA) mnA = d; if (d > mxA) mxA = d; }
    for (const q of [[p.x - p.hw, p.z - p.hd], [p.x + p.hw, p.z - p.hd], [p.x + p.hw, p.z + p.hd], [p.x - p.hw, p.z + p.hd]]) { const d = q[0] * ax[0] + q[1] * ax[1]; if (d < mnB) mnB = d; if (d > mxB) mxB = d; }
    if (mxA < mnB || mxB < mnA) return false; }
  return true;
}
function onStageRect(x, z, m) { const s = worldData.stage; return !!(s && Math.abs(x - s.x) < s.w / 2 + m && z - s.z > -s.d / 2 - m && z - s.z < s.d / 2 + 12 + m); }
function parkSpotClear(x, z, kind, dir) { // whole ORIENTED body of this kind must clear road asphalt and pool water - center-only checks let bodies overhang
  if (worldData.noPark && worldData.noPark(x, z)) return false; // e.g. the roundabout island: drivable-around ground, not a parking bay
  if (worldData.roadAsphalt && kind && VEH_FOOT[kind]) { const ft = VEH_FOOT[kind], s = Math.sin(dir || 0), c = Math.cos(dir || 0);
    for (const a of [-1, 1]) for (const b of [-1, 1]) if (worldData.roadAsphalt(x + a * ft[0] * c + b * ft[1] * s, z - a * ft[0] * s + b * ft[1] * c, .3)) return false; }
  else if (worldData.roadAsphalt && worldData.roadAsphalt(x, z, 2.3)) return false;
  if (worldData.pool && kind && poolBodyHit(x, z, dir || 0, kind)) return false;
  else if (worldData.inPool && worldData.inPool(x, z)) return false;
  if (worldData.inRiver) { const ft = (kind && VEH_FOOT[kind]) || [1.1, 2], s = Math.sin(dir || 0), c = Math.cos(dir || 0); // whole oriented footprint stays out of the river band (Update 111: parked vehicles stood in the moved london/paris channels, main 10:15)
    if (worldData.inRiver(x, z, .5)) return false;
    for (const a of [-1, 1]) for (const b of [-1, 1]) if (worldData.inRiver(x + a * ft[0] * c + b * ft[1] * s, z - a * ft[0] * s + b * ft[1] * c, .5)) return false; }
  const [cx, cz] = worldData.clamp(x, z); if (Math.abs(cx - x) > .01 || Math.abs(cz - z) > .01) return false;
  if (onStageRect(x, z, 4)) return false;
  for (const c of worldData.colliders) { if (c.wallEast) continue; if (c.hw !== undefined) { if (worldData.parkRectGuard && Math.abs(x - c.x) < c.hw + 3.4 && Math.abs(z - c.z) < c.hd + 3.4) return false; continue; } if (Math.hypot(x - c.x, z - c.z) < c.r + 3.4) return false; }
  if (worldData.harbour && worldData.boat && worldData.boat.nearShore && worldData.boat.nearShore(x, z)) return false;
  return true;
}
function parkSpotClearLand(x, z) { // for landing: ground, not pool, inside the playable area, not inside a collider
  if (onStageRect(x, z, 1.5)) return false;
  if (worldData.inPool && worldData.inPool(x, z)) return false;
  const [cx, cz] = worldData.clamp(x, z); if (Math.abs(cx - x) > .01 || Math.abs(cz - z) > .01) return false;
  for (const c of worldData.colliders) { if (c.wallEast || c.off) continue; if (c.hw !== undefined) { if (worldData.parkRectGuard && Math.abs(x - c.x) < c.hw + 1.6 && Math.abs(z - c.z) < c.hd + 1.6) return false; continue; } if (Math.hypot(x - c.x, z - c.z) < c.r + 1.6) return false; }
  return true;
}
function buildParked() {
  clearParked();
  const sx = worldData.spawn.x, sz = worldData.spawn.z, pts = [];
  for (const r of [13, 18, 23, 28, 34, 40, 46, 52, 58, 66, 76]) for (let k = 0; k < 12; k++) { const an = k * .5236 + r * .37; pts.push([sx + Math.sin(an) * r, sz + Math.cos(an) * r]); } // 46-76 m rings are fallbacks only (find takes the first clear spot): Toronto's harbour edge left 0 clear spots within 40 m, so it had no parked vehicles
  for (const kind of PARK_KINDS) {
    let spotDir = 0;
    const spot = pts.find(([x, z]) => { const d0 = Math.atan2(sx - x, sz - z) + (parked.length % 2 ? .5 : -.5); const ok = parkSpotClear(x, z, kind, d0) && parked.every(p => Math.hypot(p.bx - x, p.bz - z) > 7); if (ok) spotDir = d0; return ok; });
    if (!spot) continue;
    const i = parked.length, id = state.city + ':' + i, dir = spotDir;
    const mesh = buildVehicle(kind, kind === 'taxi' ? VEH.taxi.color : PARK_COLORS[kind]);
    mesh.position.set(spot[0], worldData.groundY(), spot[1]); mesh.rotation.y = dir; scene.add(mesh);
    const col = { x: spot[0], z: spot[1], r: kind === 'bike' ? .9 : 1.9, off: false, h: parkedVehH(kind) };
    worldData.colliders.push(col);
    parked.push({ id, kind, bx: spot[0], bz: spot[1], dir, mesh, col });
  }
  parkAirportAircraft();
}
// Dec 3 (Main 1:07, user order): aircraft at airports only - one rideable plane + one rideable heli parked on each airport apron.
// Cities keep a single unrotated airport (cities.js); kerala's four aprons are rotated -PI/2 (world.js), so offsets use the same transform its colliders use.
function parkAirportAircraft() {
  const apList = worldData.airports || (worldData.airport ? [worldData.airport] : []);
  const apRot = worldData.airports ? -Math.PI / 2 : 0, cs = Math.cos(apRot), sn = Math.sin(apRot);
  let apIdx = 0;
  for (const ap of apList) {
    for (const [kind, lx, lz, dir] of [['plane', 0, 7.5, Math.PI / 2], ['heli', 16, 10, -0.5]]) {      const x = ap.x + lx * cs + lz * sn, z = ap.z - lx * sn + lz * cs;
      if (!parkSpotClear(x, z, kind, dir)) continue;
      const id = state.city + ':air:' + apIdx + ':' + kind;
      const mesh = buildVehicle(kind, PARK_COLORS[kind]);
      mesh.position.set(x, worldData.groundY(), z); mesh.rotation.y = dir + apRot; scene.add(mesh);
      const col = { x, z, r: kind === 'heli' ? 2.2 : 2.6, off: false };
      worldData.colliders.push(col);
      parked.push({ id, kind, bx: x, bz: z, dir: dir + apRot, mesh, col });
    }
    apIdx++;
  }
}
function loseParkedClaim(message, kind){if(player.pk&&!player.pk.localDrop)player.pk._deniedPoll563=worldPollSeq;player._parkClaimLost=true;try{setVehicle(player,null,0);}finally{player._parkClaimLost=false;}/* #1357 losing a parked vehicle to someone else is a refusal, and it was silent because the message arrives as a variable
   and no scan of literal text can see it - the same shape as cancelTaxi in #1351. The default stays heard: most of the ways a
   player loses a claim are refusals, and the alternative default would make a new one silent by omission. */
  if (kind === 'info') pushToast(message,'park',true); else refuse(message,'park');}
function parkedBusy(p) { if(p.localDrop)return false; if(p._deniedPoll563!==undefined&&worldPollApplied<=p._deniedPoll563)return true; if (state.selfPv === p.id && player.pk !== p) return true; for (const R of remotes.values()) if (R.pv === p.id) return true; return false; }
function nearestParked() {
  /* #524 availability used to be `(!worldSnapshotStale || p.localDrop) && !parkedBusy(p)`, and the snapshot half was wrong:
     every parked vehicle on the page is built locally by buildParked() at city load - the world snapshot does not carry them -
     so gating their offer on a fresh snapshot meant that after every arrival, and after every reconnect, there was nothing to
     get into until the first /world poll came back. Measured at Auckland airport on a throttled phone: 3.5 s of an empty
     apron with the plane standing in front of the player. The only real question about a local vehicle is whether someone
     else is in it, and that is what parkedBusy answers; a stale snapshot makes that answer old, not wrong, and a wrong claim
     is settled on the next poll by loseParkedClaim. */
  const available=p=>!parkedBusy(p);
  const selected=localMap.selectedVehicle,target=selected&&parked.find(p=>p.id===selected&&p!==player.pk&&available(p));
  if(target&&Math.hypot(target.bx-player.x,target.bz-player.z)<4.6)return target;
  let best = null, bd = 4.6;
  for (const p of parked) { if (player.pk === p || !available(p)) continue; const d = Math.hypot(p.bx - player.x, p.bz - player.z); if (d < bd) { bd = d; best = p; } }
  return best;
}
let parkMarker = null;
/* #522 the Get in button vanished from under a player who could see it. Its availability is decided by nearestParked(), which
   refuses every vehicle while the world snapshot is stale - and the snapshot refreshes on a timer, so for a second or two
   every so often the button blinked out. Measured live at Auckland airport on a throttled phone: visible, then two seconds
   later display:none with the text reset to "Get in", and nothing to tell the player why. Once a vehicle has been offered at
   a spot it stays offered for as long as the player is still standing at that spot, whatever the snapshot says in between;
   the stale case is answered by the tap explaining itself, not by the control disappearing. */
let _parkOffer = null;
function stickyParked() {
  const p = _parkOffer;
  if (!p || player.pk === p || parkedBusy(p)) return null;
  if (!parked.includes(p)) return null; /* #525 a vehicle can leave the world without a rider the client can see - someone takes it beyond the remote sync radius, or a refresh stops listing it. The offer then outlived its object and a tap mounted a stale one the server denied, re-arming on every walk back */
  if (Math.hypot(p.bx - player.x, p.bz - player.z) >= 4.6) return null; /* they walked away from it: the offer lapses */
  return p;
}
function markParked(p) {
  if (!parkMarker) { parkMarker = new Mesh(new ConeGeometry(.35, .7, 4), new MeshBasicMaterial({ color: '#ffd24a' })); parkMarker.rotation.x = Math.PI; scene.add(parkMarker); }
  parkMarker.visible = !!p; if (p) parkMarker.position.set(p.bx, worldData.groundY() + 3.1 + (reducedMotion() ? 0 : Math.sin(performance.now() / 250) * .15), p.bz);
}
function enterParked() {
  if (!player || state.taxi || player.pk) return;
  if ((player.alt || 0) > .3) { refuse('Land first, then get in.', 'park'); return; }
  if (worldData.inSwim?.(player.x, player.z) || worldData.inPool?.(player.x, player.z)) { refuse('Climb out of the water first.', 'park'); return; }
  /* #522 a tap on a visible button must always do something. The sticky offer is the fallback here for the same reason it is
     the fallback in the writer: the button the player is looking at was built from an offer, so the tap must try that offer
     even if the snapshot has gone stale in between, rather than returning in silence. */
  const p = nearestParked() || stickyParked();
  if (!p) { refuse('No vehicle within reach. Step closer to one and try again.', 'park'); return; } /* #527 one sentence for both cases: #524 made availability independent of the snapshot, so the connection line described a rule that no longer exists and sent the player to retry a connection that was never the problem */
  if (!clearVehicleExit(worldData, player.x, player.z, p.bx, p.bz, p.col, .45)) { refuse('No clear way to this vehicle. Walk around the obstacle and try again.', 'park'); return; }
  if (player.vkind) setVehicle(player, null, 0);
  player.x = p.bx; player.z = p.bz; player.dir = p.dir;
  setVehicle(player, p.kind, 0, p.mesh);
  p.mesh.visible = true; p.col.off = true; invalidateTaxiNavigation(); player.pk = p; player._parkEntry = (player._parkEntry || 0) + 1;
  $('btn-ride').classList.add('is-on');
  pushToast('Driving the ' + VEH[p.kind].label + '. Tap Get out to park it here. Local to this page.', 'park', true);
  ping();
}
function releaseParked(nextKind) {
  _parkOffer = null; /* #522 the offer was for the vehicle being released */
  const p = player.pk; if (!p) return;
  if(!player._parkClaimLost){p.bx=player.x;p.bz=player.z;p.dir=player.dir;p.col.x=p.bx;p.col.z=p.bz;p.leftHere=true;}
  player.pk = null; player.veh = null; state.selfPv = null; state.selfPvIgnore = Date.now() + 4000;
  if (!nextKind) {
    const f = player.dir, rx = Math.cos(f), rz = -Math.sin(f);
    for (const s of [2.4, -2.4]) {
      const x = player.x + rx * s, z = player.z + rz * s, [cx, cz] = worldData.clamp(x, z);
      if (Math.abs(cx - x) > .01 || Math.abs(cz - z) > .01) continue;
      if (!clearVehicleExit(worldData,player.x,player.z,x,z,p.col)) continue;
      player.x = x; player.z = z; break;
    }
  }
  if (FLYK.has(p.kind)) player.gas = 1;
  p.mesh.position.set(p.bx, worldData.groundY(p.bx,p.bz), p.bz); p.mesh.rotation.y = p.dir; p.mesh.visible = !parkedBusy(p); p.col.off = parkedBusy(p); invalidateTaxiNavigation();
  if (!nextKind) clearOfParked(p);
  $('btn-ride').classList.remove('is-on');
  if (!nextKind&&!player._parkClaimLost) pushToast(VEH[p.kind].label + ' parked here. Walk up to get back in. This page only.', 'park', true);
}
function clearOfParked(p) {
  const m = p.mesh; m.updateMatrixWorld(true);
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const c = Math.cos(p.dir), sn = Math.sin(p.dir);
  m.traverse(o => { if (!o.geometry) return; o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox, e = o.matrixWorld.elements;
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
      const dx = e[0] * x + e[4] * y + e[8] * z + e[12] - p.bx, dz = e[2] * x + e[6] * y + e[10] * z + e[14] - p.bz;
      const lx = c * dx - sn * dz, lz = sn * dx + c * dz; x0 = Math.min(x0, lx); x1 = Math.max(x1, lx); z0 = Math.min(z0, lz); z1 = Math.max(z1, lz); } });
  const dx = player.x - p.bx, dz = player.z - p.bz, lx = c * dx - sn * dz, lz = sn * dx + c * dz, M = .55;
  if (lx < x0 - M || lx > x1 + M || lz < z0 - M || lz > z1 + M) return;
  const cand = [[x1 + M + .3, lz], [x0 - M - .3, lz], [lx, z1 + M + .3], [lx, z0 - M - .3]];
  for (const [nx, nz] of cand) {
    const x = p.bx + c * nx + sn * nz, z = p.bz - sn * nx + c * nz, [cx, cz] = worldData.clamp(x, z);
    if (Math.abs(cx - x) > .01 || Math.abs(cz - z) > .01) continue;
    if (!clearVehicleExit(worldData,player.x,player.z,x,z,p.col)) continue;
    player.x = x; player.z = z; return;
  }
}
function updateParked() {
  if (!parked.length || !player) { if (parkMarker) parkMarker.visible = false; return; }
  const me = state.account && state.account.playerId;
  for (const p of parked) {
    if (player.pk === p) continue;
    const busy = parkedBusy(p); p.mesh.visible = !busy; if(p.col.off!==busy){p.col.off=busy;invalidateTaxiNavigation();}
  }
  if (player.pk) for (const [id, R] of remotes) if (R.pv === player.pk.id && me && id < me) { loseParkedClaim('Someone else got in first.', 'refusal'); break; }
  { const fl = FLYK.has(player.vkind); document.body.classList.toggle('lk-flying', fl); document.body.classList.toggle('lk-riding', !!player.vkind); document.body.classList.toggle('lk-bike', player.vkind === 'bike'); document.body.classList.toggle('lk-sitting', myEmote === 'sit'); document.body.classList.toggle('lk-swimming', !player.vkind && !!worldData.inSwim && worldData.inSwim(player.x, player.z)); /* #316 the walk card stands down in these states too, so the state has to be on the body */ { const jb = $('btn-jump'); if (jb) { const jt = player.vkind === 'bike' ? 'Wheelie' : 'Jump'; if (jb.textContent !== jt) jb.textContent = jt; } } /* #204: this ran every frame and rewrote the same text, forcing a style pass each time */ { const g = $('gas'); if (g) { g.style.display = fl ? '' : 'none'; if (fl) { const v = Math.round((player.gas == null ? 1 : player.gas) * 100), a = Math.round(player.alt || 0); g.firstElementChild.style.width = v + '%'; const t = v + '% · ' + a + ' m'; if (g.lastElementChild.textContent !== t) g.lastElementChild.textContent = t; g.setAttribute('aria-label', 'Thrust gas ' + v + ' percent, altitude ' + a + ' meters'); g.classList.toggle('low', v < 20); } } } for (const id of ['btn-fup', 'btn-fdown']) { const e = $(id); if (e) e.style.display = fl ? '' : 'none'; } }
  const b = $('btn-enter'); if (!b) return;
  const swim = !player.vkind && worldData.inSwim && worldData.inSwim(player.x, player.z); // 118t: pool OR sea swim band
  if (player.pk||player.veh&&player.vkind!=='boat'&&!state.taxi) { markParked(null); b.style.display = ''; b.textContent = 'Get out'; }
  else if (!player.vkind && !swim && !state.taxi) { const p = nearestParked() || stickyParked(); if (p) _parkOffer = p; markParked(p); if (p) { b.style.display = ''; b.textContent = 'Get in: ' + VEH[p.kind].label.replace(/ \(.*$/, ''); } else b.style.display = 'none'; }
  else { markParked(null); b.style.display = 'none'; }
}
function vehicleExitPoint(){
 const ft=VEH_FOOT[player.vkind]||[1.1,2],f=player.dir,c=Math.cos(f),sn=Math.sin(f);
 for(const[a,b]of [[ft[0]+.9,0],[-ft[0]-.9,0],[0,ft[1]+.9],[0,-ft[1]-.9],...[1,-1].flatMap(sx=>[1,-1].map(sz=>[sx*(ft[0]+.9),sz*(ft[1]+.9)]))]){
  const x=player.x+c*a+sn*b,z=player.z-sn*a+c*b,[cx,cz]=worldData.clamp(x,z);
  if(Math.abs(cx-x)>.01||Math.abs(cz-z)>.01||worldData.inSwim?.(x,z))continue;
  if(worldData.colliders.some(q=>!q.off&&!q.wallEast&&q!==player.pk?.col&&(q.hw!==undefined?Math.abs(x-q.x)<q.hw+.55&&Math.abs(z-q.z)<q.hd+.55:Math.hypot(x-q.x,z-q.z)<q.r+.55)))continue;
  if(!clearVehicleExit(worldData,player.x,player.z,x,z,player.pk?.col))continue;
  return{x,z};
 }return null;
}
let localParkSeq=0;
function parkCurrentVehicle(){
 if(!player?.veh||player.vkind==='boat'||state.taxi)return false;
 if((player.alt||0)>.3){refuse('Land first, then get out.','park');return false;}
 const exit=vehicleExitPoint();if(!exit){refuse('No clear place to get out here. Move to open ground and try again.','park');return false;}
 if(!player.pk){const col={x:player.x,z:player.z,r:player.vkind==='bike'?.9:1.9,off:true,h:parkedVehH(player.vkind)},p={id:'local-'+(++localParkSeq),kind:player.vkind,bx:player.x,bz:player.z,dir:player.dir,mesh:player.veh,col,localDrop:true};parked.push(p);worldData.colliders.push(col);player.pk=p;}
 setVehicle(player,null,0);player.x=exit.x;player.z=exit.z;state._resetInput?.();updateParked();return true;
}
/* #145 follow-up: a parked ground vehicle is low, so the on-foot camera line passes over it. Without a height the camera treated it as a tall wall and pulled in to about 5 m after every dismount (bike dip 15.3 -> 5.3 m). */
function parkedVehH(kind) { return kind === 'bike' || kind === 'scooter' || kind === 'bicycle' ? 1.2 : kind === 'van' ? 1.9 : kind === 'suv' || kind === 'pickup' ? 1.6 : 1.3; }
function useParkedButton() { if (!player || state.journey || state.transit) return;if(player.pk||player.veh&&player.vkind!=='boat'&&!state.taxi){parkCurrentVehicle();ping();}else enterParked(); }

/* ---------- Update 150: piloted inter-city crossings (design + isolation requirements: dev/TRAVEL-DESIGN.md) ----------
   LABELLED SCHEMATIC open sea/sky - NOT real route geography. Local-only v1: no shared transit presence;
   the broadcast stays the frozen departure snapshot (the origin avatar stands at the gate until arrival). */
function loadTransit(dest, apIdx, kind, label) {
 document.body.classList.add('lk-crossing-scene');
 worldSnapshotStale=false;if(worldConnection)worldConnection.hidden=true;
  state._resetInput?.();
  if(V.joining&&!V.on)voiceLeave(); // a pending permission/join belongs to the departure scene
  document.querySelectorAll('#toasts [data-key="district-welcome"]').forEach(n=>n.remove()); //284 leaving Kerala clears its district welcome
  clearStageEffects();liveShow=null;liveShowT=0;liveShowSeq++;
  cam._sideAmount=0;if(cam._sideOffset)cam._sideOffset.set(0,0,0); //249 new camera basis
  // Same teardown/restore ordering as loadCity, incl. the 149 occRestore path.
  if (state.taxi) cancelTaxi();
  if (player && player.pk) setVehicle(player, null, 0); else occRestore();
  if (worldData && worldData.group) { scene.remove(worldData.group); disposeVehicleModel(worldData.group); }
  for (const p of pickups) { scene.remove(p.model); disposeVehicleModel(p.model); p.label.el.remove(); } pickups.length = 0;
  for (const b of balls) { scene.remove(b.mesh); disposeVehicleModel(b.mesh); } balls = [];
  for (const R of remotes.values()) { if (R.veh) { scene.remove(R.veh); disposeVehicleModel(R.veh); } scene.remove(R.group); disposeModel(R.group); R.tag.el.remove(); }
  remotes.clear();
  clearParked();
  state.transit = { kind, dest, apIdx, label, from: state.city, snap: { x: player.x, z: player.z, dir: player.dir } };
  worldData = buildTransit(scene, kind, dest);
  { const h = document.querySelector('.lk-hints'); if (h) { if (!state._hints0) state._hints0 = h.innerHTML; h.innerHTML = kind === 'air'
    ? '<span>WASD to steer</span><span class="lk-dot">·</span><span>Space to climb</span><span class="lk-dot">·</span><span>X to descend</span><span class="lk-dot">·</span><span>Reach the beacon</span>'
    : kind === 'road'
    ? '<span>WASD to drive</span><span class="lk-dot">·</span><span>Follow the road</span><span class="lk-dot">·</span><span>Reach the beacon</span>'
    : '<span>WASD to sail</span><span class="lk-dot">·</span><span>Reach the beacon</span>'; } // 150: crossing controls replace the on-foot hints
    for (const id of ['btn-run', 'btn-jump', 'btn-sit', 'btn-ride']) { const b = $(id); if (b) b.style.display = 'none'; }
    $('toasts').innerHTML = ''; // 150e: no stale journey toast (e.g. a previous "Turned back") survives into a new crossing
    { const _pp0 = $('presence-pill'); if (_pp0) _pp0.hidden = true; const pn = $('presence-num'); if (pn) { if (!state._pres0) state._pres0 = { n: pn.textContent }; pn.textContent = '1'; const dim = pn.parentElement && pn.parentElement.querySelector('.lk-pill-dim'); if (dim) { if (!state._presDim0) state._presDim0 = dim.textContent; dim.textContent = 'on this crossing'; } } } } // 150e: crossing is local-only - no shared-presence implication
  scene.background.set(worldData.sky); scene.fog.color.set(worldData.fog);
  sun.color.set(worldData.sun[0]); sun.intensity = worldData.sun[1];
  setVehicle(player, kind === 'air' ? 'flyster' : kind === 'road' ? 'car' : 'boat', 0);
  player.gas = 1;
  player.x = kind === 'road' ? roadX(380, roadPhase(dest)) : 0; player.z = 380; player.dir = Math.PI / 2; // facing -z, toward the beacon
  player.alt = kind === 'air' ? 18 : 0;
  cam.yaw = Math.PI; cam.pitch = .3; cam.dist = 16;
  /* #521 the target used to be set at y = 3 while an air crossing puts the aircraft at 18: for the first seconds of every
     flight the camera orbited a point fifteen metres below the plane, pitched down, with the plane above the frame. It now
     starts on the aircraft, and the clamp above means it cannot fall behind it either. */
  cam.target.set(player.x, 3 + (player.alt || 0), 380);
  $('brand-city').textContent = (kind === 'air' ? 'Flight to ' : kind === 'road' ? 'Drive to ' : 'Crossing to ') + label;
  transitSound(true, kind);
  ping();
}
async function arriveTransit() {
  { const h = document.querySelector('.lk-hints'); if (h && state._hints0) h.innerHTML = state._hints0; for (const id of ['btn-run', 'btn-jump', 'btn-sit', 'btn-ride']) { const b = $(id); if (b) b.style.display = ''; } const pn = $('presence-num'); if (pn) { if (state._pres0) { pn.textContent = state._pres0.n; state._pres0 = null; } const dim = pn.parentElement && pn.parentElement.querySelector('.lk-pill-dim'); if (dim && state._presDim0) { dim.textContent = state._presDim0; state._presDim0 = null; } } } // 150: restore on-foot HUD + presence pill (pollWorld refreshes the count)
  const t = state.transit; if (!t) return; state.transit = null;
  { const lh = $('landmark-hint'); if (lh) lh.hidden = true; } /* #526 the crossing line must not outlive the crossing. The city build ahead blocks the frame loop for a second or more, and the brand pill is written inside that build (#523), so without this the chip sits there naming the flight while the pill already names the city the player is standing in. Hidden now; the next frame writes the line that belongs there */
  transitSound(false);
  setVehicle(player, null, 0); player.alt = 0; // the route vehicle never persists into the destination city
  const dest = t.dest, kind = t.kind, apIdx = t.apIdx;
  const arrived = await enterPlace(dest, placeName(dest));
  /* #1397 same shape as abortTransit: a destination that did not load left the player at the corridor position with the
     camera over the wrong place and no line. enterPlace already speaks for its own refusal (a trip in progress), so this
     speaks only for the load failure it returns false for without a word. */
  if (!arrived && state.city !== dest && !(state.journey && !state._journeyGo)) { refuse('Could not reach ' + placeName(dest) + '. Try again from the gate.', 'transit'); return; }
  if (state.city !== dest || !player || !worldData) return;
  const g = kind === 'air' ? ((worldData.airports && worldData.airports[apIdx || 0]) || worldData.airport) : kind === 'road' ? worldData.roadGate : worldData.ferry;
  if (g) { const [ax, az] = worldData.clamp ? worldData.clamp(g.arrive[0], g.arrive[1]) : g.arrive; player.x = ax; player.z = az; player.group.position.set(ax, worldData.groundY(ax, az), az); if (g.yaw !== undefined) cam.yaw = g.yaw; }
  /* #521 the camera is restored whether or not the airport record was found. It used to sit inside the `if (g)`, so a missing or out-of-range record left cam.target pointing into the crossing corridor (x 0, z 380, y 3) while the player stood in a city hundreds of metres away - a camera orbiting a point in another scene, which is the reported "above the city looking down, avatar not in frame" picture. */
  cam.target.set(player.x, worldData.groundY(player.x, player.z) + 1.55, player.z);
  { const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch); camera.position.set(cam.target.x - Math.sin(cam.yaw) * cp * cam.dist, cam.target.y + sp * cam.dist, cam.target.z - Math.cos(cam.yaw) * cp * cam.dist); camera.lookAt(cam.target); } /* #529 the camera position eases toward this pose at 5/s (updateCamera), and after a crossing it starts ~20 m away in the corridor, so the sweep it makes on the way in passes through whatever stands between it and the avatar - on arrival into Auckland the first frame a player sees had a structure down the middle of the shot. Snap it here, in the same step the target is set, the way loadCityBody's tail already does */
  chime([392, 523, 659], .35);
  markStep('city2'); /* #312 funnel: the player really did arrive somewhere else */
  ping(); pollWorld();
}
async function abortTransit() {
  { const h = document.querySelector('.lk-hints'); if (h && state._hints0) h.innerHTML = state._hints0; for (const id of ['btn-run', 'btn-jump', 'btn-sit', 'btn-ride']) { const b = $(id); if (b) b.style.display = ''; } const pn = $('presence-num'); if (pn) { if (state._pres0) { pn.textContent = state._pres0.n; state._pres0 = null; } const dim = pn.parentElement && pn.parentElement.querySelector('.lk-pill-dim'); if (dim && state._presDim0) { dim.textContent = state._presDim0; state._presDim0 = null; } } } // 150: restore on-foot HUD + presence pill (pollWorld refreshes the count)
  const t = state.transit; if (!t) return; state.transit = null;
  { const lh = $('landmark-hint'); if (lh) lh.hidden = true; } /* #526 same rule as arriveTransit: no crossing line survives the crossing, including the one that turns back */
  transitSound(false);
  setVehicle(player, null, 0); player.alt = 0;
  const from = t.from, snap = t.snap;
  const ok = await loadCity(from);
  /* #1397 a load that failed used to leave the player standing in the corridor with no line at all: the toast below only
     runs after this return, so the one case where nothing was restored was also the one case with nothing said. The race
     (a later crossing won while this load was in flight) still says nothing, because nothing went wrong. */
  if (!ok) { refuse('Could not get you back to ' + placeName(from) + '. Try again.', 'transit'); return; }
  if (state.city !== from || !player || !worldData) return;
  const [ax, az] = worldData.clamp ? worldData.clamp(snap.x, snap.z) : [snap.x, snap.z];
  player.x = ax; player.z = az; player.dir = snap.dir; player.group.position.set(ax, worldData.groundY(ax, az), az);
  cam.target.set(ax, 1.5, az);
  { const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch); camera.position.set(cam.target.x - Math.sin(cam.yaw) * cp * cam.dist, cam.target.y + sp * cam.dist, cam.target.z - Math.cos(cam.yaw) * cp * cam.dist); camera.lookAt(cam.target); } /* #529 the camera position eases toward this pose at 5/s (updateCamera), and after a crossing it starts ~20 m away in the corridor, so the sweep it makes on the way in passes through whatever stands between it and the avatar - on arrival into Auckland the first frame a player sees had a structure down the middle of the shot. Snap it here, in the same step the target is set, the way loadCityBody's tail already does */
  pushToast('Turned back - still in ' + placeName(from) + '.', null, true);
  lkAnnounce('Turned back. Back in ' + placeName(from) + '.', 'transit'); // #202: the crossing message is replaced, not left behind
  ping(); pollWorld();
}
function startCrossing(kind, dest, apIdx, label) {
  if (state.journey || state.transit || nearGate()!==kind) return;
  $('panel-gate').hidden = true; setPanel('none'); closeRideSheets();
  loadTransit(dest, apIdx, kind, label || placeName(dest));
  pushToast(kind === 'air' ? 'Taking the controls - fly to the beacon.' : kind === 'road' ? 'Taking the wheel - follow the road to the beacon.' : 'Taking the helm - sail to the beacon.', null, true);
  // #202: the destination list that held focus is gone once the crossing starts, so focus falls to the page
  // and the only control left (Turn back) sits ten tabs away. Say what is happening and how to get out.
  lkAnnounce((kind === 'air' ? 'Flying to ' : kind === 'road' ? 'Driving to ' : 'Sailing to ') + (label || placeName(dest)) + '. You have the controls. Press Escape to turn back.', 'transit');
}

/* ---------- travel (Vagro) ---------- */
/* #171: one status line and a thin bar while a city is actually building.
   The bar moves when a real phase finishes. It is hidden on the first frame
   the new city can be played, with no extra hold. */
let cityLoadGen = 0, cityLoadTail = Promise.resolve(), cityLoadPaintedAt = 0;
function cityLoadStop() { const e = new Error('city load superseded'); e.cityLoadStop = true; return e; }
function showCityLoad(text, frac) {
  const el = $('city-load'); if (!el) return;
  const line = $('city-load-text');
  if (line && line.textContent !== text) line.textContent = text;
  const f = Math.max(0, Math.min(1, Number(frac) || 0));
  el.setAttribute('aria-valuenow', String(Math.round(f * 100)));
  const bar = $('city-load-bar');
  if (bar) bar.style.width = (f * 100).toFixed(1) + '%';
  if (el.hidden) el.hidden = false;
}
function hideCityLoad() { const el = $('city-load'); if (el) el.hidden = true; }

/* #295 a build that fails used to leave an empty world and nothing else: the error went into a console the player never
   sees and the fault containment swallowed it. Every caught build failure now leaves a record (error, message, stack,
   city, when), shows one plain sentence with a retry, and keeps the last five for the next report. */
const BUILD_FAIL_KEY = 'lk.buildfail.v1';
function recordBuildFailure(err, city, where) {
  const rec = {
    at: new Date().toISOString(),
    city: city || (state && state.city) || null,
    where: where || 'build',
    message: String((err && err.message) || err || 'unknown').slice(0, 300),
    stack: String((err && err.stack) || '').slice(0, 1500),
    stage: state && state.stage,
    ua: (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent.slice(0, 120) : '',
  };
  try { window.__lkBuildFailures = ((window.__lkBuildFailures || []).concat([rec])).slice(-5); } catch (_) {}
  try { const prev = JSON.parse(localStorage.getItem(BUILD_FAIL_KEY) || '[]'); prev.push(rec); localStorage.setItem(BUILD_FAIL_KEY, JSON.stringify(prev.slice(-5))); } catch (_) {}
  try { console.error('city build failed', rec.city, rec.where, rec.message, rec.stack); } catch (_) {}
  return rec;
}
function showBuildFailure(rec) {
  const el = $('city-load'), msg = $('city-load-fail-msg'), box = $('city-load-fail');
  if (!el || !box) return;
  el.classList.add('is-failed');
  /* #295 a player never sees an error string: the sentence is fixed, the detail lives behind Copy details */
  /* #393 the screen must not look like the frozen one it replaced. The loop keeps running now, so the sentence says what
     Retry does rather than implying the page is dead. */
  if (msg) msg.textContent = 'Try again - Retry reloads this page - or copy the details and send them to us.';
  box.hidden = false;
  el.hidden = false;
  const line = $('city-load-text'); if (line) line.textContent = 'Could not open the city';
  const retry = $('city-load-retry');
  if (retry && !retry._wired) { retry._wired = 1; retry.onclick = () => { hideBuildFailure(); try { location.reload(); } catch (_) {} }; }
  const copy = $('city-load-copy');
  if (copy && !copy._wired) { copy._wired = 1; copy.onclick = async () => { try { await navigator.clipboard.writeText(JSON.stringify(window.__lkBuildFailures || [], null, 1)); pushToast('Details copied'); } catch (_) { refuse('Could not copy'); } }; }
}
function hideBuildFailure() {
  const el = $('city-load'), box = $('city-load-fail');
  if (el) el.classList.remove('is-failed');
  if (box) box.hidden = true;
}
function cityLoadPaint(force) {
  const now = performance.now();
  if (!force && now - cityLoadPaintedAt < 180) return null;
  cityLoadPaintedAt = now;
  if (typeof scheduler !== 'undefined' && scheduler.yield) return scheduler.yield();
  return new Promise(resolve => setTimeout(resolve, 0));
}
/* phase two: the landing city is built behind the card. The build stops before the tail, and the tap runs the tail, so a
   player reading the card is not waiting and the tap only reveals what is already there. */
let _prebuild = null;
/* #1510 THE SERVER OWNS THE CITY; localStorage IS ONLY A HINT ABOUT WHICH WORLD TO BUILD FIRST. It used to be the claim: the client
   read `lk.lastCity` and rendered that city, so a client that had travelled by any path the server did not take stayed wrong for ever -
   the HUD said Amsterdam while the server still held Mumbai and every ping came back refused with `at.city: mumbai`. A cache of a
   value the server owns is the same bug as writing it, with a delay. The join reply is the authority, so it is adopted on every join
   (the ordinary one and the recovery one) and a stored value that disagrees is overwritten rather than rendered. */
function adoptServerCity(city) {
  const id = city && CITY_DEFS[city] ? city : null;
  if (!id) return false;
  const changed = state.city !== id;
  state.city = id;
  try { localStorage.setItem('lk.lastCity', id); } catch {}
  return changed;
}
/* #1688 ?city= WAS A PARAMETER THAT DID NOTHING. A share link can carry a city, and a player who follows one landed wherever the
   server had them, with nothing said - a URL parameter that is silently ignored is the same defect as a column named for one thing
   and measuring another. It cannot be honoured by building that world directly: #1510 settled that the server owns the city, and a
   client that renders a city the server does not hold gets every ping refused. So the parameter is a REQUEST, and the page says so:
   the travel panel opens on the city that was asked for, which is the action that actually moves a player, and it says why.
   This function is the decision on its own so it can be tested without a page: which city the URL asks for, if any, given what the
   server says the player is in. */
function cityParamRequest(search, currentCity, defs) {
  let want = '';
  try { want = new URLSearchParams(search || '').get('city') || ''; } catch (e) { return ''; }
  if (!want || !defs || !defs[want]) return '';
  if (want === currentCity) return '';
  return want;
}
function honourCityParam() {
  if (_cityParamDone) return false;
  _cityParamDone = true;
  const want = cityParamRequest(typeof location !== 'undefined' ? location.search : '', state.city, CITY_DEFS);
  if (!want) return false;
  openTravelAt(want);
  pushToast('Tap Travel to go to ' + ((CITY_DEFS[want] || {}).name || want), 'travel', true);
  return true;
}
let _cityParamDone = false;
function landingCity() {
  try { const last = localStorage.getItem('lk.lastCity'); if (last && last !== 'kerala' && CITY_DEFS[last]) return last; } catch (e) { /* no saved city: the Hub */ }
  return 'elysiumhub';
}
function startPrebuild() {
  const id = landingCity();
  if (_prebuild && _prebuild.id === id) return _prebuild.p;
  if (state.city === id && !state._cityBusy && state._cityReveal) return Promise.resolve(true);
  const p = loadCity(id, { silent: true }).catch(() => false);
  _prebuild = { id, p };
  return p;
}
async function revealPrebuild(id) {
  /* #476 main, 1:19am: the stamp was set BEFORE the prebuild resolved, so it marked when the reveal started rather than when the
     world was on screen, and a tap landing during the prebuild was labelled input-late although the card had not yet shown the
     world. It is set after the await now, which is the moment the old comment already described. Any row written under the old
     stamp means "the tap came after the reveal began", which is a slightly earlier moment than the new one. */
  if (_prebuild && _prebuild.id === id) { let ok = false; try { ok = await _prebuild.p; } catch (e) { ok = false; } }
  try { window.__revealAt = Math.round(performance.now()); } catch (e) {} /* #400 where the reveal becomes visible */
  const pb = state._prebuilt;
  if (pb && pb.id === id && typeof pb.reveal === 'function') {
    state._prebuilt = null;
    window.__prebuildUsed = 1; window.__prebuildRevealAt = Math.round(performance.now());
    return pb.reveal();
  }
  window.__prebuildUsed = 0;
  return loadCity(id);
}
/* #368 the tap's own time, not the handler's. A tap that arrives while the city build is running is queued, so the
   handler runs late; recording the handler's clock would hide exactly the dead-button wait the prebuild was not allowed to
   ship. An event's timeStamp is on the performance timeline and is when the input was dispatched. A synthetic tap (a rig's
   .click(), or the boot script replaying an early join) is labelled, and the boot replay carries the player's real tap time
   that the inline script captured before the bundle existed. If there is no trustworthy timestamp the sample records null
   rather than substituting the handler's clock. */
function noteTap(ev) {
  const own = ev && typeof ev.timeStamp === 'number' && ev.timeStamp > 0 ? ev.timeStamp : null;
  const boot = typeof window.__bootTapAt === 'number' && window.__bootTapAt > 0 ? window.__bootTapAt : null;
  const synthetic = !!ev && ev.isTrusted === false;
  state._tapT = synthetic && boot ? boot : own;
  /* #474 a tap that lands after the card has already revealed is not the same measurement as the tap that reveals it: the world
     was on screen before the finger arrived, so tap-to-playable measures the player's pause rather than the load. Labelled
     'input-late' so the funnel can tell the two apart instead of calling both 'input'. */
  const revealed = typeof window.__revealAt === 'number' && window.__revealAt > 0;
  const late = !synthetic && own !== null && revealed && own > window.__revealAt;
  state._tapSource = state._tapT === null ? null : (synthetic ? (boot ? 'boot-replay' : 'synthetic') : (late ? 'input-late' : 'input'));
  /* #1424zb THE CARD'S OWN COST: how long from this tap until the browser could draw anything at all. A frame requested now runs
     after whatever the handler started has finished, so the wait it measures is the one the player feels - the card's shader work
     behind the join screen, not the city load that follows. Measured from the event's own timestamp, the same clock as
     performance.now, so a tap queued behind a busy thread is not recorded as a fast one. Kept per page load and sent with the
     load sample, because it is a property of the same moment. */
  /* #1462ae A TAP THAT LANDS WHILE THE CITY IS STILL LOADING is the tap that started play, and the mark was built before it (the
     load begins at page start, the finger arrives seconds later), so the mark carries no source and the sample built at the reveal
     is unsendable. Measured on the rig: mark built at 2.6 s, Play tapped at 9.0 s, reveal at 10.8 s, sample built with
     tapSource null. Adopting the tap here is what makes a first arrival's load storable, and it carries a real tap-to-playable,
     because the player tapped and then waited. */
  try {
    const m0 = state._cityLoadMark;
    if (m0 && m0.gen === cityLoadGen && !m0.tPlay && !m0.tapSource && state._tapSource) { m0.tapSource = state._tapSource; m0.tTap = state._tapT; }
  } catch (e) { /* measurement only */ }
  /* #1462ae THE COLD ARRIVAL'S LOAD SAMPLE. On a first visit the city load starts before anyone has tapped, so the mark carries
     no tap source, the sample is unsendable, and the server rejects it - which is why no first arrival has ever had a load_ms.
     The tap that lands after the reveal is exactly what 'input-late' names: the load time is real, tap-to-playable is not (the
     world was ready first), so the sample goes with the load and a null tap rather than with a figure that would be a lie. */
  try {
    if (state._tapSource === 'input-late') {
      const m = state._cityLoadMark;
      if (m && m.gen === cityLoadGen && m.tPlay && !m.tapSource) { m.tapSource = 'input-late'; m.tTap = null; }
      if (state._loadSample && !state._loadSampleUsable && m && state._loadSample.city === m.id) {
        state._loadSample = { city: state._loadSample.city, ms: state._loadSample.ms, tapMs: null, tapSource: 'input-late', split: state._loadSample.split || loadSplit() };
        state._loadSampleUsable = true;
        /* the unusable sample may already have been answered 'rejected' before this tap arrived, and a conclusive answer sets the
           same handled flag a stored sample sets; the upgraded sample has never been sent, so the flag goes with it */
        if (state._firstGot) state._firstGot.load = 0;
      }
    }
  } catch (e) { /* measurement only */ }
  const tapClock = state._tapT;
  if (tapClock !== null && typeof requestAnimationFrame === 'function') {
    try {
      requestAnimationFrame(function () {
        try {
          const d = Math.round(performance.now() - tapClock);
          if (Number.isFinite(d) && d >= 0 && d < 600000) state._cardTapMs = d;
        } catch (e) { /* measurement only */ }
      });
    } catch (e) { /* measurement only */ }
  }
  try { window.__bootTapAt = null; } catch (e) { /* a page without the boot script still records the tap */ }
  return state._tapT;
}
function loadCity(id, opts) {
  if (id === 'kerala') id = 'elysiumhub'; /* global pass 2 (Glaqz 8-Dec): the Kerala world is retired from play. Old links, saved last-city values and stored rows land at the neutral Hub; the 'kerala' id stays in the code and database untouched. */
  const gen = ++cityLoadGen;
  state._cityBusy = true;
  state._cityLoadMark = { id, t0: performance.now(), tPlay: 0, gen, tTap: state._tapT || null, tapSource: state._tapSource || null };
  /* #1668 the load's timeline starts here and not inside the builder: the city-data fetch and the paint before it are part of
     what the player waits for, and a split that began at the builder would hide exactly the network phase on a phone. The
     builder appends its beats to this same object, so every mark shares one clock and one origin. */
  try { window.__loadTimeline = { t0: Math.round(performance.now()), marks: [] }; } catch (e) { /* measurement only */ }
  state._tapT = null; state._tapSource = null; /* the tap belongs to one load */
  window.__cityLoadMark = state._cityLoadMark;
  const job = cityLoadTail.then(() => (gen === cityLoadGen ? loadCityBody(id, gen, opts) : false));
  cityLoadTail = job.then(() => {}, () => {});
  return job;
}
async function loadCityBody(id, gen, opts) {
  if (gen !== cityLoadGen) return false;
  const alive = () => gen === cityLoadGen;
  /* phase two: a silent load builds the city and stops before the tail. The tail is the part that touches the player, the
     stage and the server, so it is kept as a closure and run by the tap. */
  const silent = !!(opts && opts.silent);
 /* #1526 the city goal is gone with the counter behind it: nothing writes kept_days.cities, so this call could only ever have
    moved a local number the server would never agree with. The arrival still moves the player; it just does not count a goal. */
 clothingAction.hidden=true;
 document.body.classList.remove('lk-crossing-scene');
 closeGate();
 worldSnapshotStale=false;if(worldConnection)worldConnection.hidden=true;
  state._resetInput?.();
  if(!state._journeyGo)cancelJourney();
  closeRideSheets();
  document.querySelectorAll('#toasts [data-key="district-welcome"]').forEach(n=>n.remove()); //284 old district identity cannot follow a world change
  clearStageEffects();liveShow=null;liveShowT=0;liveShowSeq++;
  if(player && player.vkind)setVehicle(player,null,0); //272 release old vehicle before its world/park bays are torn down
  //249 a world load positions the camera afresh: no old shoulder offset belongs to the new world.
  cam._sideAmount=0;if(cam._sideOffset)cam._sideOffset.set(0,0,0);
  { const gl = document.querySelector('.lk-goal'); if (gl && firstCollected()) gl.style.display = ''; /* #297 the boot restore must not bring the city goal back before the first collect */ const hs = document.querySelector('.lk-hints span'); if (hs && state._protoHints) { hs.textContent = state._protoHints; state._protoHints = null; } } /* 175: restore host HUD texts the preview replaced */
  if (state._protoPres) { const pn = $('presence-num'); if (pn) { pn.textContent = state._protoPres.n; const dim = pn.parentElement && pn.parentElement.querySelector('.lk-pill-dim'); if (dim && state._protoPres.d) dim.textContent = state._protoPres.d; } state._protoPres = null; } // 170: restore the real presence pill
  if (!silent) showCityLoad('Opening ' + (CITY_DEFS[id] ? CITY_DEFS[id].name : 'this place'), 0.04);
  /* #395 these two awaits used to sit outside any catch, and loadCities rethrows when the city data chunk fails to arrive -
     the most likely real failure there is, a phone on a train. A throw here left the loader up, _cityBusy stuck true (so a
     second attempt did nothing at all) and no message: the worst state available. It is not the same case as a failed
     build, because the previous world has not been torn down yet - that happens once the data is here - so the recovery is
     to leave the player exactly where they were and say so, not to rebuild the Hub over a world they can still walk in. */
  try {
    await cityLoadPaint(true);
    await loadCities(); /* #205: the loading bar is already on screen, so the city data finishes arriving behind it rather than stalling the join with no feedback */
    /* #1668 the first boundary after the load's own start: everything before it is the data arriving, everything after it is
       the builder. Without this mark the split cannot tell a slow network from a slow build. */
    try { if (window.__loadTimeline && window.__loadTimeline.marks.length < 24) window.__loadTimeline.marks.push({ p: 'data', at: Math.round(performance.now()) }); } catch (e) { /* measurement only */ }
  } catch (err) {
    recordBuildFailure(err, id, 'loadCityData');
    state._cityBusy = false; state._cityReveal = 0;
    hideCityLoad();
    const here = worldData ? ((CITY_DEFS && CITY_DEFS[state.city] && CITY_DEFS[state.city].name) || 'the Hub') : null;
    refuse(here ? 'Could not reach that city. You are still in ' + here + '.'
      : 'Could not reach the city. Check your connection and try again.', null);
    return false;
  }
  if (!alive()) return false;
  if (!silent) showCityLoad('Opening ' + (CITY_DEFS[id] ? CITY_DEFS[id].name : 'this place'), 0.12); /* now the real city name, once the data is here */
  if (!alive()) return false;
  if (worldData && worldData.group) { scene.remove(worldData.group); disposeVehicleModel(worldData.group); }
  for (const p of pickups) { scene.remove(p.model); disposeVehicleModel(p.model); p.label.el.remove(); }
  pickups.length = 0;
  for (const b of balls) { scene.remove(b.mesh); disposeVehicleModel(b.mesh); } balls = []; // 118v
  for (const R of remotes.values()) { if (R.veh) { scene.remove(R.veh); disposeVehicleModel(R.veh); } scene.remove(R.group); disposeModel(R.group); R.tag.el.remove(); }
  remotes.clear();
  const prevCity = state.city;
  if(prevCity&&prevCity!==id&&V.joining&&!V.on)voiceLeave();
  state.city = id; state.districtIdx = -1; state._round = undefined;
  /* #523 the brand pill is set here, with the city id, and not at the end of the load. It used to be written in the tail, so
     for the whole city build the pill still named the city the player had left - measured on a throttled arrival into
     Auckland, it read "X Layer Hub" for about a second after the world was Auckland. Same phase boundary as the rest of
     tonight: a consumer reading a value from before the thing it belongs to was ready. */
  { const _b = $('brand-city'); if (_b) _b.textContent = brandCityName(id); if (_b) syncDistrictTag(); /* #525 the tag is re-synced in the same step: it hides only when its words equal the brand's, so a brand naming the new city beside a tag holding the old one left the duplicate up */ }
  if (id !== 'kerala') { cam.pitch = restingPitch(); /* #1583j one definition, so a load and a centre cannot disagree */ cam.dist = restingDistance(baseFov()); window.__camRest = restingDistanceInfo(baseFov()); /* #481 the resting distance is solved for the field of view the camera will actually use: 55 on a desktop, 72 on a narrow phone. It was solved at a fixed 55 and the report was published for camera.fov, so on a phone the avatar sat at 0.14 of frame height against a target of 0.19 while __camRest said 0.19 */ /* #462 every city takes the same solve now: the framing table's 18 to 24 m was a distance a street cannot deliver, and the clamp was pulling it to 3.41 in Lima */ /* #445 the hub's first frame is the shop window: the resting distance is solved from the viewport so the avatar covers about 30% of the frame height on a phone and 19% on a desktop, instead of a constant that read as a bust on both */ /* #301 first-frame framing: the hub spawn showed mostly bare plaza (bottom 40% of the phone frame) with the avatar high and small; closer and less downward puts the plaza and the city ahead in that space */ /* #181 lower, farther spawn camera: less asphalt, whole landmark in frame (hub unchanged) */ const SF = SPAWN_FRAMING[id]; if (SF !== undefined) cam.pitch = SF; /* #462 the pitch stays per city; the distance is solved, not tabled */ /* #23: tall landmarks 36 m ahead were cropped at the top of the 390x844 spawn view; a lower, farther camera fits them. Spawn only, wheel/drag unchanged. */ } //614 mobile starts closer too; wheel/drag remain available
  if (state.taxi) cancelTaxi();
  if (player && player.pk) setVehicle(player, null, 0);
  clearParked();
  const _kids = new Set(scene.children);
  /* Dec 14: the previous world stays readable for the whole build AND for a failed one. The frame loop reads
     worldData.colliders and worldData.groundY every frame, so nulling it here stopped the loop dead - a city that failed to
     build left the player on a frozen page behind the retry button. The old group is already off the scene, so a stale
     world is a harmless read source until the new one replaces it. */
  let earlyHandedOff = false; /* #288 once the player is walking, the tail of the build must not put the loader back up */
  const pace = (done, text) => { if (!alive()) throw cityLoadStop(); if (!earlyHandedOff && !silent) showCityLoad(text, done); return earlyHandedOff ? Promise.resolve() : cityLoadPaint(false); };
  try {
    /* #289 the city hands back a core the moment the world can be stood in, so the player walks while the last of the
       build finishes. ?noearly=1 is the kill switch. */
    const early = silent ? undefined : !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('noearly') === '1')
      ? async (prov) => { try { if (prov) { worldData = prov; { const sp0 = firstRunSpawn(prov.spawn ? prov.spawn.x : 0, prov.spawn ? prov.spawn.z : 10); spawnPlayer(sp0[0], sp0[1]); state._spawnFrom = { x: sp0[0], z: sp0[1] }; /* #454 remembered so the probed spawn can correct it after the merge */ }
          /* #288 the three things the rest of the load would have done before play: close the travel panel (an open panel
             refuses movement), and dress the sky, fog and sun for the destination instead of the city the player left. */
          try { if (state.panel && state.panel !== 'none') setPanel('none'); } catch (_) {}
          if (!state.monsoon) { try { scene.background.set(prov.sky || DUSK_SKY); scene.fog.color.set(prov.fog || DUSK_FOG); } catch (_) {} }
          try { sun.color.set(prov.sun ? prov.sun[0] : '#ffc98f'); sun.intensity = state.monsoon ? .8 : (prov.sun ? prov.sun[1] : 1.72); } catch (_) {}
          /* #290 the camera eases toward its framing every frame, so at the handoff it is still where the loader left it
             (25 m behind and low on the hub) and the first frames are shot from there: near items fill the corners.
             Run the same update a few times with a coarse step so the first playable frame is the intended view. */
          try { for (let i = 0; i < 8; i++) updateCamera(0.4); } catch (_) {}
        } earlyHandedOff = true; hideCityLoad(); state._cityBusy = false; state._cityReveal = 0; window.__earlyPlayAt = Math.round(performance.now()); setStage('play'); } catch (e) { window.__earlyErr = String(e).slice(0, 120); recordBuildFailure(e, id, 'early-handoff'); } } : null;
    const built = id === 'kerala' ? buildWorld(scene) : await buildCity(scene, id, pace, early);
    if (!alive()) throw cityLoadStop();
    worldData = applyDuskGrade(built);     pruneSmallShadowCasters(scene); /* #130: tiny props stop paying the sun shadow pass */
    /* #467 order: the probed spawn first, then the push-out. Reviewer, 10:27pm on #449: if the player is inside a collider at
       the provisional spawn, the push can move him more than the 0.8 m the spawn correction tests, so the correction then
       skips and he stays at the pushed point instead of the spawn the probe chose. Both are free points, so this is cosmetic,
       but the order was backwards: correct the spawn, then push out of whatever the correction landed in. */
    /* #454 the early hand-off spawns the player from the descriptor the builder can make before the merge, and the probe that
       decides the real spawn can only run after it. So if he has not moved from where he was put down, put him where the probe
       chose: measured live, Lima's descriptor said (-6.4, 10) while the player stood at (6.4, 10), on the side the probe had
       just rejected for a lamp post. */
    try {
      const sp = built && built.spawn, from = state._spawnFrom;
      if (sp && from && player && Math.hypot(player.x - from.x, player.z - from.z) < .8 && Math.hypot(sp.x - from.x, sp.z - from.z) > .05) {
        spawnPlayer(sp.x, sp.z); state._spawnFrom = { x: sp.x, z: sp.z };
        window.__spawnMoved = { from: [from.x, from.z], to: [sp.x, sp.z] };
      }
    } catch (e) { window.__spawnMoveErr = String((e && e.message) || e).slice(0, 120); }
    /* #460 the post-build reconcile, as one rule rather than a case per feature: after the full world lands, if the player is
       inside any collider in the FULL list, push him to the nearest free point and record it. The early hand-off starts play
       while the side streets, the road gate, the clothing venue, the fountain, the bandstand, the monument and generated parked
       vehicles are still to come, and every one of them adds a collider - so a player who took a few steps during that window
       could be standing inside one and the 0.8 m spawn correction would never touch him. */
    try {
      const cols = (worldData && Array.isArray(worldData.colliders)) ? worldData.colliders : [];
      const inside = (x, z) => cols.some(c => c && !c.off && (c.hw !== undefined
        ? Math.abs(x - c.x) < c.hw + .55 && Math.abs(z - c.z) < c.hd + .55
        : (typeof c.r === 'number' && Math.hypot(x - c.x, z - c.z) < c.r + .55)));
      if (player && inside(player.x, player.z)) {
        let done = false;
        for (let rad = .8; rad <= 12 && !done; rad += .8) {
          for (let i = 0; i < 24 && !done; i++) {
            const a = i * Math.PI / 12, x = player.x + Math.sin(a) * rad, z = player.z + Math.cos(a) * rad;
            if (!inside(x, z)) { window.__pushedOut = { from: [+player.x.toFixed(2), +player.z.toFixed(2)], to: [+x.toFixed(2), +z.toFixed(2)], rad: +rad.toFixed(1) }; spawnPlayer(x, z); done = true; }
          }
        }
        if (!done) window.__pushedOut = { from: [+player.x.toFixed(2), +player.z.toFixed(2)], to: null, rad: null };
      }
    } catch (e) { window.__pushOutErr = String((e && e.message) || e).slice(0, 120); }
    mountLibraryArt(worldData, id);
    try { state._matMerged = dedupeMaterials(built && built.group ? built.group : scene); } catch (e) {} /* #285 identical materials become one instance */
  }
  catch (err) { if (earlyHandedOff) { earlyHandedOff = false; state._cityBusy = true; } /* #288 the early handoff cleared the guard; a city that fails after it must hand the guard and the loader back before the Hub fallback loads */
    /* #295 the failure is recorded before anything is repaired, so the record survives the fallback */
    const _fail = recordBuildFailure(err, id, 'loadCityBody');
    /* fault containment: a broken city builder must not leave an empty scene. Drop whatever it half-added, then fall back to the Hub (or rethrow if the Hub itself fails) */
    for (const c of [...scene.children]) if (!_kids.has(c)) { scene.remove(c); disposeVehicleModel(c); }
    /* the previous world stays: the frame loop reads it, and a failed build must not freeze the page (Dec 14) */
    if (err && err.cityLoadStop) return false;
    console.error('city build failed', id, err);
    if (id === 'elysiumhub' || id === 'kerala') { state._cityBusy = false; state._cityReveal = 0; showBuildFailure(_fail); throw err; /* #295 the screen stays up with a retry rather than an empty world */ }
    refuse('That city could not load. Taking you to the Hub.', null);
    return loadCityBody('elysiumhub', gen);
  }
  if (!alive()) return false;
  const revealFn = () => {
  if (!alive()) return false;
  if (!state.monsoon) { scene.background.set(worldData.sky || DUSK_SKY); scene.fog.color.set(worldData.fog || DUSK_FOG); }
  sun.color.set(worldData.sun ? worldData.sun[0] : '#ffc98f'); sun.intensity = state.monsoon ? .8 : (worldData.sun ? worldData.sun[1] : 1.72); // per-city climate tint (design inspiration), monsoon override preserved
  if (id === 'kerala') {
    const zc = districtZone(state.account && state.account.district >= 0 ? state.account.district : 3).zc;
    spawnPlayer(-20, zc + 8); parkAirportAircraft(); /* #291 the server's slots are the only items */ // Dec 3 (Main 1:07): kerala skips street parking but its four airports still get their aircraft
  } else {
    { const sp = firstRunSpawn(worldData.spawn.x, worldData.spawn.z); if (!earlyHandedOff) spawnPlayer(sp[0], sp[1]); /* #288 a player who already walked during the tail keeps where they are */ } buildParked(); /* #291 near-spawn items are server slots now, not local ones */ buildBalls(); buildWaves(); /* 118v, 118x; #249 first-run spawn */
  }
  state._cityGen = (state._cityGen || 0) + 1; state._pickupsReady = false; // generation guard: responses from before this load must not touch this city
  resetBoatWake(); // #16: no stale foam at the old city's water
  resetDustPuffs(); // #76: no dust left at the previous city's ground
  state._pingAckGen = (state.account && state.account.token) ? -1 : state._cityGen; // logged-in: collects gate on the arrival ping ack; logged-out: nothing to ack
  state._collectHoldUntil = Date.now() + 1500; // UX-only: no instant auto-collect at the spawn point after travel
  syncPickups();
  /* #1569 THE CARD VISITOR LANDS FACING THE LANDMARK, and only the card visitor. Measured on the arrival rig: with the default
     yaw of pi the landmark projects to x=45 of 412 - 78% of the way to the left margin - in every city, because the spawn offset
     and the initial yaw are the same geometry everywhere. In view is in view, so the landmark was never missing from the frame;
     it was jammed against the edge of it, on the one screen a shared card is asking a stranger to look at. The camera turns to
     the landmark's own bearing so it lands on the horizontal centre of the visible area above the arrival card.
     ONCE, on the landing the card produced: a visitor who then crosses to another city arrives the way anyone does, and a player
     who came from nowhere in particular never runs this at all. The pose is snapped below, in the same step, so the first frame
     is the turned one rather than the sweep into it (#529). */
  if (_cardRef && !state._cardAimed && worldData && worldData.landmarkBase && player) {
    state._cardAimed = true;
    /* #1572 THE SPAWN'S OWN FURNITURE STOOD IN THE SHOT. Turning the camera onto the landmark exposed what the default yaw had
       its back to: a 4x2 m sign six metres from the camera, in the same place relative to every spawn, covering the avatar's
       body in tokyo, amsterdam and paris. Measured on the rig before this: rect 194..766 of 824 wide, 497..793 of 915 high, in
       all three cities. So the card visitor takes one step to the side before the camera settles - 3.4 m along the perpendicular
       - which slides that sign out to the right edge and moves the landmark's bearing by under four degrees. The landmark does
       not move and nobody else's arrival changes: this is inside the card branch, once per session.
       THE PERPENDICULAR IS FIXED, NOT CHOSEN. It works because that sign sits in the same place relative to every spawn, which was
       measured in three cities - a measurement, not a geometry. A city whose spawn differs will move the player toward the sign
       rather than away from it; the `nearby` rig surface is how that would be found, not an assumption. */
    const bxr = worldData.landmarkBase.x - player.x, bzr = worldData.landmarkBase.z - player.z;
    const bl = Math.hypot(bxr, bzr) || 1;
    player.x += (bzr / bl) * 3.4; player.z -= (bxr / bl) * 3.4;
    player.group.position.set(player.x, worldData.groundY(player.x, player.z), player.z);
    cam.target.set(player.x, worldData.groundY(player.x, player.z) + 1.55, player.z);
    cam.yaw = bearingTo(worldData.landmarkBase.x, worldData.landmarkBase.z);
  }
  { const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    camera.position.set(cam.target.x - Math.sin(cam.yaw) * cp * cam.dist, cam.target.y + sp * cam.dist, cam.target.z - Math.cos(cam.yaw) * cp * cam.dist); camera.lookAt(cam.target); }
  hideBuildFailure(); /* #295 a good load clears the previous failure */
  state._trav = null; if (id !== 'kerala' && LANDMARK_NAMES[id]) spawnTraveler(id);
  $('brand-city').textContent = brandCityName(id); syncDistrictTag(); /* phones: the long district title pushed the pts pill to a second row, show only the district */
  if (!alive()) return false;
  state._cityBusy = false; // spawn is in place, so the arrival ping may publish this city
  ping(); pollWorld();
  state._cityReveal = gen;
  return true;
  };
  if (silent) { /* built and not shown: the tap runs the tail */ state._prebuilt = { id, gen, reveal: revealFn }; state._cityBusy = false; return true; }
  return revealFn();
}
const PLACE_LL = { elysiumhub: [0, 0] /* symbolic: the Hub is not a real place, pinned at 0,0 on the map */, kerala: [10.5, 76.3], mumbai: [19.08, 72.88], delhi: [28.61, 77.21], dubai: [25.2, 55.27], london: [51.51, -0.13], paris: [48.86, 2.35], newyork: [40.71, -74.01], tokyo: [35.68, 139.69], sydney: [-33.87, 151.21], rio: [-22.91, -43.17], cairo: [30.04, 31.24], capetown: [-33.92, 18.42], singapore: [1.35, 103.82], istanbul: [41.01, 28.98], rome: [41.9, 12.5], berlin: [52.52, 13.4], moscow: [55.75, 37.62], beijing: [39.9, 116.4], seoul: [37.57, 126.98], bangkok: [13.76, 100.5], hongkong: [22.32, 114.17], losangeles: [34.05, -118.24], mexicocity: [19.43, -99.13], buenosaires: [-34.6, -58.38], toronto: [43.65, -79.38], madrid: [40.4169, -3.7033], lisbon: [38.72528, -9.15], amsterdam: [52.37278, 4.89361], marrakesh: [31.63, -8.00889], lima: [-12.06, -77.0375], bogota: [4.711, -74.072], bogotadowntown: [4.59796, -74.07524], lagosisland: [6.4508, 3.3902], /* Update 123: district pin at the SOURCED Primatial Cathedral coordinate (MediaWiki API) - the real district position, explicit on the map */ /* pin coordinate sourced 29 Oct 2026: 4.7110 N, 74.0720 W (30yearweather.com/bogota; corroborated worldcitiesencyclopedia.com/city/bogota-colombia) */ auckland: [-36.8485, 174.7633], lagos: [6.455, 3.394], stockholm: [59.3294, 18.0687], kualalumpur: [3.14778, 101.69528], /* pin coordinate sourced 29 Oct 2026: 3.14778 N, 101.69528 E (en.wikipedia.org/wiki/Kuala_Lumpur; corroborated geodatos.net/en/coordinates/malaysia/kuala-lumpur 3.1412 N, 101.68653 E) */ /* pin coordinate sourced 29 Oct 2026: 59.32938 N, 18.06871 E (geonames.org/2673730/stockholm; corroborated en.wikipedia.org/wiki/Stockholm 59.32944 N, 18.06861 E) */ /* pin coordinate sourced 29 Oct 2026: 6.45407 N, 3.39467 E (geodatos.net/en/coordinates/nigeria/lagos; corroborated en.wikipedia.org/wiki/Lagos 6.45611 N, 3.39361 E; coordmap.com's 6.5244 N disagrees, not used) */ /* pin coordinate sourced 29 Oct 2026: 36.8485 S, 174.7633 E (longitude-latitude-maps.com/city/153_8,Auckland,Auckland,New+Zealand; corroborated en.wikipedia.org/wiki/Auckland 36.8492 S, 174.7653 E) */ nairobi: [-1.28639, 36.81722], jakarta: [-6.18, 106.83], athens: [37.98, 23.73] };
/* #1510 ONE PLACE OWNS THE CITY WRITE. `POST /api/travel` issues a single-use token whose journey the server times from the distance
   between the two cities; the ping carrying it is the only request that changes the city. This waits that long - showing the minutes
   the server gave, not a number of our own - and retries the arrival ping if the clock between two machines disagreed. A refusal is
   the server's sentence, shown as it wrote it. */
let journeyRefusal = '';
async function beginJourney(to, name) {
  const acc = (typeof state !== 'undefined' && state.account) || (typeof loadAccount === 'function' ? loadAccount() : null);
  if (!acc || !acc.playerId || !acc.token) { refuse('Sign in to travel.'); return false; }
  /* #1585 THE REASON OUTLIVES THE PANEL. say() writes into the travel panel when it is open, which was fine while the panel stayed
     open - but a refused journey closes it (enterPlace's setPanel('none')), and the sentence went with it: the player tapped a
     city, the panel closed, and nothing on screen ever said why. The last thing said is kept so enterPlace can put it in the one
     text slot after the panel is gone. */
  journeyRefusal = '';
  const say = (msg) => { const line = spoken(msg); journeyRefusal = line; const tr = $('travel-results'); if (tr && tr.offsetParent !== null) tr.textContent = line; else refuse(line); };
  const post = async (path, body) => {
    try {
      const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + acc.token }, body: JSON.stringify(body) });
      return { status: r.status, body: await r.json().catch(() => ({})) };
    } catch { return { status: 0, body: {} }; }
  };
  const booked = await post('/api/travel', { playerId: acc.playerId, to });
  if (!booked.body || !booked.body.token) { say((booked.body && booked.body.error) || 'You cannot travel there right now.'); return false; }
  const token = booked.body.token;
  const place = name || to;
  let wait = Math.max(0, Number(booked.body.journeySeconds) || 0);
  for (let attempt = 0; attempt < 3; attempt++) {
    if (wait > 0) { say('On your way to ' + place + ' · ' + Math.max(1, Math.ceil(wait / 60)) + ' min'); await new Promise((res) => setTimeout(res, wait * 1000 + 600)); }
    state._journeyPing = true;
    const arrived = await post('/api/players/' + acc.playerId + '/ping', { tz: -new Date().getTimezoneOffset(), x: 0, z: 0, city: to, travel: token }).finally(() => { state._journeyPing = false; });
    if (arrived.status === 0) { say('Could not reach ' + place + '. You are still where you were.'); return false; }
    if (arrived.body && arrived.body.positionAccepted !== false) return true;
    wait = Math.max(0, Number(arrived.body && arrived.body.stillTravelling) || 0);
    if (!wait) { say('The journey could not be completed. You are still where you were.'); return false; }
  }
  say('The journey did not complete. You are still where you were.');
  return false;
}

async function enterPlace(id, name) {
  /* #1369 #135 made this refused tap say why, but it said it only inside the travel panel. enterPlace is also called from an
     invite link and from a crossing, where that panel is not on screen, so the player tapped and nothing happened at all - the
     silent refusal the rest of tonight was about, hiding in the one place that writes a sentence instead of a toast. */
  if (state.journey && !state._journeyGo) { const tr = document.getElementById('travel-results'); if (tr) tr.textContent = 'A trip is in progress. Finish or cancel it first.'; if (!tr || tr.offsetParent === null) refuse('A trip is in progress. Finish or cancel it first.'); return false; } /* #135: a refused tap now says why instead of doing nothing */
  if (id !== state.city) {
    /* #1510 THE CITY IS THE SERVER'S TO CHANGE, AND THIS PANEL USED TO CHANGE IT ALONE. Tapping a place switched the world locally
       and told the server nothing; since the ping began refusing a city change without a token (#1508) that left the player frozen
       server-side - every ping refused, `at` still naming the city they left, no distance, no goals, collects refused with
       wrong-city - while the world looked fine. Reproduced on the live build at 19:00 on 29 Dec. The journey is the server's: ask
       for a token, wait the wait it gives, send the ping that carries it, and only load the city when that ping was accepted. */
    const ok = await beginJourney(id, name);
    if (!ok) { setPanel('none'); if (journeyRefusal) refuse(journeyRefusal); return false; } /* #1585 the refusal speaks after the panel is gone */
    const okLoad = await loadCity(id);
    if (!okLoad || state.city !== id) { setPanel('none'); refuse('Could not open ' + (name || placeName(id)) + '. You are still in ' + (placeName(state.city) || 'the same place') + '.'); return false; }
    chime([392, 523, 659], .35); /* #389 no "Welcome to X" toast: the brand bar and the card header already say where you are, and it was the third copy of the same fact */
  }
  try { localStorage.setItem('lk.lastCity', id); } catch {}
  try { const rc = JSON.parse(localStorage.getItem('vagro.pref.recent') || '[]').filter(x => x !== id && x !== 'elysiumhub'); if (id !== 'elysiumhub') rc.unshift(id); localStorage.setItem('vagro.pref.recent', JSON.stringify(rc.slice(0, 4))); } catch {}
  setPanel('none');
  return true;
}

/* ---------- airports and ferries (free, in-game, no booking) ---------- */
const PLANE_SVG = '<svg viewBox="0 0 120 56"><ellipse cx="58" cy="30" rx="48" ry="8" fill="#f4f1e6"/><path d="M104 30 L118 22 L112 31 Z" fill="#f4f1e6"/><path d="M12 30 L2 14 L16 22 Z" fill="#e8452c"/><path d="M50 30 L72 6 L80 6 L68 30 Z" fill="#e8452c"/><path d="M50 32 L72 52 L80 52 L68 32 Z" fill="#c93a24"/><g fill="#2a4a66"><rect x="30" y="26" width="4" height="4"/><rect x="38" y="26" width="4" height="4"/><rect x="92" y="26" width="6" height="4"/></g></svg>';
const SHIP_SVG = '<svg viewBox="0 0 120 56"><path d="M4 34 H116 L102 50 H20 Z" fill="#1f4f7a"/><rect x="26" y="22" width="62" height="12" fill="#f2f0e6"/><rect x="34" y="12" width="36" height="10" fill="#f2f0e6"/><rect x="62" y="4" width="8" height="8" fill="#e8b923"/><g fill="#2a4a66"><rect x="30" y="25" width="6" height="4"/><rect x="42" y="25" width="6" height="4"/><rect x="54" y="25" width="6" height="4"/><rect x="66" y="25" width="6" height="4"/><rect x="40" y="15" width="6" height="4"/><rect x="52" y="15" width="6" height="4"/></g><path d="M0 52 Q15 46 30 52 T60 52 T90 52 T120 52" stroke="#bfe4f0" stroke-width="3" fill="none"/></svg>';
const CAR_SVG = '<svg viewBox="0 0 120 56"><path d="M14 38 L22 22 H84 L100 38 Z" fill="#e8452c"/><rect x="8" y="36" width="104" height="10" rx="4" fill="#c93a24"/><rect x="30" y="25" width="22" height="10" fill="#bfe4f0"/><rect x="58" y="25" width="22" height="10" fill="#bfe4f0"/><circle cx="30" cy="47" r="7" fill="#22282e"/><circle cx="30" cy="47" r="3" fill="#8a929a"/><circle cx="90" cy="47" r="7" fill="#22282e"/><circle cx="90" cy="47" r="3" fill="#8a929a"/></svg>';
const ROAD_LINKS = { // land-corridor network (Main 11:17 'all cities that are connected in lands'): direct highway links only where the real world has a land/causeway/bridge route; overseas pairs stay air/sea. Hub is the symbolic home, linked as the entry point.
  elysiumhub: ['mumbai', 'dubai'], mumbai: ['elysiumhub', 'delhi'], delhi: ['mumbai', 'bangkok'], bangkok: ['delhi', 'kualalumpur'], kualalumpur: ['bangkok', 'singapore'], singapore: ['kualalumpur'], dubai: ['elysiumhub'],
  paris: ['london', 'amsterdam', 'madrid', 'rome'], london: ['paris'], amsterdam: ['paris', 'berlin'], berlin: ['amsterdam', 'moscow'], moscow: ['berlin'],
  madrid: ['paris', 'lisbon'], lisbon: ['madrid'], rome: ['paris'], athens: ['istanbul'], istanbul: ['athens'],
  cairo: ['nairobi'], nairobi: ['cairo', 'lagos', 'capetown'], lagos: ['nairobi', 'lagosisland'], lagosisland: ['lagos'], capetown: ['nairobi'],
  toronto: ['newyork'], newyork: ['toronto', 'losangeles'], losangeles: ['newyork', 'mexicocity'], mexicocity: ['losangeles'],
  bogota: ['bogotadowntown', 'lima'], bogotadowntown: ['bogota'], lima: ['bogota', 'buenosaires'], buenosaires: ['lima', 'rio'], rio: ['buenosaires'],
  kerala: ['mumbai'] };
// Americas batch: Toronto-New York-LA-Mexico City follows the real interstate/Pacific corridor; Bogota-Downtown is the city-district road; Bogota-Lima-Buenos Aires-Rio follows the Pan-American/Mercosur corridors. NO North<->South America link: the Darien gap has no road, and no island links (tokyo, sydney, auckland, jakarta stay air/sea).
// Africa batch: Lagos-Lagos Island is the real bridge; Lagos-Nairobi follows the Lagos-Mombasa corridor; Cairo-Nairobi-Cape Town is the Cape to Cairo highway. Marrakesh has no open land route to any other listed city (Morocco-Algeria border is closed) and stays air/sea.
// Europe batch: london via the Channel Tunnel, the rest are real overland borders. Stockholm has no land route to any other listed city (Baltic in the way) and stays air/sea; Athens<->Istanbul is the real Greece-Turkey border drive.
const placeName = id => id === 'kerala' ? 'Kerala' : (CITY_DEFS[id] ? CITY_DEFS[id].name : id);
const isCoastal = id => id === 'kerala' || !!(CITY_DEFS[id] && CITY_DEFS[id].water);
function nearGate() {
  if (!player || !worldData || player.vkind || state.taxi || state.journey || state.transit) return null; // 150
  for (const [k, g] of [...(worldData.airports || (worldData.airport ? [worldData.airport] : [])).map(a => ['air', a]), ['sea', worldData.ferry], ['road', worldData.roadGate]]) if (g && Math.hypot(player.x - g.x, player.z - g.z) < g.r) { state._gateHere = g; return k; }
  return null;
}
function updateGate() {
  const b = $('btn-gate'); if (!b) return;
  if (state.transit) { b.style.display = ''; b.textContent = 'Turn back'; return; } // 150
  const k = nearGate();
  if (k !== state._gate) { state._gate = k; }
  if (!k) { b.style.display = 'none'; return; }
  b.style.display = ''; b.textContent = k === 'air' ? 'Fly somewhere' : k === 'road' ? 'Drive somewhere' : 'Take the ferry';
  b.setAttribute('aria-label', b.textContent); // #202: the spoken name follows the visible words (it used to stay "Travel from here")
}
function closeGate(){ if(!$('panel-gate').hidden){ try { sfxPanel(false); } catch (e) {} } $('panel-gate').hidden=true;document.body.classList.remove('lk-gate-open');state._resetInput?.();}
function openGate(kind) {
  try { sfxPanel(true); } catch (e) {} /* #198 batch 11: the gate is how a player leaves a city and it opened silently */
  closeRideSheets();state._resetInput?.();
  const sourceWorld=worldData,sourceCity=state.city,sourceGen=state._cityGen,sourceAccount=state.account?.playerId;
  const current=()=>worldData===sourceWorld&&state.city===sourceCity&&state._cityGen===sourceGen&&state.account?.playerId===sourceAccount&&!$('panel-gate').hidden;
  const list = $('gate-list'); list.innerHTML = '';
  $('gate-eyebrow').textContent = kind === 'air' ? 'AIRPORT' : kind === 'road' ? 'HIGHWAY' : 'FERRY';
  $('gate-title').textContent = kind === 'air' ? 'Where to?' : kind === 'road' ? 'Where to by road?' : 'Where to by sea?';
  $('gate-sub').textContent = (kind === 'air' ? 'Short flight, about six seconds.' : kind === 'road' ? 'A real drive through changing country - meadows, hills and a mountain pass. Pilot it myself recommended.' : 'A slower sailing, about ten seconds. Ferries run between coastal places only.') + ' Free, in-game only. No tickets or booking.';
  // Kerala has four international airports (Kannur, Kozhikode, Kochi, Thiruvananthapuram); each is its own destination
  const KAP = [['Kannur', 'CNN'], ['Kozhikode', 'CCJ'], ['Kochi', 'COK'], ['Thiruvananthapuram', 'TRV']];
  const here = state._gateHere;
  const dests = [];
  if (kind === 'road') { for (const id of (ROAD_LINKS[state.city] || [])) dests.push([id, 0, placeName(id), 'Highway gate']); }
  for (const id of kind === 'road' ? [] : Object.keys(CITY_DEFS)) {
    if (kind === 'sea') { if (id !== state.city && isCoastal(id)) dests.push([id, 0, placeName(id), 'Ferry dock']); continue; }
    if (id === 'kerala') KAP.forEach(([n, c], i) => { const wa = state.city === 'kerala' && worldData.airports && worldData.airports[i]; if (wa && here && wa.x === here.x && wa.z === here.z) return; dests.push([id, i, 'Kerala: ' + n, 'Airport ' + c]); });
    else if (id !== state.city) { const ap = CITY_AIRPORTS[id]; dests.push([id, 0, placeName(id), ap ? ap.code + ' \u00b7 ' + ap.name : 'Airport']); }
  }
  dests.sort((a, b) => a[2].localeCompare(b[2]));
  if (!isCoastal(state.city) && kind === 'sea') { list.innerHTML = '<li class="lk-sub">No ferry from here.</li>'; }
  if (kind === 'road' && !dests.length) { list.innerHTML = '<li class="lk-sub">No road link from here yet.</li>'; }
  for (const [id, ai, label, sub] of dests) {
    const li = document.createElement('li'), b = document.createElement('button'); b.className = 'lk-city';
    const when = cityTimeMarkup(id);
    b.innerHTML = '<strong>' + esc(label) + (when ? ' ' + when : '') + '</strong><span>' + esc(sub) + '</span>';
    li.dataset.search = (label + ' ' + sub).toLocaleLowerCase();
    b.onclick = () => { if(!current())return;const pi = $('gate-pilot'); if (pi && pi.checked) startCrossing(kind, id, ai, label); else startJourney(kind, id, ai, label); }; li.appendChild(b); list.appendChild(li); // 150: pilot-it-myself toggle
  }
  let filter=$('gate-search'),results=$('gate-results');
  if(!filter){filter=document.createElement('input');filter.id='gate-search';filter.type='search';filter.className='lk-taxisearch';results=document.createElement('p');results.id='gate-results';results.className='lk-sub';results.setAttribute('role','status');list.before(filter,results);}
  filter.setAttribute('aria-label', kind==='air'?'Search flight destinations':kind==='road'?'Search road destinations':'Search ferry destinations'); // #202: the road gate was announced as a flight search
  filter.placeholder=kind==='air'?'Search destination or airport code':kind==='road'?'Search road destination':'Search ferry destination';filter.value='';
  const filterStops=()=>{const query=filter.value.trim().toLocaleLowerCase(),stops=[...list.children].filter(li=>li.querySelector('button'));let shown=0;for(const li of stops){const hay=(li.dataset.search||li.textContent).toLocaleLowerCase();const match=!query||hay.includes(query);li.hidden=!match;if(match)shown++;}results.textContent=shown?'Showing '+shown+' of '+stops.length+' destinations.':'No destinations match. Try another name'+(kind==='air'?' or airport code':'')+'.';};
  filter.oninput=filterStops;filterStops();
  $('panel-gate').hidden = false;document.body.classList.add('lk-gate-open');
  startCityTimes();
  queueMicrotask(() => { if (!$('panel-gate').hidden && !$('panel-gate').contains(document.activeElement)) focusDialog($('panel-gate')); });
  if (state.account && state.account.token) api('/players/' + state.account.playerId + '/events').then(d => {
    if(!current())return;const mine = d.mine || [];
    if (mine.length) { const w = document.createElement('li'); w.className = 'lk-sub'; w.textContent = 'You are hosting a show in ' + placeName(mine[0].city) + '. If you are away from that city for more than 3 minutes it ends.'; list.prepend(w); }
  }).catch(() => {});
}
let journeyVersion=0,journeyCancel=null;
function cancelJourney(){journeyVersion++;if(journeyCancel){journeyCancel();journeyCancel=null;}state.journey=false;$('journey').hidden=true;}
function startJourney(kind, dest, apIdx, label) {
  if (state.journey || state.transit || nearGate()!==kind) return; state.journey = true; // 150
  $('panel-gate').hidden = true; setPanel('none'); closeRideSheets();
  const j = $('journey'), secs = kind === 'air' ? 6 : kind === 'road' ? 12 : 10, deadline = Date.now() + secs * 1000;
  j.classList.toggle('sea', kind === 'sea'); j.style.setProperty('--jt', secs + 's');
  $('j-vehicle').innerHTML = kind === 'air' ? PLANE_SVG : kind === 'road' ? CAR_SVG : SHIP_SVG; $('j-vehicle').style.animation = 'none'; void $('j-vehicle').offsetWidth; $('j-vehicle').style.animation = '';
  $('j-text').textContent = (kind === 'air' ? 'Flying to ' : kind === 'road' ? 'Driving to ' : 'Sailing to ') + (label || placeName(dest));
  $('j-sub').textContent = kind === 'air' ? 'Fasten your seatbelt.' : kind === 'road' ? 'Watch the country change.' : 'Enjoy the sea breeze.';
  j.hidden = false; chime([330, 392, 494], .3);
  const version=++journeyVersion,sourceWorld=worldData,sourceGen=state._cityGen;
  let back=$('j-back');if(!back){back=document.createElement('button');back.id='j-back';back.type='button';back.className='lk-btn lk-btn-ghost';back.style.cssText='position:relative;margin-top:18px;min-height:44px';back.textContent='Turn back';j.append(back);}back.hidden=false;
  back.onclick=()=>{if(version!==journeyVersion||!state.journey||worldData!==sourceWorld||state._cityGen!==sourceGen)return;cancelJourney();state._resetInput?.();pushToast('Trip cancelled. Still in '+placeName(state.city)+'.','journey');};
  let done = false,timer;
  const cleanup=()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',onVis);};
  journeyCancel=cleanup;
  const finish = async () => {
    if(done||version!==journeyVersion)return;
    if(worldData!==sourceWorld||state._cityGen!==sourceGen){cancelJourney();return;}
    done=true;back.hidden=true;cleanup();journeyCancel=null;
    try {
      state._journeyGo = true; const ok = await enterPlace(dest, placeName(dest)); state._journeyGo = false;
      if (ok && state.city === dest && player && worldData) {
        const g = kind === 'air' ? ((worldData.airports && worldData.airports[apIdx || 0]) || worldData.airport) : kind === 'road' ? worldData.roadGate : worldData.ferry;
        if (g) { const [ax, az] = worldData.clamp ? worldData.clamp(g.arrive[0], g.arrive[1]) : g.arrive; player.x = ax; player.z = az; player.group.position.set(ax, worldData.groundY(ax, az), az); if (g.yaw !== undefined) cam.yaw = g.yaw; }
  /* #521 the camera is restored whether or not the airport record was found. It used to sit inside the `if (g)`, so a missing or out-of-range record left cam.target pointing into the crossing corridor (x 0, z 380, y 3) while the player stood in a city hundreds of metres away - a camera orbiting a point in another scene, which is the reported "above the city looking down, avatar not in frame" picture. */
  cam.target.set(player.x, worldData.groundY(player.x, player.z) + 1.55, player.z);
        $('j-text').textContent = 'Welcome to ' + placeName(dest);
      }
    } catch (e) { console.error(e); state._journeyGo = false; pushToast('The trip hit a problem. You are still where you were.'); }
    setTimeout(() => { if(version===journeyVersion){$('journey').hidden = true; state.journey = false;} }, 900);
  };
  const onVis = () => { if (!document.hidden && Date.now() >= deadline) finish(); };
  document.addEventListener('visibilitychange', onVis);
  timer=setTimeout(finish, secs * 1000);
}
let evSeq=0,evActionPending=false;
function eventFeedback(text){let el=$('events-feedback');if(!el){el=document.createElement('p');el.id='events-feedback';el.className='lk-sub';el.setAttribute('role','status');$('events-list').before(el);}el.textContent=text;el.dataset.city=state.city;}
async function eventAction(path,body,message,city,gen,me){
 if(evActionPending)return;
 evActionPending=true;clearTimeout(evPoll);eventFeedback('Updating show. Please wait.');
 $('panel-events').querySelectorAll('button:not([data-close])').forEach(b=>b.disabled=true);
 const current=()=>state.panel==='events'&&city===state.city&&gen===state._cityGen&&me===state.account?.playerId;
 try{await api('/players/'+me+'/events'+path,{method:'POST',body:JSON.stringify(body||{})});if(current())eventFeedback(message||'Show updated.');}
 catch(e){if(current())eventFeedback(String(e.message||'Could not update the show. Try again.'));}
 finally{evActionPending=false;if(!current())eventFeedback('');renderEvents();}
}

let evPoll = 0, evKind = 'open-stage', evStart = 0;
const EV_STARTS = [['Now', 0], ['In 15 min', 15], ['In 1 hour', 60]];
/* #51 add to calendar: build the .ics in the browser and download it. No network. */
function addShowToCalendar(e, cityId) {
  try {
    const name = placeName(cityId), title = e.title || e.kind || 'Show';
    const text = buildIcs({ id: e.id, title: 'Vagro: ' + title, city: name, startsAt: e.startsAt || e.starts_at, endsAt: e.endsAt || e.ends_at });
    const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' })), l = document.createElement('a');
    l.href = url; l.download = icsFileName(name, title); l.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    pushToast('Calendar file saved to your device', 'events', true); try { sfxSaved(); } catch (e) {}
  } catch { refuse('Could not make the calendar file', 'events'); }
}
const calButton = (e, cityId) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'lk-btn lk-btn-ghost lk-ev-cal'; b.textContent = 'Add to calendar'; b.onclick = () => addShowToCalendar(e, cityId); return b; };
/* #4 all-cities events board: live and upcoming shows everywhere, below the local list */
async function evAllRender(current) {
  let box = $('events-all'); if (!box) { box = document.createElement('div'); box.id = 'events-all'; $('events-list').after(box); }
  const showBoardNote = (node) => {
    if (current && !current()) return;
    box.replaceChildren();
    const h2 = document.createElement('h2'); h2.className = 'lk-h2'; h2.textContent = 'ALL CITIES'; box.appendChild(h2);
    const ul = document.createElement('ul'); ul.className = 'lk-list'; ul.appendChild(node); box.appendChild(ul);
  };
  let d;
  try { d = await boundedRead('/events/board'); }
  catch {
    showBoardNote(eventsStatus(document, { message: EVENTS_BOARD_ERROR, onRetry: () => { if (!current || current()) renderEvents(); } }));
    return;
  }
  if (current && !current()) return;
  const fmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  box.replaceChildren();
  const h2 = document.createElement('h2'); h2.className = 'lk-h2'; h2.textContent = 'ALL CITIES'; box.appendChild(h2);
  const ul = document.createElement('ul'); ul.className = 'lk-list'; box.appendChild(ul);
  const evs = (d && d.events) || [];
  if (!evs.length) { ul.appendChild(eventsStatus(document, { message: EVENTS_BOARD_EMPTY })); return; }
  for (const e of evs) {
    const li = document.createElement('li'); const nm = (CITY_DEFS[e.city] && CITY_DEFS[e.city].name) || e.city;
    const when = e.status === 'live' ? 'LIVE now' : fmt.format(new Date(e.startsAt || e.starts_at));
    const text = nm + ' · ' + (e.title || e.kind || 'Show') + ' · ' + when + (e.host && e.host.name ? ' · ' + e.host.name : '');
    /* #14: a row is a button. Current city: open the find-stage bearing. Other city: name it and hint to travel, no auto travel. */
    const row = document.createElement('button'); row.type = 'button'; row.className = 'lk-evrow'; row.textContent = text;
    row.onclick = () => {
      if (current && !current()) return;
      if (e.city === state.city) { localMap.chooseStage(state.city); return; }
      hint.textContent = nm + ' is in another city. Travel there to find this stage.';
    };
    li.appendChild(row); if (e.status !== 'live') li.appendChild(calButton(e, e.city)); ul.appendChild(li);
  }
  const hint = document.createElement('p'); hint.className = 'lk-sub'; hint.setAttribute('role', 'status'); box.appendChild(hint);
}
async function renderEvents() {
  clearTimeout(evPoll);
  if (state.panel !== 'events') return;
  if(evActionPending){eventFeedback('Updating show. Please wait.');return;}
  const seq=++evSeq,city=state.city,gen=state._cityGen,me=state.account&&state.account.playerId;
  const current=()=>seq===evSeq&&state.panel==='events'&&city===state.city&&gen===state._cityGen&&me===(state.account&&state.account.playerId);
  const list = $('events-list'), host = $('events-host');
  let data;
  host.querySelectorAll('button,select,input').forEach(b=>b.disabled=true);list.querySelectorAll('button').forEach(b=>b.disabled=true);
  try { data = await boundedRead(state.account?'/players/'+state.account.playerId+'/events?city='+encodeURIComponent(city||'kerala'):'/events?city='+encodeURIComponent(city||'kerala')); }
  catch {
    if (!current()) return;
    host.replaceChildren(); list.replaceChildren(); $('events-all')?.replaceChildren(); $('events-feedback')?.remove();
    list.appendChild(eventsStatus(document, { message: EVENTS_LOAD_ERROR, onRetry: () => { if (current()) renderEvents(); } }));
    return;
  }

  if(!current()||evActionPending)return;
  if($('events-feedback')?.dataset.city!==state.city)eventFeedback('');
  const fmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  list.innerHTML = '';
  if (!data.stage) { host.replaceChildren(); list.replaceChildren(); list.appendChild(eventsStatus(document, { message: EVENTS_NO_STAGE })); evAllRender(current); return; }
  evAllRender(current);
  host.innerHTML = '';
  const findStage=document.createElement('button');findStage.type='button';findStage.className='lk-btn lk-btn-ghost';findStage.textContent='Find stage · direct bearing';findStage.style.minHeight='44px';findStage.onclick=()=>{if(!current())return;localMap.chooseStage(state.city);};host.append(findStage);
  const kinds = Object.entries(data.kinds);
  const mkChips = (rows, cur, on) => { const d = document.createElement('div'); d.className = 'lk-chips'; rows.forEach(([k, label]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'lk-chip' + (k === cur ? ' is-on' : ''); b.textContent = label; b.onclick = () => { on(k); renderEvents(); }; d.appendChild(b); }); return d; };
  const nt = document.createElement('p'); nt.className = 'lk-sub'; nt.setAttribute('role','status');nt.textContent = (data.durable===true ? 'Shows are saved. ' : data.durable===false ? 'Shows may be lost if the game restarts. ' : 'Saving not confirmed. ') + 'Sign up, then walk onto the stage and dance.'; host.appendChild(nt);
  const h = document.createElement('h2'); h.className = 'lk-h2'; h.textContent = 'HOST A SHOW'; host.appendChild(h);
  host.appendChild(mkChips(kinds, evKind, k => evKind = k));
  host.appendChild(mkChips(EV_STARTS.map(([l, m]) => [m, l]), evStart, m => evStart = +m));
  const go = document.createElement('button'); go.className = 'lk-btn'; go.type = 'button'; go.textContent = 'Put it on the stage';
  go.onclick = async () => {
    if(!current()){pushToast('Shows changed. Reopen Shows before choosing.');return;}
    if (!state.account) return refuse('Join first to host a show');
    await eventAction('',{kind:evKind,city:city||'kerala',startsAt:evStart?new Date(Date.now()+evStart*60000).toISOString():'now'},'Show added.',city,gen,me);
  };
  host.appendChild(go);
  const hl = document.createElement('h2'); hl.className = 'lk-h2'; hl.textContent = 'ON THE STAGE'; host.appendChild(hl);
  if (!data.events.length) list.appendChild(eventsStatus(document, { message: EVENTS_EMPTY }));
  for (const e of data.events) {
    const li = document.createElement('li'); li.className = 'lk-ev' + (e.status === 'live' ? ' is-live' : '');
    const t = document.createElement('strong'); t.textContent = e.title + (e.status === 'live' ? ' - on now' : '');
    const w = document.createElement('span'); w.textContent = fmt.format(new Date(e.startsAt)) + ' · ' + e.host.name + ' · ' + e.signedUpDancers + '/' + e.dancerSlots + ' signed up to dance' + (e.status === 'live' && e.onStageNow !== null ? ' · ' + e.onStageNow + ' on the stage now' : '') + ' · ' + e.audienceCount + ' signed up to watch';
    li.append(t, w);
    const row = document.createElement('div'); row.className = 'lk-ev-row';
    const act = (label,path,body,toast) => {const b=document.createElement('button');b.type='button';b.className='lk-btn lk-btn-ghost';b.textContent=label;b.onclick=()=>{if(!current()){eventFeedback('Shows changed. Reopen Shows before choosing.');return;}return eventAction('/'+e.id+'/'+path,body,toast,city,gen,me);};row.appendChild(b);};
    if (me) {
      if (e.you === 'host') act('Cancel show', 'cancel');
      else { if (e.you !== 'dancer') act('Dance in it', 'join', { role: 'dancer' }, 'You are on the list. Walk onto the stage and dance.'); if (e.you !== 'audience') act('Watch', 'join', { role: 'audience' }); if (e.you) act('Leave', 'leave'); }
    }
    if (e.status !== 'live') row.appendChild(calButton(e, city));
    if (row.children.length) li.appendChild(row);
    list.appendChild(li);
  }
  evPoll = setTimeout(renderEvents, 10000);
}
let travelSeq=0;
function cityTimeMarkup(id) {
  const text = formatCityTime(id);
  if (!text) return '';
  return '<span class="lk-city-time" data-city="' + esc(id) + '">' + esc(text) + '</span>';
}
let cityTimeTimer = 0;
function paintCityTimes() {
  const roots = [];
  const travel = $('panel-travel'), gate = $('panel-gate');
  if (travel && !travel.hidden) roots.push(travel);
  if (gate && !gate.hidden) roots.push(gate);
  if (!roots.length) { clearInterval(cityTimeTimer); cityTimeTimer = 0; return; }
  const now = new Date();
  for (const root of roots) root.querySelectorAll('.lk-city-time').forEach(el => {
    const next = formatCityTime(el.dataset.city, now);
    if (next && el.textContent !== next) el.textContent = next;
  });
}
function startCityTimes() {
  paintCityTimes();
  if (!cityTimeTimer) cityTimeTimer = setInterval(paintCityTimes, 1000);
}
/* #554 if a control names a place, the panel starts on it: a pill that says "next London" and then hands over 40 places in
   alphabetical order has told the player the answer and then asked them to find it. The focus is one shot - consumed by the
   next render - so a later plain open of Travel still starts at the top. */
let travelFocus = '';
function openTravelAt(id) { travelFocus = String(id || ''); const b = document.getElementById('btn-travel'); if (b) b.click(); else setPanel('travel'); }
async function renderTravel() {
  /* #560 take the armed focus and clear it in the same step. It used to be cleared at the end of the render, so a render that
     got superseded left it set and the NEXT open highlighted a place the player never asked for. */
  const focus = travelFocus; travelFocus = '';
  const seq=++travelSeq;let liveStats=true;$('travel-retry')?.remove();$('travel-results').textContent='Loading places and live stats...';
  const list = $('travel-list');
  list.setAttribute('aria-busy', 'true');
  list.replaceChildren(...[1, 2, 3, 4].map(() => { /* #91 dark/orange card placeholders until the place list arrives */
    const sk = document.createElement('li');
    sk.className = 'lk-city-skel';
    sk.setAttribute('aria-hidden', 'true');
    for (let n = 0; n < 3; n++) sk.appendChild(document.createElement('span'));
    return sk;
  }));
  let rows;
  /* #387 the panel could sit on its four skeleton rows for ever: the read below is awaited before anything is drawn, so a
     promise that never settles (a stalled fetch, a request queued behind a limiter) left the panel with no list and no
     error state at all. The built-in city table is a perfectly usable list, so a slow read now falls back to it instead of
     hanging, and the retry row already exists for the live numbers. */
  try {
    const read = boundedRead('/cities').then(r => (r && Array.isArray(r.cities)) ? r.cities : null).catch(() => null);
    const slow = new Promise(res => setTimeout(() => res(null), 8000));
    rows = await Promise.race([read, slow]);
    if (!rows || !rows.length) { liveStats = false; rows = Object.keys(CITY_DEFS).map(id => ({ id, name: CITY_DEFS[id].name, country: '', online: 0, points: 0 })); }
  } catch { liveStats=false;rows = Object.keys(CITY_DEFS).map(id => ({ id, name: CITY_DEFS[id].name, country: '', online: 0, points: 0 })); }
  if(seq!==travelSeq||state.panel!=='travel')return;
  rows = rows.filter(c => c.id !== 'kerala').sort((a, b) => a.name.localeCompare(b.name));
  /* #1661 THE PANEL AND THE LANDING PAGE COUNT THE SAME WORLD IN TWO WORDS, AND BOTH ARE RIGHT. The panel lists every place you can
     travel to - 40 of them, including the hub and the two anchored districts - and the landing page says how many of those are cities:
     37. Someone can count the rows in this list, so the two numbers are stated here from their own sources instead of leaving a
     contradiction for a player to find. */
  { const sub = $('travel-sub'); if (sub) { const n = rows.length; sub.textContent = n + (n === 1 ? ' place' : ' places') + ' you can visit' + (n > CITY_COUNT ? ', ' + CITY_COUNT + ' of them cities.' : '.') + ' Pins mark every one.'; } }
  // map: land outlines only, pins only for places that are actually built
  const NS = 'http://www.w3.org/2000/svg', svg = $('world-map'); svg.innerHTML = '';
  const mk = (t, a, par) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); (par || svg).appendChild(e); return e; };
  mk('rect', { x: 0, y: 0, width: 360, height: 180, fill: '#12394a' });
  /* #387 the map chunk is decoration. It used to be awaited with no catch, so one failed import left the whole panel on
     skeletons even though the place list had already arrived - the list is the control, so the list wins. */
  let LAND_PATH = '';
  try { ({ LAND_PATH } = await loadChunk(import('/worldmap.js'))); } catch (e) { /* #64 lazy land outlines: the list still renders without them */ }
  if(seq!==travelSeq||state.panel!=='travel')return;
  if (LAND_PATH) mk('path', { d: LAND_PATH, fill: '#3b6b55', stroke: 'none' });
  for (const c of rows) {
    const ll = PLACE_LL[c.id]; if (!ll) continue;
    /* #200 the pins are a visual index: the 44px place list below is the control, so a pin is a pointer target only and is hidden from keyboard and screen readers instead of being a dead 13px button */
    const g = mk('g', { 'data-place-id': c.id, 'aria-hidden': 'true', style: 'cursor:pointer' });
    mk('circle', { cx: ll[1] + 180, cy: 90 - ll[0], r: c.id === state.city ? 4.2 : (c.parent ? 2.3 : 3.2), fill: c.parent ? '#12394a' : (c.id === state.city ? '#ffd23f' : '#ff8a4c'), stroke: c.parent ? '#ff8a4c' : '#fff', 'stroke-width': c.parent ? 1.2 : 0.8 }, g); /* Update 123: district pins are smaller + hollow - a district is not another city */
    mk('circle', { cx: ll[1] + 180, cy: 90 - ll[0], r: 7, fill: 'transparent' }, g);
    g.onclick = () => enterPlace(c.id, c.name);
    const t = mk('title', {}, g); t.textContent = c.name + (c.parent ? ' (district of ' + (((rows.find(r => r.id === c.parent) || {}).name) || c.parent) + ')' : '');
  }
  list.removeAttribute('aria-busy');
  list.innerHTML = '';
  for (const c of rows) {
    const li = document.createElement('li'); li.dataset.placeId = c.id;
    li.dataset.search = [c.name, c.country || '', LANDMARK_NAMES[c.id] || '', (STAGE_THEMES[c.id] || {}).name || ''].join(' ').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
    const b = document.createElement('button'); b.className = 'lk-city' + (c.id === state.city ? ' is-here' : '') + (c.parent ? ' lk-district' : '');
    const lm = LANDMARK_NAMES[c.id];
    const st = (STAGE_THEMES[c.id] || {}).name || 'City stage';
    const live = (liveStats?(c.live || []):[]).map(k => (EVENT_KINDS || {})[k] || k);
    const when = cityTimeMarkup(c.id);
    /* #1585 THE METADATA LINE SAYS ONE FACT, NOT SIX WORDS SPENT ON A ZERO. "Canalside stage · 0 online · 0 pts earned by everyone
       here" on forty rows spent six words on two zeros. The points clause now appears ONLY when it is non-zero, and says the number
       alone ("1,240 pts"). "0 online" stays - being alone in a city is information, not filler. */
    /* #595 the row's spoken label is built from the parts a traveller chooses on, not from the row's own text. The button carries
       no aria-label, so the next-stop branch below fell back to textContent: a screen reader read the name, the clock, the
       country, the landmark, the stage, "0 online" and "12,345 pts earned by everyone here" before it ever reached the suffix.
       Measured on the live build, the London row's label was 96 characters and most of it was the points column. The visible row
       is unchanged - the points column is still there for the eye, it just is not what a destination is called. */
    const where = c.parent ? ('District of ' + (((rows.find(r => r.id === c.parent) || {}).name) || c.parent) + (c.note ? ' - ' + c.note : '')) : (c.country || '');
    const lmName = lm ? String(lm).replace(/\s*\([^)]*\)\s*$/, '') : '';
    b.innerHTML = '<strong>' + esc(c.name) + (when ? ' ' + when : '') + '</strong><span>' + esc(where) + '</span><em>' + (lm ? esc(lmName) : '') + ((state._passport && state._passport[c.id]) ? ' ★' : '') + '' + '</em><em>' + esc(st) + (liveStats?' · ' + (c.online || 0) + ' online' + ((c.points || 0) > 0 ? ' · ' + Number(c.points).toLocaleString('en-US') + ' pts' : ''):' · Live stats unavailable') + '</em>' + (live.length ? '<em class="lk-live">Live now: ' + esc(live.join(' + ')) + '</em>' : '');
    /* #597 the passport mark is in the visible row, so it belongs in the spoken one too: without it a screen reader user
       could not tell a city they had stamped from one they had not, which is the one thing the old text-dump label did say.
       The points column stays out. */
    b.setAttribute('aria-label', [c.name, where, lmName, (state._passport && state._passport[c.id]) ? 'stamped' : ''].filter(Boolean).join('. ') + '.');
    b.onclick = () => enterPlace(c.id, c.name);
    li.appendChild(b); list.appendChild(li);
  }
  if (focus) { const li = [...list.children].find(x => x.dataset.placeId === focus);
    if (li) { li.classList.add('is-next'); const bt = li.querySelector('button'); if (bt) { bt.setAttribute('aria-current', 'true'); const al = bt.getAttribute('aria-label'); bt.setAttribute('aria-label', ((al || (bt.textContent || '').trim()).replace(/\.$/, '') + '. Next stop on your trail.').trim()); }
      try { li.scrollIntoView({ block: 'center' }); } catch { /* an unscrollable list is not a reason to fail the open */ } }
  }
  const search = $('travel-search'), status = $('travel-results');
  { /* #40 recent places: up to 3 chips of the last places visited, hidden when there are none */
    $('travel-recent')?.remove(); let rc = []; try { rc = JSON.parse(localStorage.getItem('vagro.pref.recent') || '[]'); } catch {}
    rc = rc.filter(id => id !== state.city && rows.some(r => r.id === id)).slice(0, 3);
    if (rc.length) { const bar = document.createElement('div'); bar.id = 'travel-recent'; bar.className = 'lk-recent'; bar.setAttribute('aria-label', 'Recent places');
      for (const id of rc) { const r = rows.find(x => x.id === id), b = document.createElement('button'); b.type = 'button'; b.textContent = r.name; b.onclick = () => enterPlace(r.id, r.name); bar.appendChild(b); }
      $('travel-search').after(bar); }
  }
  const applySearch = () => {
    const query = search.value.trim().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
    const words = query.split(/\s+/).filter(Boolean), shown = new Set();
    for (const li of list.children) { const match = words.every(w => li.dataset.search.includes(w)); li.hidden = !match; if (match) shown.add(li.dataset.placeId); }
    for (const pin of svg.querySelectorAll('[data-place-id]')) { const match = shown.has(pin.dataset.placeId); pin.style.display = match ? '' : 'none'; }
    status.textContent = (shown.size ? shown.size + ' of ' + rows.length + ' places' : 'No places match. Try a city, country or landmark.')+(liveStats?'':' · offline catalog; live scores, people and shows unavailable. Retry live stats when connected.');
  };
  search.oninput = applySearch; applySearch();
  if(!liveStats){const retry=document.createElement('button');retry.id='travel-retry';retry.type='button';retry.className='lk-btn lk-btn-ghost';retry.textContent='Retry live stats';retry.onclick=()=>{if(seq===travelSeq&&state.panel==='travel')renderTravel();};status.after(retry);}
  if (seq === travelSeq && state.panel === 'travel') startCityTimes();
}
function renderTrails() {
  const list = $('trail-list');
  list.replaceChildren();
  const wallet = window.LWElysium?.collection?.();
  const visited = city => {
    try { return savedVisit(localStorage, state.account?.playerId, city); } catch { return false; }
  };
  for (const trail of trails) {
    const { stops, count, next } = trailProgress(trail, state._passport || {}, wallet?.cities || [], visited);
    const row = document.createElement('article');
    const title = document.createElement('strong'), detail = document.createElement('p');
    title.textContent = next ? trail.name + ' · ' + count + '/' + stops.length : '★ ' + trail.name + ' badge';
    detail.textContent = stops.map(s => (s.collected ? '✓ ' : '') + placeName(s.city)).join(' · ');
    const art = document.createElement('div'); art.className = 'trail-art-wrap'; art.innerHTML = trailBadge(trail.name, !next, count, stops.length);
    const txt = document.createElement('div'); txt.className = 'trail-txt'; txt.append(title, detail); row.append(art, txt);
    if (next) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'lk-btn lk-btn-ghost';
      button.textContent = next === state.city ? 'Find ' + LANDMARK_NAMES[next] : 'Visit ' + placeName(next);
      button.onclick = () => {
        enterPlace(next, placeName(next));
        pushToast('Walk to ' + LANDMARK_NAMES[next] + ' for your stamp.', 'trail', true);
      };
      txt.append(button);
    } else if (wallet?.nftId) {
      const label = document.createElement('small');
      label.textContent = 'Shown with passport NFT #' + wallet.nftId;
      txt.append(label);
    }
    list.append(row);
  }
}
window.addEventListener('vagro-passport-wallet', () => { if (state.panel === 'passport') { renderTrails(); drawPassportCount(); } });
let elysiumLoad = null; // P2-7: ethers + the X Layer panel load on first passport open, not at join
function loadElysium() { if (!elysiumLoad) elysiumLoad = loadChunk(import('/elysium.js')).catch(() => { elysiumLoad = null; }); return elysiumLoad; }
/* the passport's summary line comes from /passport-copy.js (#1613): the decision lives in a module a pin can call, because a pin
   that greps the source for the words proved only that the words were in the file - the second reader inverted this logic and the
   pin stayed green. */
function passportKeepLine() {
  const w = (window.LWElysium && window.LWElysium.collection) ? window.LWElysium.collection() : null;
  return passportKeep(w);
}
function drawPassportCount() {
  const c = state._ppCount; if (!c) return;
  const { got, ids, tn } = c;
  const el = $('passport-count'); if (!el) return;
  el.textContent = (state._founderNo ? 'Founder #' + state._founderNo + ' (first 1000 explorers). ' : '') + Object.keys(got).length + ' of ' + ids.length + ' landmark stamps' + (tn ? ' · ' + tn + ' of ' + ids.length + ' little travelers met' : '') + '. Stamps are kept with this explorer. ' + passportKeepLine() + ' Add your email in the menu to get the explorer itself back on another phone.'
    + (tn ? ' Travelers met reset when you refresh.' : '') + (Object.keys(got).length >= ids.length ? ' Passport complete!' : '');
}
function renderPassport() {
  loadElysium().then(() => { if (state.panel === 'passport') drawPassportCount(); }); /* the module answers after it loads, so the line is drawn again with what it found */
  renderBadges();
  renderTrails();
  const got = state._passport || {}, ids = Object.keys(LANDMARK_NAMES);
  window.LW_SESSION_PASSPORT = got; if (window.LWElysium && window.LWElysium.sessionStamp) window.LWElysium.sessionStamp(state.city);
  const account = state.account, card = $('passport-founder'), button = $('share-founder');
  if (state._founderFor !== account?.playerId) {
    state._founderFor = account?.playerId;
    state._founderNo = null;
    card.hidden = true;
    button.onclick = null;
    if (account?.playerId) boundedRead('/founder?id=' + encodeURIComponent(account.playerId)).then(async result => {
      if (state.account !== account) return;
      state._founderNo = result.founder;
      if (!result.founder) return;
      state._founderCuePending = true; /* #493 the ping asks the server whether this player has ever been told; only the first answer plays the cue */
      const canvas = card.querySelector('canvas');
      const file = await founderCard(canvas, account.name, result.founder);
      if (state.account !== account) return;
      canvas.setAttribute('aria-label', account.name + ', Founder #' + result.founder);
      button.onclick = () => shareFounderCard(file);
      card.hidden = false;
      if (state.panel === 'passport') renderPassport();
    }).catch(() => { if (state.account === account) state._founderFor = null; });
  }
  const tn = Object.keys(state._travFound || {}).length;
  /* #1403 the sentence told a name-only explorer to sign in with the email they used here, and they never used one: the
     join card takes a name, and an email is optional. Measured on the live build with a first-timer who typed a name and
     pressed Play: the passport pointed at "the email you used here" while the explorer was a guest with no
     email, and the only place an email can be added is Menu > Email ("Add your email so you can get this explorer back on
     any phone"). The fact the line rests on has not changed - the email is linked to a player id and looked up on the way
     back - so the line keeps it and now names the route to it. */
  /* #1585 THE CITY YOU EARNED IN. A passport without where you earned it is half a document: the panel's stamps are the current
     city's, so the line under the explorer's name names that city. It is read from the same state the rest of the panel draws from,
     not from a new field, so it cannot disagree with the rows below it. */
  { const pc = $('pp-city'); if (pc) pc.textContent = placeName(state.city) || 'this city'; }
  /* #1613 THE PANEL TOLD A MINTED PLAYER TO MINT. Measured in a browser at 390x844: a wallet holding passport NFT #3 through the
     game's own sign-in was shown "Mint one on-chain to keep them across devices" with the Mint button live, and the contract would
     have answered "already minted". The sentence was a constant; the fact it rests on is in the chain module's state. It is drawn
     from that state now, and redrawn when the module reports a wallet, so the three cases read differently: no passport, a passport
     with its number, and the moment before the module has answered - which says it is checking rather than inviting a mint it cannot
     know is available. */
  state._ppCount = { got, ids, tn };
  drawPassportCount();
    /* #564 the traveler count sits on the same line, and travelers are the one thing here that does reset: _travFound is
       client-only and never seeded from the server. Saying it is the difference between a panel that is quiet and one that
       is read as covering both counts. */
    + (tn ? ' Travelers met reset when you refresh.' : '') + (Object.keys(got).length >= ids.length ? ' Passport complete!' : '');
  { /* #41 passport ring: orange progress ring of landmark stamps collected */
    let ring = $('passport-ring'); if (!ring) { ring = document.createElement('div'); ring.id = 'passport-ring'; ring.className = 'lk-ring'; $('passport-count').before(ring); }
    const n = Object.keys(got).length, tot = Math.max(1, ids.length), C = 2 * Math.PI * 34;
    ring.innerHTML = '<svg viewBox="0 0 80 80" role="img" aria-label="' + n + ' of ' + tot + ' landmark stamps"><circle cx="40" cy="40" r="34" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="7"/><circle cx="40" cy="40" r="34" fill="none" stroke="#ff8a2a" stroke-width="7" stroke-linecap="round" stroke-dasharray="' + (C * Math.min(1, n / tot)).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 40 40)"/></svg><b>' + n + '<small>/' + tot + '</small></b>';
  }
  if (account?.playerId && Date.now() - (state._visitsT || 0) > 20000) { /* #75 visit counts from the server, refreshed when the passport opens */
    state._visitsT = Date.now();
    boundedRead('/visits?id=' + encodeURIComponent(account.playerId)).then(r => { state._visits = (r && r.visits) || {}; if (state.panel === 'passport') renderPassport?.(); }).catch(() => {});
  }
  const list = $('passport-list'); list.innerHTML = '';
  ids.map(id => ({ id, name: (CITY_DEFS[id] || {}).name || id, lm: LANDMARK_NAMES[id] })).sort((a, b) => a.name.localeCompare(b.name)).forEach(c => {
    const li = document.createElement('li'), d = document.createElement('div');
    d.className = 'lk-stamp' + (got[c.id] ? ' is-got' : '');
    d.innerHTML = '<strong>' + esc(c.name) + '</strong><span class="lk-mark' + (got[c.id] ? '' : ' is-no') + '">' + (got[c.id] ? '★' : '☆') + '</span><em>' + esc(c.lm) + '</em>' + (state._travFound && state._travFound[c.id] ? '<em>little traveler met</em>' : '') + ((state._visits && state._visits[c.id]) ? '<em>Visited ' + state._visits[c.id] + (state._visits[c.id] === 1 ? ' time' : ' times') + '</em>' : '');
    /* #423 the passport row for the city you are standing in re-opens the same card: the way back for a player who has
       already left the arrival card behind. */
    /* #426 someone read a line you left here: the row is the receipt */
    if (state._readCities && state._readCities[c.id]) {
      const rc = document.createElement('em'); rc.className = 'lk-read-receipt'; rc.textContent = 'Someone read the line you left here';
      d.append(rc);
    }
    if (c.id === state.city && got[c.id]) {
      const row = document.createElement('div'); row.className = 'lk-share-row';
      /* #1466 THE LABEL PROMISED A SHARE AND THE BUTTON RE-OPENED THE CARD. A control whose name says one thing and whose action
         does another is the same class as a card claiming a passport the server had no row for: the player presses "Share this
         card" expecting to share and gets the card back. It shares now - the row only exists for the city you are standing in,
         so shareCard()'s own state.city is this row's city. */
      const b = document.createElement('button'); b.type = 'button'; b.className = 'lk-btn lk-btn-ghost'; b.textContent = 'Share this card';
      b.addEventListener('click', () => { try { setPanel('none'); } catch (e) {} shareCard(); });
      row.append(b); d.append(row);
    }
    li.appendChild(d); list.appendChild(li);
  });
}
async function enterWorld() {
  let last = null; try { last = localStorage.getItem('lk.lastCity'); } catch {}
  if (last && last !== 'kerala' && CITY_DEFS[last]) { await revealPrebuild(last); }
  else { if (state.city === 'kerala') await revealPrebuild('elysiumhub'); else if (!state._cityReveal) await revealPrebuild(state.city); state.panel = 'none'; } // first visit: everyone starts at the X Layer Hub
}
let myEmote = null, myEmoteAt = 0, emoteRequestSeq=0;
function syncLocalEmoteTag(){
 const tag=player?.nameTag?.el;if(!tag)return;
 if(player._base===undefined)player._base=tag.innerHTML;
 const visible=EMO[myEmote]?myEmote:null;
 if(player._tagEmote===visible)return;
 player._tagEmote=visible;tag.innerHTML=player._base+(visible?' <span class="lk-emote">· '+EMO[visible]+'</span>':'');
}
async function sendEmote(e) {
  if (state.journey) return;
  if (!state.account || !state.account.token) return;
  const seq=++emoteRequestSeq,owner=player,city=state.city,next=myEmote===e?null:e;
  myEmote=next;if(next){myEmoteAt=performance.now();sfxEmote(next);}syncLocalEmoteTag();
  try { await api('/players/' + state.account.playerId + '/emote', { method: 'POST', body: JSON.stringify({ emote: next||'none' }) });
   if(seq===emoteRequestSeq&&owner===player&&city===state.city&&myEmote===next){document.querySelectorAll('#toasts [data-key="emote-status"]').forEach(el=>el.remove());if(DANCES.includes(next)&&!player.vkind&&onStage(player.x,player.z))outing.record('dance');}
  }
  catch {
   // A late failure must not clear a newer move or alter the next city/player.
   if(seq!==emoteRequestSeq||owner!==player||city!==state.city)return;
   if(next&&myEmote===next){myEmote=null;syncLocalEmoteTag();}
   refuse(next?'Could not confirm sharing. Stopped here; others may still see the move briefly.':'Stopped on this screen. Others may still see the previous move briefly.','emote-status');
  }
}

/* ---------- presence ---------- */
let presenceStarted = false;
function startPresence() {
  if (presenceStarted) return; presenceStarted = true;
  pollWorld();
  try { // first-run tips, shown once per device, never blocking: movement, collecting, menu
    if (!localStorage.getItem('vagro.tips1')) {
      localStorage.setItem('vagro.tips1', '1');
      /* #319 a hint is a sentence. The first one was a two-clause paragraph that wrapped to four lines in the middle of a
         phone's first screen, under a mission chip and over a walk card - three instructions at once, which is the thing
         this screen is supposed to stop doing. Each tip is now one short line. */
      const tips = ['Pick a place on the map to travel there', walkTip(leftyOn()), 'Walk into glowing items to collect points', 'Open Menu for chat, map, goals and settings'];
      /* #320 on a phone Hints means "the chip shows the words", which is what the toggle promises: a tip toast would be a
         second instruction in the same minute as the walk card and then the mission pill. The tips stay on desktop. */
      const tipsPhone = window.matchMedia('(max-width: 520px)').matches;
      if (prefGet('hints', 'off') === 'on' && !tipsPhone) tips.forEach((t, i) => setTimeout(() => { try { pushToast(t, 'tip', true); } catch (e) { /* a tip must never break a frame */ } }, 2500 + i * 4200));
    }
  } catch { /* storage blocked: skip tips */ }
  { // connection state: tell the player when they are offline, and refresh at once on return so frozen or ghost players clear
    const bar = document.createElement('div'); bar.id = 'net-banner'; bar.setAttribute('role', 'status'); bar.hidden = true; bar.textContent = 'You are offline. Reconnecting...'; document.body.appendChild(bar);
    const set = off => { bar.hidden = !off; };
    window.addEventListener('offline', () => set(true));
    window.addEventListener('online', () => { set(false); state.apiDown = false; state._collectHoldUntil = 0; state._collectPaused = false; /* #1384 a reconnect ends the pause: the hold is only there to stop a retry loop while there is no network */ pollWorld(); ping(); /* #350 a returning player who opens the game offline, or whose five resync attempts all miss on a bad connection, kept an empty passport - and so was told to stamp a spire they had already stamped - until they opened the board or collected. The player read is what seeds the passport (#349), and nothing re-ran it on reconnect: ping carries drop and position flags, not the player record. */ try { resyncPointsRetry(); } catch (e) { /* the next online event or the board will retry */ } try { retryPendingStamp(); } catch (e) { /* a request that comes back releases it too, in api() */ } pushToast('Back online', 'net'); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { set(navigator.onLine === false || state.apiDown === true); pollWorld(); } });
    /* #1462 the banner is created HERE, inside startPresence, which the join path calls AFTER its catch - so a join that fell back to a
       local session had already set apiDown before this element existed, and the creation hid it again. `apiDown` is part of the
       initial state for that reason: the session is local and unsaved whether or not navigator.onLine happens to be true. */
    set(navigator.onLine === false || state.apiDown === true);
  }
  /* #52 Low data: the world poll skips while the tab is hidden (the visibility handler above refreshes at once on return) and both loops slow to 2.5x while the player stands still and nothing rides */
  let _offTick = false; /* #129: the world poll skips while the tab is hidden (any setting; the visibility handler refreshes at once on return) and runs every other tick while the browser reports offline */
  const loop = (fn, slow, fast, skip) => { const t = () => { const riding = (player && player.vkind) || [...remotes.values()].some(R => R.vkind); const still = lowData() && player && !player.moving && !riding; setTimeout(async () => { try{ if (!(skip && document.hidden) && !(navigator.onLine === false && skip && (_offTick = !_offTick))) await fn(); }finally{t();} }, riding ? fast : still ? Math.round(slow * 2.5) : slow); }; t(); };
  loop(pollWorld, 3500, 1200, true);
  loop(ping, 4000, 1000);
}

/* ---------- boot ---------- */
function boot() {
  try { initThree(); } catch (err) { /* WebGL could not start (context limit, blocked GPU): say so instead of a blank screen */
    const o = document.createElement('section'); o.id = 'graphics-failed'; o.setAttribute('role', 'alert');
    o.innerHTML = '<strong>Graphics could not start</strong><p>Your browser could not open the 3D view. Close other Vagro or video tabs, then try again.</p><p>Still stuck? Turn on hardware acceleration in your browser settings, or open vagro.xyz in Chrome or Safari.</p><button type="button" id="graphics-retry">Try again</button>';
    document.body.append(o); $('graphics-retry').onclick = () => location.reload();
    return;
  }
  bindInput();

  // countries into select (Dec 1: was Kerala districts) - live list from the server, static fallback
  const sel = $('ob-district');
  const fillCountries = list => {
    COUNTRIES = list;
    sel.innerHTML = '<option value="none">No country</option>';
    list.forEach(c => { const o = document.createElement('option'); o.value = c.id; o.textContent = c.name; sel.appendChild(o); });
  };
  boundedRead('/districts').then(r => fillCountries(r && r.districts && r.districts.length ? r.districts : COUNTRIES_FALLBACK)).catch(() => fillCountries(COUNTRIES_FALLBACK));

  let joining = false;
  /* #1424y A REFUSED TAP MUST SAY WHY. The Play button used to be disabled until the 18+ box was ticked and the name was filled, so a
     player who did not notice the box tapped a dead control and got nothing at all - no shake, no message, no focus change. That is the
     same shape as every other first-session fault this week: the player is told nothing and concludes the game is broken. The button is
     now disabled only while a join is in flight, and a tap with something missing points at the thing that is missing. The consent box
     is never pre-ticked: consent has to be explicit, so the answer is feedback, not a default. */
  const refreshJoinBtn = () => { $('ob-join').disabled = joining; };
  const pointAtBlocker = (what) => {
    const el = what === 'adult' ? $('ob-adult') : $('ob-name');
    try { pushToast(what === 'adult' ? 'Tick the box to play' : 'Give your explorer a name', 'join', true); } catch (e) { /* the toast must never block the join */ }
    try { if (el) { el.focus({ preventScroll: false }); el.classList.remove('lk-need'); void el.offsetWidth; el.classList.add('lk-need'); } } catch (e) {}
  };
  sel.onchange = refreshJoinBtn; $('ob-adult').onchange = refreshJoinBtn;
  $('ob-name').oninput = refreshJoinBtn;
  /* #45 three taps: skip intro, tick 18+, tap Play. The name box starts with a friendly default the player can overwrite. */
  if (!$('ob-name').value.trim()) { $('ob-name').value = 'Explorer' + String(1000 + Math.floor(Math.random() * 9000)); refreshJoinBtn(); }
  $('ob-join').onclick = async (ev) => {
    noteTap(ev);
    audio(); /* #163 the intro Play tap used to unlock sound; new players skip that screen */
    state._sessionT0 = performance.now(); /* #310 t0 is the tap, not the moment the world finishes loading: the intro and the world load are part of what the player waited for. #485 on the monotonic clock, so every duration derived from it shares the ruler the load sample and the tap mark already use */
    { const acc = loadAccount(); /* #XXX the card's one tap for a returning player: the body the intro card used to run */
      if (acc && acc.playerId) {
        state.account = acc;
        if (typeof acc.district === 'number') { acc.district = 'none'; saveAccount(); }
        window.LW_PLAYER_NAME = acc.name || window.LW_PLAYER_NAME;
        setPoints(acc.points || 15);
        if (acc.playerId) resyncPointsRetry();
        state.districtIdx = -1;
        const { zc } = districtZone(3); // Dec 1: country pick no longer moves the spawn
        spawnPlayer(-20, zc + 8);
        syncPickups();
        setStage('play');
        startPresence();
        /* #1421 the returning marker was written only on the first-join path, so the one line built for a returning player
           never fired on the path a returning player actually takes. #1424h it is now the server's answer rather than this
           device's: the resume path leaves it unanswered and resyncPoints fills it from funnel_sessions.previous_session_exists,
           so clearing storage or opening a second device no longer loses the greeting while the streak pill still says they
           were here. Until the answer lands the greeting simply waits - a missing greeting is better than a wrong one. */
        state._returning = null; prefSet('seenplay', '1');
        enterWorld();
        meetJoin();
        return;
      } }
    if (joining) return;
    { const blocker = joinBlocker($('ob-adult').checked, $('ob-name').value); if (blocker) { pointAtBlocker(blocker); return; } }
    joining = true;
    refreshJoinBtn();
    try { await join($('ob-name').value.trim().slice(0, 24), sel.value); }
    finally { joining = false; refreshJoinBtn(); }
  };
  { /* Dec 2: email sign-in sits next to wallet on the join screen (recover an explorer saved with Privy email) */
    const be = $('ob-email'), fm = $('ob-email-form'), st = $('ob-email-status'); let step = 'email', em = '', busy = false;
    fetch('/api/privy/status').then(r => r.ok ? r.json() : null).then(j => { if (j && j.enabled) be.hidden = false; }).catch(() => {});
    be.onclick = () => { fm.hidden = !fm.hidden; if (!fm.hidden) $('ob-email-addr').focus(); };
    fm.onsubmit = async ev => {
      ev.preventDefault(); if (busy) return; busy = true; $('ob-email-go').disabled = true;
      try {
        if (step === 'email') {
          const email = $('ob-email-addr').value.trim();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { st.textContent = 'Enter a valid email.'; return; }
          await api('/privy/init', { method: 'POST', body: JSON.stringify({ email }) });
          em = email; step = 'code'; $('ob-email-addr').disabled = true; $('ob-email-code').hidden = false; $('ob-email-code').focus();
          $('ob-email-go').textContent = 'Verify'; st.textContent = 'We sent a 6-digit code to ' + email + '. It can take a minute.';
        } else {
          const code = $('ob-email-code').value.replace(/\D/g, '');
          if (code.length !== 6) { st.textContent = 'Enter the 6-digit code.'; return; }
          const r = await api('/privy/verify', { method: 'POST', body: JSON.stringify({ mode: 'auto', email: em, code }) });
          if (r.needsJoin) { state.emailTicket = r.ticket; st.textContent = 'Email verified. Now enter your name, tick the 18+ box and tap Join with email.'; $('ob-email-code').hidden = true; $('ob-email-go').hidden = true; $('ob-join').textContent = 'Join with email'; $('ob-name').focus(); return; }
          state.account = { playerId: r.player.id, token: r.token, name: r.player.name, district: r.player.district, look: r.player.look };
      state._stampsEver = Number(r.player.stampsEver) || 0; seedPassport(r.player); /* #349 */ /* #304 lifetime stamps, from the login payload */
          saveAccount(); st.textContent = 'Welcome back, ' + r.player.name + '. Loading...'; setTimeout(() => location.reload(), 700);
        }
      } catch (e) { st.textContent = (e.message && /no explorer/.test(e.message)) ? 'No explorer is saved with this email yet. Play as guest, then tap Email in the menu to save it.' : (e.message || 'Something went wrong. Try again.'); }
      finally { busy = false; $('ob-email-go').disabled = false; }
    };
  }
  $('ob-wallet').onclick = async () => { /* dual entry: optional wallet before joining */
    const address = await walletConnect(); const status = $('ob-wallet-status');
    if (address) { status.hidden = false; status.textContent = 'Wallet linked: ' + walletShort(address) + '. Your player will be tied to this wallet.'; $('ob-wallet').textContent = 'Wallet: ' + walletShort(address); }
  };

  try { const savedWallet = localStorage.getItem('lk.wallet'); if (savedWallet) state.wallet = savedWallet; } catch {}
  walletBadgeRender();
  const walletBadgeEl = $('wallet-badge'); if (walletBadgeEl) walletBadgeEl.onclick = () => { if (!state.wallet) walletConnect(); else if (!state.walletVerified) walletSignIn(); };
  /* #XXX one card. #351 used to swap the intro card's words for a saved account; that card is gone, so the same
     branch now decides what the join panel is. A saved account gets one line, no form and one button, and that
     button runs exactly the resume path the intro card ran (below, in the ob-join handler). A new player gets the
     name box, the 18+ tick and Play, with the gem promise under it. */
  /* #587 the returning card is a claim about this player's own world, so it waits for the resume path's own answer. A saved
     id in localStorage only proves a save: the free host forgets players (the read path already mints a new explorer when it
     does), and a stale id used to show "The world is where you left it." and then start a fresh explorer - the sentence being
     false, which is the class of bug this build has spent two days removing. The card now stays the new-player card until
     /players/<id> answers with that same player. A 404, an error or the 1.5 s timeout leaves it as it is, and nothing is
     deleted: a stale id is simply not believed, and the next load asks again. */
  { const acc = loadAccount();
    if (acc && acc.playerId) (async () => {
      const ctl = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => { try { ctl.abort(); } catch (e) {} }, 1500) : 0;
      let resumable = false;
      try {
        const r = await fetch('/api/players/' + encodeURIComponent(acc.playerId), { signal: ctl ? ctl.signal : undefined, headers: { 'x-vagro-session': SESSION_SID } });
        if (r.ok) { const j = await r.json(); resumable = !!(j && j.player && j.player.id === acc.playerId); }
      } catch (e) { resumable = false; } finally { if (timer) clearTimeout(timer); }
      if (!resumable) return; /* the saved id is not a resumable account: do not claim the world remembers anything */
      try {
        const head = document.querySelector('.lk-onboard .lk-h1'), sub = document.querySelector('.lk-onboard .lk-sub');
        if (head) head.textContent = 'The world is where you left\u00a0it.';
        if (sub) sub.hidden = true;
        const form = $('ob-form'); if (form) form.hidden = true;
        const auth = $('ob-auth'); if (auth) auth.hidden = true;
        /* #1417 the gem promise under the button is a first-session instruction ("Your first gem is close by"), and it sits
           outside the form, so hiding the form left it standing on the returning card - a claim about a gem this player
           collected yesterday, in the one line under the only button. The card keeps the one line it earns (#587's rule:
           a claim about this player's own world), and the hint is not lost: the goal slot carries the collect step for
           whoever has not done it today, which is the surface that knows what this player has already done (#217, #1405). */
        const promise = $('ob-promise'); if (promise) promise.hidden = true;
        $('ob-join').textContent = 'Continue adventure';
        $('ob-join').disabled = false;
      } catch (e) { /* the card is cosmetic: the load never depends on this */ }
    })(); }
  try { startPrebuild(); } catch (e) { /* a prebuild is an optimisation: the tap and the join work without it */ }
  /* #49: copy a meet link for this city's landmark — clipboard only, inline text feedback, no pop-up */
  $('meet-link-btn').onclick = async () => {
    const b = $('meet-link-btn'), slug = CITY_DEFS[state.city] && CITY_DEFS[state.city].landmark;
    if (!b || !slug || !LANDMARK_NAMES[state.city]) return;
    const prev = b.textContent;
    try { await navigator.clipboard.writeText(meetLinkUrl(location.origin, state.city, slug)); b.textContent = 'Link copied'; pushToast('Invite link copied'); }
    catch { b.textContent = 'Copy failed'; }
    clearTimeout(b._meetT); b._meetT = setTimeout(() => { b.textContent = prev; }, 2000);
  };
  /* #196 phones: the landmark chip shows only a pin and the distance (data-d); the full text stays in the DOM for screen readers. */
  { const lht = $('landmark-hint-text'); if (lht) { const syncD = () => { const mm = /(\d+)[\u00a0 ]m\b/.exec(lht.textContent || ''); const v = mm ? mm[1] + '\u00a0m' : ''; /* #605 this reader was written for a plain space and stopped matching every line that goes through metres() (#604), which would have dropped the compact chip's styling silently the first time a metres() string reached it without data-instr. It takes either separator now and rebuilds the unit glued, like the writer. */
      /* #364 in a label-only district the chip is the only thing that names the landmark, so it keeps its words: a bare
         "36 m" tells a player a number and not what it is. Cities keep the compact pin and distance, because there the
         top bar and the arrival card already carry the name. */
      /* #302 incident 1: when the text is the stamp instruction (first collect, phone HUD) the chip has to render the words,
         not just the distance, or the only instruction on screen is a bare number. */
      const txt = (lht.textContent || '');
      const want = LABEL_ONLY_LANDMARKS[state.city] ? ((LABEL_ONLY_SHORT[state.city] || '') + ' · ' + v) : (lht.dataset.instr === '1' ? txt : v); /* #318 the chip renders the words whenever the text IS the instruction, whatever its wording */
      if (lht.dataset.d !== want) lht.dataset.d = want; }; new MutationObserver(syncD).observe(lht, { childList: true, characterData: true, subtree: true }); syncD(); } }
  /* #196 Invite (copy meet link) also lives in the Menu, optional */
  { const mp = $('mmenu-play'); if (mp && !$('mmenu-friends')) { const fb = document.createElement('button'); fb.type = 'button'; fb.id = 'mmenu-friends'; fb.className = 'lk-icon'; fb.textContent = 'Friends'; fb.onclick = () => openFriends(); mp.append(fb); } } /* #195 */
  { const mp = $('mmenu-play'); if (mp && !$('mmenu-invite')) { const ib = document.createElement('button'); ib.type = 'button'; ib.id = 'mmenu-invite'; ib.className = 'lk-icon'; ib.textContent = 'Meet link'; ib.setAttribute('aria-label', 'Copy a meet link for this city\u2019s landmark'); ib.onclick = async () => { const slug = CITY_DEFS[state.city] && CITY_DEFS[state.city].landmark; if (!slug || !LANDMARK_NAMES[state.city]) { refuse('No invite link in this spot'); return; } try { await navigator.clipboard.writeText(meetLinkUrl(location.origin, state.city, slug)); pushToast('Invite link copied'); } catch { refuse('Copy failed'); } }; mp.append(ib); } }
  { const mp = $('mmenu-play'); if (mp && !$('mmenu-jump')) { const jm = document.createElement('button'); jm.type = 'button'; jm.id = 'mmenu-jump'; jm.className = 'lk-icon'; jm.textContent = 'Jump'; jm.setAttribute('aria-label', 'Jump where you stand'); jm.onclick = () => { const c = $('menu-close'); if (c) c.click(); setTimeout(() => { if (state._jump) state._jump(); }, 80); }; mp.append(jm); } } /* #1583e jump moved onto the pad as a swipe up; this row is the fallback for anyone who cannot make that gesture, and it is why the floating Jump button could go without stranding a player. */

  $('points-pill').onclick = () => setPanel('board');
  $('btn-help').onclick = () => setPanel('help');
  $('btn-events').onclick = () => setPanel('events');
  $('btn-travel').onclick = () => setPanel('travel');
  $('btn-localmap').onclick = () => setPanel('localmap');
  $('btn-explore').onclick = () => setPanel('explore');
  $('explore-world').onclick = () => $('btn-travel').click();
  $('explore-map').onclick = () => setPanel('localmap');
  $('explore-map-inline').onclick = () => setPanel('localmap');
  $('discovery-continue').onclick=()=>{if(!discoveryCollectionView&&discovery.start()){const next=discovery.mapStops.find(q=>q.current);if(next)localMap.chooseTarget(state.city,next);}setPanel('none');};
  $('explore-discovery').onclick=()=>{if(discovery.start())setPanel('none');};
  $('explore-close').onclick = () => setPanel('none');
  $('map-marker').onclick = () => setPanel('localmap');
  $('btn-passport').onclick = () => setPanel('passport');
  { const pj = $('passport-jump'); if (pj) pj.onclick = e => { const b = e.target.closest('[data-jump]'); if (!b) return; const t = $(b.dataset.jump); if (t) t.scrollIntoView({ block: 'start', behavior: 'smooth' }); }; } /* Jason S-2: jump straight to Trails, Badges or Stamps instead of scrolling the whole sheet */
  $('btn-settings').onclick = () => setPanel('settings');
  $('btn-goals').onclick = () => setPanel('goals');
  { // X Layer Hub stations: a one-tap button appears next to a station (Launchpad, Badges, Travel)
    const BOARD_FACE_DOT = 0.5; /* #589 how far off dead ahead a token board may be and still count as being read */
    const b = document.createElement('button'); b.id = 'hub-act'; b.type = 'button'; b.hidden = true; document.body.appendChild(b);
    /* #582 the label lives in its own span: text-overflow does not apply to a flex container's anonymous text item, so the
       ellipsis the cap needs only renders when the text is a child box that can shrink. */
    const bl = document.createElement('span'); bl.id = 'hub-act-label'; b.appendChild(bl);
    const TXT = { passport: 'Open Badges and Passport', travel: 'Choose where to travel' };
    /* #580 the pill is centred, and the right rail of move buttons starts 52 px from the right edge, so the widest
       label it can carry is the viewport minus 120 px. "Open Badges and Passport" is 255 px, which is over the rail
       on a 320 and a 360 phone: measured at 320 it ran 32..287 while the rail's buttons sit at 268..312, so the pill
       covered the heart. Narrow screens get the one-word label instead; the full sentence stays where it fits. */
    const TXT_NARROW = { passport: 'Badges', travel: 'Travel' };
    let cur = '';
    b.onclick = () => { if (cur) setPanel(cur); };
    setInterval(() => {
      let atBoard = false;
      try {
        if (state.city !== 'elysiumhub' || !player || !worldData || !worldData.places || state.panel !== 'none' || state.transit) { b.hidden = true; }
        else {
          const hit = worldData.places.find(p => p.act && Math.hypot(p.x - player.x, p.z - player.z) < (p.r || 6) + 3);
          cur = hit ? hit.act : ''; b.hidden = !hit; if (hit) bl.textContent = (window.innerWidth < 400 ? TXT_NARROW : TXT)[hit.act] || 'Open';
          /* #579 the station pill sat at a fixed 190 px from the bottom, which is where the ride bar's Run and Jump
             buttons are: measured on a 360x640 phone at a real station, the pill was 77..282 x 406..450 and the Run
             button 196..268 x 410..454, so the shortcut covered the button a player needs to move. The bar is 84 px off
             the bottom and grows by a row when a vehicle is parked beside you, so the slot is measured from the bar's
             own height each tick instead of pinned to a constant that is only right with no car nearby. */
          if (hit) {
            const rb = $('ride-bar');
            const barH = (rb && rb.offsetHeight) ? rb.offsetHeight : 0;
            /* #590 two things here were wrong together. The bar sits 84 px from the bottom of the LAYOUT viewport (this page
               sets viewport-fit=cover, so that is the physical edge), and the pill added env(safe-area-inset-bottom) on top,
               floating it about 34 px too high on a notched phone. And when the bar could not be measured at all the fallback
               was 0, which wrote 92 px - BELOW the stylesheet's own 238 px fallback. Now: no env term, and no inline bottom at
               all when the bar is unmeasurable, so the stylesheet's value stands. */
            /* #594 84 is the ride bar's own offset from the bottom of the layout viewport - a floor, not a typical bar height.
               Measured on three screens, the bar itself was 94, 146 and 130 px tall, and it grows again with a vehicle parked
               beside you; the measured height is added to this constant rather than replacing it. */
            const want = barH > 0 ? (84 + barH + 8) + 'px' : '';
            if (b.style.bottom !== want) b.style.bottom = want;
            /* On a short screen with a car parked beside you there is no band between the mission line and the
               controls. The mission keeps the screen: the panel is still in the menu, the mission has nowhere else. */
            const fg = $('first-goal');
            const fgB = (fg && !fg.hidden && fg.getBoundingClientRect().height) ? fg.getBoundingClientRect().bottom : 0;
            const top = window.innerHeight - (84 + barH + 8) - b.offsetHeight; /* #591 the same slot the pill is written with: `lift` was removed by #590 and this line still read it, which threw inside the tick and its catch hid the pill at every station */
            /* #594 the guard is two-sided. It only ever looked down, at the mission pill, and that left the pill free to run
               off the TOP of a short screen: measured at 390x300 with the bar at 130 px, the station pill landed at 34..78 and
               sat under the brand pill, which is drawn around 24..70. So the band the pill has to fit into is between the brand
               pill's bottom and the mission pill's top, and if the slot does not clear both edges the pill hides - the station
               is still reachable from the menu, and a pill drawn over the brand bar reads as a rendering fault, not a shortcut.
               Kept as a guard rather than deleted: the collision is real in the geometry even when a new player cannot stand in
               it, and it costs one comparison. */
            const brand = document.querySelector('.lk-brand');
            const brandB = (brand && brand.getBoundingClientRect().height) ? brand.getBoundingClientRect().bottom : 0;
            if ((fgB && top < fgB + 4) || (brandB && top < brandB + 4)) b.hidden = true;
          }
          /* #589 the standdown also requires the board to be in FRONT of the camera. Measured walking away from the spire: the
             player entered a tower's 35 m radius with the board behind them and lost the chip, the goal pill and the daily line
             for a board that was not on screen at all. 35 m was a cheap proxy for #376's intent ("the board is what the player
             is reading"); this is the thing itself. BOARD_FACE_DOT is 0.5 - a 60 degree half-angle - which is deliberately
             generous: a phone's horizontal field of view is narrower, so a player who has begun turning back toward the board
             regains the HUD slightly before the face is legible rather than after. */
          atBoard = worldData.places.some(p => { if (!(typeof p.name === 'string' && p.name.charAt(0) === '$' && p.name.indexOf('Tower') > 0)) return false;
            const dx = p.x - player.x, dz = p.z - player.z, d = Math.hypot(dx, dz);
            if (d >= (p.r || 6) + 29) return false;
            return d > 0 && (Math.sin(cam.yaw) * dx + Math.cos(cam.yaw) * dz) / d > BOARD_FACE_DOT; });
        }
      } catch { b.hidden = true; }
      /* #290 the market-data caveat belongs with the prices. It used to be the first sentence a new player read on arrival, in the toast slot above the goal pill; now it sits under the screen whenever the player is at a token board, and it never appears on arrival. */
      try { const pn = $('price-note'); if (pn) pn.hidden = true; document.body.classList.toggle('lk-at-board', atBoard); } catch { /* cosmetic */ } /* #376 the HUD caption is retired: the disclaimer is drawn on the board face itself, so it is only ever up while the prices are. The goal pill and daily line still stand down at a board. */
    }, 500);
    // live price boards: refresh every 30 s while in the Hub; a failed fetch shows "price unavailable", never an old or guessed number
    let lastP = 0, lastLeds = null;
    setInterval(async () => {
      if (state.city !== 'elysiumhub' || document.hidden) return;
      const leds = worldData && worldData.group && worldData.group.userData && worldData.group.userData.leds; if (!leds || !leds.length) return;
      if (leds === lastLeds && Date.now() - lastP < 29000) return;
      lastLeds = leds; lastP = Date.now();
      let rows = null; try { const r = await api('/hub/prices'); rows = r && r.tokens; } catch { rows = null; }
      worldData.group.userData.rows = rows || [];
      for (const l of leds) l.draw(rows ? (rows.find(t => t.sym === l.sym) || { usd: null }) : { usd: null });
    }, 2000);
    // animate the facades (scan sweep, ticker, pulse) at about 5 fps, only for towers within 100 units, and only while the tab is visible
    setInterval(() => {
      if (state.city !== 'elysiumhub' || document.hidden || !player) return;
      const leds = worldData && worldData.group && worldData.group.userData && worldData.group.userData.leds; if (!leds) return;
      const now = performance.now();
      // lite mode: Saver graphics or reduced motion = one refresh per 1.5 s; Auto also drops to that pace if the facades prove slow on this device (average draw over 22 ms)
      const lite = effQuality() === 'saver' || reducedMotion() || state._ledSlow;
      for (const l of leds) { const p = l.pos; const dd = p ? Math.hypot(p[0] - player.x, p[1] - player.z) : 0; if (dd > 100) continue; /* #63 rate by distance: 60-100 m every 0.6 s, closer every tick */ const gap = lite ? 1500 : dd > 60 ? 600 : 0; if (gap && now - (l._last || 0) < gap) continue; l._last = now; const t0 = performance.now(); l.render(now); const dt = performance.now() - t0; state._ledAvg = (state._ledAvg || dt) * .8 + dt * .2; if (state._ledAvg > 22 && !state._ledSlow && prefGet('quality', defQuality()) !== 'high') state._ledSlow = true; }
    }, 200);
  }
  { /* #61 reset local settings: inline confirm, then clear only the UI preference keys and reload */
    const ask = on => { $('st-reset').hidden = on; $('st-reset-yes').hidden = !on; $('st-reset-no').hidden = !on; $('st-reset-note').textContent = on ? 'Reset this device\'s settings? Your account and points stay.' : 'Back to defaults on this device. Your account and points stay.'; (on ? $('st-reset-no') : $('st-reset')).focus(); };
    $('st-reset').onclick = () => ask(true); $('st-reset-no').onclick = () => ask(false);
    $('st-reset-yes').onclick = () => { try { resetLocalSettings(localStorage); try { sessionStorage.setItem('vagro.resetdone', '1'); } catch { /* no toast if storage is blocked */ } } catch { /* storage blocked */ } location.reload(); };
  }
  $('st-sound').onclick = () => { $('btn-mute').onclick(); prefSet('muted', state.muted ? '1' : '0'); renderSettings(); };
  $('st-lowdata').onclick = () => { prefSet('lowdata', lowData() ? '0' : '1'); sizeRenderer(); renderSettings(); };
  $('st-hints').onclick = () => { prefSet('hints', prefGet('hints', 'off') === 'on' ? 'off' : 'on'); renderSettings(); };
  { const gb = $('st-pill'); if (gb) gb.onclick = () => { prefSet('goalpill', prefGet('goalpill', 'off') === 'on' ? 'off' : 'on'); renderSettings(); try { syncFirstGoal(); } catch (e) {} }; } /* #1465 the pill appears the moment it is switched on, without a reload */
  $('st-help').onclick = () => setPanel('help');
  fetch('/api/build').then(r => r.json()).then(d => { const e = $('st-build'); if (e) e.textContent = String(d.build || 'dev'); }).catch(() => { const e = $('st-build'); if (e) e.textContent = 'unknown'; }); /* QA: which commit is live */
  document.querySelectorAll('#panel-settings [data-q]').forEach(b => b.onclick = () => { prefSet('quality', b.dataset.q); sizeRenderer(); renderSettings(); });
  { const b = $('st-shake'); if (b) b.onclick = () => { prefSet('shake', prefGet('shake', '1') === '1' ? '0' : '1'); renderSettings(); }; }
  { const b = $('st-ambience'); if (b) b.onclick = () => { prefSet('ambience', prefGet('ambience', '0') === '1' ? '0' : '1'); renderSettings(); cityAmbienceSync(); }; }
  { const b = $('st-music'); if (b) b.onclick = () => { prefSet('music', prefGet('music', '0') === '1' ? '0' : '1'); renderSettings(); }; }
  { const b = $('st-engine'); if (b) b.onclick = () => { prefSet('engine', prefGet('engine', '1') === '1' ? '0' : '1'); renderSettings(); }; }
  { const b = $('st-steps'); if (b) b.onclick = () => { prefSet('steps', prefGet('steps', '1') === '1' ? '0' : '1'); renderSettings(); }; }
  { const b = $('st-lefty'); if (b) b.onclick = () => { prefSet('lefty', prefGet('lefty', '0') === '1' ? '0' : '1'); applySpeedo(); renderSettings(); }; }
  { const b = $('st-clippreview'); if (b) b.onclick = () => { prefSet('clippreview', prefGet('clippreview', '0') === '1' ? '0' : '1'); renderSettings(); }; }
  document.querySelectorAll('#panel-settings [data-su]').forEach(b => b.onclick = () => { prefSet('speedunit', b.dataset.su); applySpeedo(); renderSettings(); });
  document.querySelectorAll('#panel-settings [data-sp]').forEach(b => b.onclick = () => { prefSet('speedo', b.dataset.sp); applySpeedo(); renderSettings(); });
  document.querySelectorAll('#panel-settings [data-cs]').forEach(b => b.onclick = () => { prefSet('clipstyle', b.dataset.cs); renderSettings(); });
  document.querySelectorAll('#panel-settings [data-cl]').forEach(b => b.onclick = () => { prefSet('cliplen', b.dataset.cl); renderSettings(); });
  document.querySelectorAll('#panel-settings [data-ds]').forEach(b => b.onclick = () => { prefSet('dragspeed', b.dataset.ds); renderSettings(); });
  document.querySelectorAll('#panel-settings [data-t]').forEach(b => b.onclick = () => { prefSet('text', b.dataset.t); applyTextScale(); renderSettings(); });
  document.querySelectorAll('#panel-settings [data-vol]').forEach(b => b.onclick = () => { prefSet('vol', b.dataset.vol); applyVol(); renderSettings(); chime([660, 880], .18); }); /* #198: you hear the level you picked */
  applyTextScale();
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && state.transit) { ev.preventDefault(); abortTransit(); } }); // escape hatch: Esc always turns a crossing back
  document.addEventListener('pointerdown', e => { if (!document.body.classList.contains('lk-ride-open')) return; const t = e.target; if (t && t.closest && t.closest('#ride-menu, #taxi-panel, #btn-ride')) return; closeRideSheets(); }, true); /* #118: tap outside the vehicle list closes it */
  $('ride-close').onclick = () => { closeRideSheets(); $('btn-ride').focus({ preventScroll: true }); }; /* QA #40: a visible way to close the vehicle list */
  $('btn-gate').onclick = () => { if (state.transit) { abortTransit(); return; } const k = nearGate(); if (k) openGate(k); }; // 150: during a crossing the button turns the player back
  $('gate-close').onclick = () => { closeGate(); const b = $('btn-gate'); if (b && b.style.display !== 'none') b.focus({ preventScroll: true }); };
  $('btn-games').onclick = () => setPanel('games');
  $('btn-voice').onclick = () => { setPanel('voice'); };
  $('btn-chat').onclick = () => setPanel('chat');
  $('btn-account').onclick = () => setPanel('account');
  $('btn-account').hidden = true; fetch('/api/privy/status').then(r => r.ok ? r.json() : null).then(j => { if (j && j.enabled) $('btn-account').hidden = false; }).catch(() => {});
  $('acct-tab-link').onclick = () => acctSet('link'); $('acct-tab-recover').onclick = () => acctSet('recover'); $('acct-form').onsubmit = acctSubmit;
  $('btn-invite').onclick = () => inviteOpen(); /* friend invite panel (session code, Accept or Decline) */
  inviteWire();
  voiceWire();
  ludoWire(); echoWire();
freezeWire();
gamesWire();
  document.querySelectorAll('[data-board]').forEach(b => b.onclick = () => { boardTab = b.dataset.board; renderBoard(); });
  document.querySelectorAll('[data-emote]').forEach(b => b.onclick = () => sendEmote(b.dataset.emote));

  // One labeled menu on every screen: the world keeps movement and nearby actions.
  const mmenuQ = window.matchMedia('(max-width: 640px), (max-height: 500px) and (orientation: landscape)');
  const setMobileMenu = open => {
    $('mmenu').hidden = !open;
    document.body.classList.toggle('lk-menu-open',open);
    /* closing the menu puts back the panel it covered, once: a panel the player closed himself while the menu was up is not reopened */
    if (!open && state._panelUnderMenu) { const back = state._panelUnderMenu; state._panelUnderMenu = null; try { if (!state.panel || state.panel === 'none') setPanel(back); } catch (e) {} }
    /* #1583u THE MENU IS A LAYER, NOT A PANEL. Opening it reset the panel to none, so a player with the chat open who opened the
       Menu to do anything at all came back to a closed chat - and the Menu is the only route back to chat, which reads as the chat
       input "disappearing from the HUD" and having to be reopened through the Menu. The panel underneath is now remembered and
       restored when the Menu closes. Measured with ops/rig/chat-panel-trace.mjs: chat open -> open Menu -> close Menu used to end
       with panel 'none'; it now ends with the chat back where it was. */
    if(open){ if (state.panel && state.panel !== 'none') state._panelUnderMenu = state.panel;
      closeRideSheets();setPanel('none', true);state._resetInput?.();$('camera-distance').max=String(Math.max(15,cam.dist));syncCameraDistance();$('menu-close').focus();menuFadeSync();}
    /* #548 the menu's tone fires LAST, after the setPanel('none') reset it performs on open, and that reset is quiet: the reset
       is a consequence of the menu opening, not a gesture of its own. Firing first let the close tone land after the open tone,
       so the loudest control in the game said "closed" as it opened, and the per-direction debounce let both through. One
       gesture, one tone, and on open it is the open tone. */
    try { sfxPanel(open); } catch (e) {} /* #543 the menu is the most-tapped control in the game and it opened silently - it does not go through setPanel */
    $('btn-menu').setAttribute('aria-expanded', String(open));
  };
  function applyMenuMode() {
    const icons=document.querySelector('.lk-hud-icons');
    const settings=new Set(['btn-settings','btn-monsoon','btn-mute','btn-full','btn-help','btn-view','btn-recenter','btn-scene-details']);
    const you=new Set(['btn-look','btn-chat','btn-messages','btn-account','btn-invite','btn-voice']);
    for(const button of [...icons.children])$(settings.has(button.id)?'mmenu-settings':you.has(button.id)?'mmenu-you':'mmenu-play').append(button);
    $('mmenu-you').append($('btn-sit'));
    $('mmenu-you').append($('btn-ride'));
    $('btn-menu').hidden=false;
    document.body.classList.add('lk-mmenu-on');
  }
  //621 Keep the stage above the actual wrapped action lane, not an assumed single row.
  const actionLane=$('ride-bar');
  const actionLaneSize=new ResizeObserver(entries=>{for(const e of entries)if(e.target===actionLane){stageFrameRect=null;const h=Math.max(48,e.borderBoxSize?.[0]?.blockSize||actionLane.getBoundingClientRect().height);document.documentElement.style.setProperty('--world-actions-height',h+'px');document.body.classList.toggle('lk-actions-wrapped',h>72);}});
  actionLaneSize.observe(actionLane);
  //617 One-pointer and keyboard alternative to a two-finger pinch. No saved preference or mode.
  function syncCameraDistance(){
    const range=$('camera-distance'),firstPerson=cam.fp&&!(player&&player.vkind);
    range.value=String(cam.dist);range.disabled=firstPerson;{const rb=$('camera-distance-reset');if(rb)rb.disabled=firstPerson;}
    $('camera-distance-value').textContent=cam.dist.toFixed(1);
    range.setAttribute('aria-valuetext',cam.dist.toFixed(1)+' camera distance');
    $('camera-distance-help').textContent=firstPerson?'First person on foot: use View to go back to third person.':'Third-person only.';
  }
  { const mm = $('mmenu'); if (mm) mm.addEventListener('scroll', menuFadeSync, { passive: true }); addEventListener('resize', menuFadeSync); }
  $('camera-distance').addEventListener('input',()=>{
    if($('mmenu').hidden||state.stage!=='play'||state.graphicsDown||(cam.fp&&!(player&&player.vkind)))return;
    const value=Number($('camera-distance').value);if(Number.isFinite(value))cam.dist=clamp(value,4.5,Number($('camera-distance').max));
    syncCameraDistance();
  });
  $('camera-distance-reset').addEventListener('click',e=>{e.stopPropagation();try { sfxTick(); } catch (e2) {} /* #549 *//* keep the menu open so the slider is seen moving */if($('mmenu').hidden||state.stage!=='play'||state.graphicsDown||(cam.fp&&!(player&&player.vkind)))return;cam.dist=12;syncCameraDistance();}); /* #122 back to the default distance (12) */
  $('menu-close').onclick=()=>{setMobileMenu(false);$('btn-menu').focus();};
  $('btn-menu').onclick = () => setMobileMenu($('mmenu').hidden);
  $('mmenu').addEventListener('click', e => { if (e.target.closest('button')) setMobileMenu(false); });
  document.addEventListener('click', e => { const m = $('mmenu'); if (!m.hidden && !e.target.closest('#mmenu') && !e.target.closest('#btn-menu')) setMobileMenu(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('mmenu').hidden) {
      setMobileMenu(false); $('btn-menu').focus(); e.preventDefault();
    }
  });
  if (mmenuQ.addEventListener) mmenuQ.addEventListener('change', applyMenuMode);
  applyMenuMode();
{ const rb = $('btn-run'); if (rb) { // #172 a brush or a look-drag must not sprint; a still hold arms after a short rest
  let hold = null, armTimer = 0;
  const paint = on => { state.runTouch = on; rb.classList.toggle('is-on', on); rb.setAttribute('aria-pressed', on ? 'true' : 'false'); };
  const clearHold = () => { hold = null; clearTimeout(armTimer); armTimer = 0; paint(false); };
  state._clearRunHold = clearHold;
  rb.setAttribute('aria-pressed', 'false');
  const sampleOf = ev => { const r = rb.getBoundingClientRect(); return { now: performance.now(), x: ev.clientX, y: ev.clientY, inside: ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom }; };
  const apply = ev => {
    if (!hold || ev.pointerId !== hold.id) return;
    hold.x = ev.clientX; hold.y = ev.clientY;
    const step = stepRunHold(hold, sampleOf(ev));
    hold = step.hold;
    if (hold && hold.cancelled) clearTimeout(armTimer);
    paint(!!step.run);
  };
  const arm = () => { if (!hold || hold.cancelled) return; const now = performance.now(); if (now - hold.t0 < RUN_ARM_MS) { armTimer = setTimeout(arm, RUN_ARM_MS - (now - hold.t0)); return; } apply({ pointerId: hold.id, clientX: hold.x, clientY: hold.y }); };
  rb.addEventListener('pointerdown', ev => { ev.preventDefault(); if ((ev.pointerType === 'mouse' && ev.button !== 0) || worldInputOwned() || hold) return; hold = { id: ev.pointerId, t0: performance.now(), x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY, cancelled: false, armed: false }; try { rb.setPointerCapture(ev.pointerId); } catch { /* pointer already gone */ } clearTimeout(armTimer); armTimer = setTimeout(arm, RUN_ARM_MS); });
  rb.addEventListener('pointermove', apply);
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) rb.addEventListener(t, ev => { if (hold && ev.pointerId === hold.id) clearHold(); });
}
  /* #29 bike stunt: Jump (or B) while riding a motorbike pops a wheelie, then settles; needs some speed, only the rider sees the pitch */
  const wheelie = () => { if (!player || player.vkind !== 'bike' || !player.moving) return false; const t = performance.now(); if (t - (player._wheelAt || -9e3) < 1500) return true; player._wheelAt = t; chime([262, 392], .2, 'square'); return true; };
  const jb = $('btn-jump'); if (jb) { // #172 jump on press, and keep the press briefly if the player is still moving
    let pointerJump = false;
    const requestJump = () => { if (worldInputOwned()) return; if (wheelie()) { state._jumpAt = 0; return; } state._jumpAt = performance.now(); flushJump(state._jumpAt); };
    state._jump = requestJump; /* #1583e the menu entry and the pad swipe call the same action as this button, so a player who cannot make the gesture still jumps */
    jb.addEventListener('pointerdown', ev => { ev.preventDefault(); if ((ev.pointerType === 'mouse' && ev.button !== 0)) return; pointerJump = true; requestJump(); });
    const endPointerJump = () => { if (!pointerJump) return; setTimeout(() => { pointerJump = false; }, 0); }; // click follows pointerup in this task; the flag must still be set then
    addEventListener('pointerup', endPointerJump, true);
    addEventListener('pointercancel', endPointerJump, true);
    jb.addEventListener('click', ev => { ev.preventDefault(); if (!jumpFromClick(pointerJump)) { pointerJump = false; return; } requestJump(); }); // Enter/Space: click with no pointer
  }
  addEventListener('keydown', e => { if ((e.key === 'b' || e.key === 'B') && !e.repeat && !/INPUT|TEXTAREA/.test((e.target && e.target.tagName) || '')) wheelie(); });
  const sb = $('btn-sit'); if (sb) sb.onclick = () => sendEmote('sit'); }
  $('collect-retry').onclick=()=>recoverCollecting();
  $('btn-endtaxi').onclick=()=>{if(['drive','stopped'].includes(state.taxi?.phase))endTaxiRide();else if(state.taxi)cancelTaxi('Taxi cancelled.', 'info');};
  $('btn-look').onclick = () => setPanel('look');
  $('btn-moves').onclick = () => setPanel('look');
  $('btn-view').onclick = () => { toggleFP(); try { sfxToggle(cam.fp); } catch (e) {} }; /* #549 first person is a mode switch and it was silent */
  const recenter=document.createElement('button');recenter.type='button';recenter.className='lk-icon';recenter.id='btn-recenter';recenter.textContent='Center';recenter.setAttribute('aria-label','Center camera behind the direction you face, keeping zoom and view mode');$('btn-view').after(recenter);recenter.onclick=()=>{ try { sfxTick(); } catch (e) {} recenterView(); }; /* #549 a camera nudge is a button press, not a mode: the same tick every other control plays */$('mmenu-settings').append(recenter);
  // Optional page-only scene view: retain safety/status/action controls.
  const sceneDetails=document.createElement('button');sceneDetails.type='button';sceneDetails.id='btn-scene-details';sceneDetails.className='lk-icon';sceneDetails.textContent='Scene text';sceneDetails.setAttribute('aria-label','Hide city goal, landmark hint and movement hints');sceneDetails.setAttribute('aria-pressed','false');$('btn-view').after(sceneDetails);$('mmenu-settings').append(sceneDetails);
  sceneDetails.onclick=()=>{const hidden=document.body.classList.toggle('lk-scene-text-hidden');try { sfxToggle(!hidden); } catch (e) {} /* #549 */sceneDetails.textContent='Scene text';sceneDetails.setAttribute('aria-label',hidden?'Show city goal, landmark hint and movement hints':'Hide city goal, landmark hint and movement hints');sceneDetails.setAttribute('aria-pressed',String(hidden));sceneDetails.setAttribute('aria-label',hidden?'Show city goal, landmark hint and movement hints':'Hide city goal, landmark hint and movement hints');};
  $('btn-monsoon').onclick = () => setMonsoon(!state.monsoon);
  $('btn-ride').onclick = () => {if(document.body.classList.contains('lk-ride-open'))closeRideSheets();else openRideSheet('ride-menu');}; $('btn-calltaxi').onclick = openTaxiPanel; document.querySelectorAll('#ride-menu [data-veh]').forEach(b => { b.onclick = () => toggleRide(b.dataset.veh); });
  $('ride-menu').addEventListener('keydown', ev => { const items = [...$('ride-menu').querySelectorAll('[role="menuitem"]')]; const i = items.indexOf(document.activeElement); if (!items.length) return; if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); const n = i < 0 ? 0 : (i + (ev.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; items[n].focus(); } else if (ev.key === 'Home') { ev.preventDefault(); items[0].focus(); } else if (ev.key === 'End') { ev.preventDefault(); items[items.length - 1].focus(); } }); /* #200 the list is role=menu, so Up/Down/Home/End move between its items; Tab keeps working */
  $('btn-mute').onclick = () => { state.muted = !state.muted; $('btn-mute').textContent = state.muted ? 'Muted' : 'Sound'; if (rainNode) rainNode.g.gain.value = state.muted ? 0 : .12; if (transitNode) transitNode.g.gain.value = state.muted ? 0 : .03; if (state.muted) { try { freezeBeatStop(); } catch (e) {} } /* #1426 a muted site stops the game's beat too */ try { sfxMute(state.muted); } catch (e) {} /* #547 the toggle confirms itself in both directions, after the flip so the falling note is the state it just entered */ };

  { /* list item 34: photo mode */
    const bar = document.createElement('div'); bar.id = 'photo-bar';
    const shut = document.createElement('button'); shut.id = 'btn-shutter'; shut.type = 'button'; shut.setAttribute('aria-label', 'Take photo');
    const done = document.createElement('button'); done.id = 'btn-photo-exit'; done.type = 'button'; done.textContent = 'Done';
    bar.append(shut, done); $('stage').append(bar);
    /* #59 rule-of-thirds guide: a screen overlay only. Default off, not saved, and never drawn into the canvas the shutter reads. */
    const grid = document.createElement('div'); grid.id = 'photo-grid'; grid.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 4; i++) grid.appendChild(document.createElement('span'));
    $('stage').append(grid);
    const gridBtn = document.createElement('button'); gridBtn.id = 'btn-photo-grid'; gridBtn.type = 'button'; gridBtn.textContent = 'Grid';
    gridBtn.setAttribute('aria-pressed', 'false'); gridBtn.setAttribute('aria-label', 'Show rule of thirds grid');
    const setGrid = on => { grid.classList.toggle('is-on', on); gridBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); gridBtn.setAttribute('aria-label', on ? 'Hide rule of thirds grid' : 'Show rule of thirds grid'); };
    gridBtn.onclick = () => setGrid(gridBtn.getAttribute('aria-pressed') !== 'true');
    const setPhoto = on => {
      document.body.classList.toggle('lk-photo', on);
      if (!on) setGrid(false);
      if (on) { try { setPanel('none'); } catch { /* no panel open */ } const m = $('mmenu'); if (m) m.hidden = true; }
    };
    $('btn-photo').onclick = () => setPhoto(true);
    done.onclick = () => setPhoto(false);
    const post = document.createElement('button'); post.id = 'btn-postcard'; post.type = 'button'; post.textContent = 'Postcard'; post.setAttribute('aria-label', 'Save a postcard with the city name');
    bar.insertBefore(post, done); bar.insertBefore(gridBtn, done);
    /* #86: the picture is read on the next frame, so a slow loop looks like a dead tap. Show Saving... immediately. The read itself is unchanged. */
    let snapToken = 0, snapTimer = 0;
    const beginSave = active => {
      const other = active === shut ? post : shut;
      const token = ++snapToken;
      clearTimeout(snapTimer);
      const text = active.textContent, shutName = shut.getAttribute('aria-label'), postName = post.getAttribute('aria-label');
      active.textContent = 'Saving...';
      active.setAttribute('aria-label', 'Saving...');
      active.classList.add('is-saving');
      active.disabled = true;
      other.disabled = true;
      let settled = false;
      const restore = () => {
        if (settled || token !== snapToken) return;
        settled = true;
        clearTimeout(snapTimer);
        active.textContent = text;
        active.classList.remove('is-saving');
        shut.setAttribute('aria-label', shutName);
        post.setAttribute('aria-label', postName);
        shut.disabled = false;
        post.disabled = false;
      };
      snapTimer = setTimeout(restore, 8000);
      return restore;
    };
    const snap = (postcard, restore) => { state._snapCb = async raw => {
      try {
        if (!raw) { refuse('Could not take the photo', 'photo'); return; }
        let blob = raw; if (postcard) { try { blob = await makePostcard(raw, placeName(state.city)) || raw; } catch { blob = raw; } }
        const file = new File([blob], postcard ? 'vagro-postcard.png' : 'vagro-photo.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Vagro' }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
        const url = URL.createObjectURL(blob), l = document.createElement('a'); l.href = url; l.download = file.name; l.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
        pushToast(postcard ? 'Postcard saved to your device' : 'Photo saved to your device', 'photo', true);
      } finally { restore(); }
    }; };
    shut.onclick = () => { if (shut.disabled || post.disabled) return; snap(false, beginSave(shut)); };
    post.onclick = () => { if (shut.disabled || post.disabled) return; snap(true, beginSave(post)); };
  }
  { const clipRec = createClipRecorder({ canvas: $('canvas'), cam, toast: pushToast, audioTrack: clipAudioTrack }); let clipTicker = 0;
    /* #38 clip preview: optional (Settings, off by default) review step with Save / Discard */
    const showClipPreview = (file, blob) => {
      const url = URL.createObjectURL(blob), box = document.createElement('div'); box.className = 'lk-clipprev'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Clip preview');
      const v = document.createElement('video'); v.src = url; v.controls = true; v.loop = true; v.muted = true; v.playsInline = true; v.autoplay = true;
      const row = document.createElement('div'), save = document.createElement('button'), drop = document.createElement('button');
      save.type = drop.type = 'button'; save.className = 'lk-btn lk-btn-gold'; drop.className = 'lk-btn lk-btn-ghost'; save.textContent = 'Save'; drop.textContent = 'Discard';
      const close = () => { box.remove(); URL.revokeObjectURL(url); };
      save.onclick = async () => { save.disabled = true; const how = await clipRec.deliver(file, blob); close(); if (how === 'saved') pushToast('Clip saved to your device', 'clip', true); else if (how === 'shared') pushToast('Clip shared', 'clip', true); };
      drop.onclick = close; row.append(save, drop); box.append(v, row); document.body.appendChild(box);
    };

    if (!pickClipMime()) $('btn-clip').hidden = true;
    { let hornT = 0; const honk = () => { const t = Date.now(); if (t - hornT < 350 || !player || !player.vkind || FLYK.has(player.vkind)) return; hornT = t; chime(player.vkind === 'bike' ? [1760, 1760] : [349, 440], .32, 'square'); };
      $('btn-horn').addEventListener('pointerdown', e => { e.preventDefault(); honk(); });
      addEventListener('keydown', e => { if ((e.key === 'h' || e.key === 'H') && !e.repeat && !/INPUT|TEXTAREA/.test((e.target && e.target.tagName) || '')) honk(); }); }
    $('btn-clip').onclick = () => {
      if (!clipRec.recording) {
        const clipLen = Number(prefGet('cliplen', '30')) || 30; const ok = clipRec.start((how, pfile, pblob) => { clearInterval(clipTicker); $('btn-clip').classList.remove('lk-on'); document.body.classList.remove('lk-recording'); $('btn-clip').textContent = 'Record';
          if (how === 'preview') { showClipPreview(pfile, pblob); return; }
          if (how === 'saved') pushToast('Clip saved to your device', 'clip', true);
          else if (how === 'shared') pushToast('Clip shared', 'clip', true); }, clipLen * 1000, prefGet('clipstyle', 'cine'), prefGet('clippreview', '0') === '1');
        if (ok) { sfxShutter(true); /* #198 batch 6 */ $('btn-clip').classList.add('lk-on'); document.body.classList.add('lk-recording');
          const ct0 = Date.now();
          clipTicker = setInterval(() => { const left = clipLen - Math.floor((Date.now() - ct0) / 1000); $('btn-clip').textContent = left > 0 ? left + 's' : 'Record'; if (left <= 0) clearInterval(clipTicker); }, 500);
          pushToast('Recording ' + clipLen + 's clip - cinematic shots on', 'clip', true); }
      } else { sfxShutter(false); clipRec.stop(); } /* #198 batch 6 */
    };
    window.__lkClip = clipRec; }
  if (prefGet('muted', '0') === '1' && !state.muted) $('btn-mute').onclick();
  /* Full screen: iPhone Safari has no element fullscreen, so the button hides there instead of doing nothing. Uses the webkit prefix where it exists; label follows the state. */
  { const de = document.documentElement, fb = $('btn-full'), reqF = de.requestFullscreen || de.webkitRequestFullscreen, exF = document.exitFullscreen || document.webkitExitFullscreen, isF = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    if (fb) { if (!reqF) { fb.hidden = true; fb.style.display = 'none'; } else {
      fb.onclick = () => { try { const r = isF() ? exF.call(document) : reqF.call(de); if (r && r.catch) r.catch(() => { fb.textContent = 'Not allowed'; setTimeout(() => { fb.textContent = isF() ? 'Exit' : 'Fullscreen'; }, 1800); }); } catch { /* not allowed here */ } };
      const sync = () => { fb.textContent = isF() ? 'Exit' : 'Fullscreen'; fb.setAttribute('aria-label', isF() ? 'Exit full screen' : 'Full screen'); try { sfxToggle(isF()); } catch (e) {} /* #549 only on a real change: the event fires when the browser granted it, so a refusal stays silent rather than lying about the mode */ };
      document.addEventListener('fullscreenchange', sync); document.addEventListener('webkitfullscreenchange', sync); } } }
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => setPanel('none'));
  $('look-save').onclick = saveLook;
  $('look-filter').onclick=()=>{lookPlaceOnly=!lookPlaceOnly;renderWardrobe();};
  $('look-motion').onclick=e=>{const b=e.target.closest('[data-preview-motion]');if(!b)return;lookMotion=b.dataset.previewMotion;for(const btn of $('look-motion').children){const on=btn===b;btn.classList.toggle('is-on',on);btn.setAttribute('aria-pressed',String(on));}};

  // ambient world behind intro: spawn a temp camera focus mid-map
  /* #291 no local items: every collectible is a server slot */
  spawnPlayer(-20, districtZone(3).zc + 8);
  requestAnimationFrame(loop);
  setStage('onboard'); /* #163 one card for everyone: the handler above decides whether it is a join or a resume */
  /* #280 the loading screen closes here, on this stack, rather than from a poll that waits behind the world build */
  try { if (window.__bootCardReady) window.__bootCardReady(); } catch {}
}
/* ---------- Voice (WebRTC mesh, opt-in) ---------- */
const ICE = [{ urls: 'stun:stun.cloudflare.com:3478' }]; // fallback until /api/voice-ice answers; the endpoint adds TURN relays so mobile/carrier-grade NAT pairs can connect
const V = { on: false, stream: null, peers: new Map(), muted: false, blocked: new Set(), timer: null, members: [], listenOnly: false, hearSet: new Set(), inSet: new Set(), ac: null, pan: new Map(), lisT: null, ice: null, hearMax: 12, resumeHook: false, transport: null, lk: null, lkAudio: new Map(), scope: 'global', room: null }; /* transport: 'livekit' = media via LiveKit Cloud SFU (Dec 1), 'p2p' = WebRTC mesh fallback; our server stays source of truth for membership/mute/block/report. scope: 'global' (world room) or 'area' (same-city room, Dec 1) */
try { const s = localStorage.getItem('lk.voice.scope'); if (s === 'area' || s === 'global') V.scope = s; } catch {}
try { JSON.parse(localStorage.getItem('lk.voice.blocked') || '[]').forEach(x => V.blocked.add(x)); } catch {}
/* #77 per-player volume: 100, 65 or 35 percent, remembered on this device */
V.vol = new Map(); try { Object.entries(JSON.parse(localStorage.getItem('lk.voice.vol') || '{}')).forEach(([k, v]) => { if ([.35, .65].includes(v)) V.vol.set(k, v); }); } catch {}
const voiceVol = id => V.vol.get(String(id)) || 1;
const vApi = (p, body) => api('/players/' + state.account.playerId + '/voice' + p + '?tab=' + encodeURIComponent(TAB_ID), body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
/* #1378 the transport has to be known before the room is entered, not after, so the fetch that learns it is kept as a
   promise the join can wait on. The old line fired and forgot: a join that started before it landed saw V.transport null
   and went ahead with no media path at all. */
let _voiceTransportP = null;
function voiceTransport() {
  if (V.transport) return Promise.resolve(V.transport);
  if (!_voiceTransportP) _voiceTransportP = fetch('/api/voice-ice').then(r => r.ok ? r.json() : null).then(c => { if (c && Array.isArray(c.iceServers) && c.iceServers.length) V.ice = c.iceServers; if (c && c.transport) V.transport = c.transport; return V.transport; })
    .catch(() => { _voiceTransportP = null; return null; }); /* a failed fetch is not remembered: the next attempt asks again, so a dropped network does not disable voice for the session */
  return _voiceTransportP;
}
function voiceWire() {
  voiceTransport(); /* prefetch; the join awaits this same promise */
  fetch('/api/health').then(r => r.json()).then(h => { $('btn-voice').hidden = !h.voice; $('btn-mic').hidden = !h.voice; SOCIAL_ON = h.social === true;PAIR_UI_ON=h.pairVoice===true&&h.voice===true;$('btn-messages').hidden=!SOCIAL_ON;if(SOCIAL_ON&&h.dmRetentionDays)$('dm-retention').textContent='Messages are stored as readable text on the server and expire after '+h.dmRetentionDays+' days. Backups may keep copies longer.'; { const vb = document.getElementById('voice-blocked'); if (vb) vb.hidden = !SOCIAL_ON; } if (h.voiceMax) $('voice-max-n').textContent = h.voiceMax; }).catch(() => {});
  $('voice-scope-area').onclick = () => voiceSetScope('area');
  $('voice-scope-global').onclick = () => voiceSetScope('global');
  /* voice-test: a short two-note beep from this tap, which also unlocks blocked playback (iOS) */
  $('voice-test').onclick = () => { try {
    if (V.lk && V.lk.startAudio) V.lk.startAudio().catch(() => {});
    for (const a of V.lkAudio.values()) a.el.play().catch(() => {});
    const AC = window.AudioContext || window.webkitAudioContext, ac = new AC(); ac.resume().catch(() => {});
    [[523, 0], [784, .22]].forEach(([f, t]) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.0001, ac.currentTime + t); g.gain.exponentialRampToValueAtTime(.2, ac.currentTime + t + .03); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + t + .2); o.connect(g); g.connect(ac.destination); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + .22); });
    setTimeout(() => { try { ac.close(); } catch {} }, 900);
    pushToast('Did you hear two beeps? If not, turn up your phone volume and check the silent switch.', 'voice', true);
    const tb = $('voice-test'); tb.textContent = 'Two beeps? If not, turn up volume and check the silent switch.' + (state.muted ? ' Game sound is Off, but this voice test still plays.' : '') + ' Tap to test again.'; clearTimeout(tb._t); tb._t = setTimeout(() => { tb.textContent = 'Test my sound'; }, 8000);
  } catch { refuse('This browser could not play a test sound.', 'voice'); } };
  $('voice-join').onclick = () => voiceJoin(false);
  $('voice-listen').onclick = () => voiceJoin(true);
  { const dl = $('voice-denied-listen'); if (dl) dl.onclick = () => { $('voice-denied').hidden = true; voiceJoin(true); }; } /* Vesper QA: mic blocked offers listen-only right in the panel */
  $('voice-cancel').onclick = () => voiceLeave();
  $('voice-leave').onclick = () => voiceLeave(); $('voice-tap').onclick = voiceTap;
  $('btn-mic').onclick = () => micToggle(); micBtnRender(); voiceScopeRender();
  $('voice-mute').onclick = () => { V.muted = !V.muted; if (V.stream) V.stream.getAudioTracks().forEach(t => t.enabled = !V.muted); if (V.lk) V.lk.localParticipant.setMicrophoneEnabled(!V.muted).catch(() => {}); voiceRender(); };
}
function micBtnRender() { // on-screen voice toggle (tap to talk, tap again to mute; mic off until tapped)
  const b = $('btn-mic'); if (!b) return;
  const live = V.on && !V.listenOnly, on = live && !V.muted;
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
  b.setAttribute('aria-label', on ? 'Voice live: your microphone is on. Tap to mute.' : (live ? 'Voice muted. Tap to unmute.' : 'Voice: tap to join the world voice room and talk'));
  b.setAttribute('data-caption', on ? 'LIVE · TAP TO MUTE' : (live ? 'MUTED · TAP TO UNMUTE' : 'TAP TO TALK'));
  b.classList.toggle('lk-mic-live', on);
  b.classList.toggle('lk-mic-muted', live && V.muted);
  if (!on) b.classList.remove('lk-mic-speaking');
}
async function micToggle() {
  if (!state.account || !state.account.token) { refuse('Join the game first'); return; }
  if (!window.RTCPeerConnection) { refuse('This browser does not support voice chat.'); return; }
  if (V.busy) return;
  if (!V.on) { await voiceJoin(false); }
  else if (V.listenOnly) {
    const session=voiceSession,city=state.city,gen=state._cityGen;
    const current=()=>session===voiceSession&&city===state.city&&gen===state._cityGen&&!state.transit&&V.on&&V.listenOnly;
    V.busy = true;
    try { // preflight permission BEFORE leaving: a denied upgrade must keep the listen-only session and never claim the mic
      let probe = null;
      try { probe = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
      catch { if(current())pushToast('Microphone not allowed. Still listening.'); return; }
      probe.getTracks().forEach(t => t.stop());
      if(!current())return;
      try { await vApi('/leave', {}); } catch {}
      if(!current())return;
      voiceCleanup();
    } finally { if(session===voiceSession)V.busy = false; }
    await voiceJoin(false);
  }
  else { V.muted = !V.muted; if (V.stream) V.stream.getAudioTracks().forEach(t => t.enabled = !V.muted); if (V.lk) V.lk.localParticipant.setMicrophoneEnabled(!V.muted).catch(() => {}); voiceRender(); }
  micBtnRender();
}
let voiceSession=0,voicePendingJoin=null;
function voiceMinutesRefresh() { /* Vesper QA: show the shared free voice allowance so nobody wonders why voice rests */
  fetch('/api/health').then(r => r.json()).then(h => { const el = $('voice-minutes'); if (!el || !h.voiceMinuteCap) return; el.hidden = false; el.textContent = 'Free voice this month: ' + Math.min(h.voiceMinutes || 0, h.voiceMinuteCap) + ' of ' + h.voiceMinuteCap + ' minutes used by everyone.'; }).catch(() => {});
}
function voiceJoinUi(){
 const pending=!!V.joining,leaving=!!V.leaving,el=$('voice-join-status');
 $('voice-join').disabled=$('voice-listen').disabled=pending||leaving;
 el.hidden=!pending&&!leaving&&!V.captureMessage;el.textContent=leaving?'Finishing voice exit. Microphone is off.':V.joining==='permission'?'Waiting for microphone permission. You can cancel here.':pending?'Joining the voice room. You can cancel here.':V.captureMessage||'';
 $('voice-cancel').hidden=!pending||leaving;
}
function voiceWatchCapture(stream,session){
 const tracks=stream.getAudioTracks();
 const ended=()=>{if(session!==voiceSession||V.stream!==stream)return;voiceLeave();V.captureMessage='Microphone stopped. You left voice. Rejoin or choose Listen only.';voiceJoinUi();};
 for(const t of tracks)t.addEventListener('ended',ended);
 V.captureCleanup=()=>{for(const t of tracks)t.removeEventListener('ended',ended);};
 if(tracks.some(t=>t.readyState==='ended'))ended();
}
async function voiceJoin(listenOnly) {
  if(state._positionSuppressed){pushToast('Another tab is driving this account. Park there before joining voice here.');return;}
  if (!state.account || !state.account.token) { refuse('Join the game first'); return; }
  if (!window.RTCPeerConnection) { refuse('This browser does not support voice chat.'); return; }
  if (!listenOnly && !(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) { refuse('Microphone is not available here. You can join listen-only.'); return; }
  if(V.leaving){refuse('Finishing voice exit. Try again in a moment.');return;}
  if (V.busy) return; // a join/upgrade is already in flight - never double-join
  V.busy = true;
  const session=++voiceSession;
  V.captureMessage=null;V.joining=listenOnly?'room':'permission';voiceJoinUi();
  try {
  V.listenOnly = listenOnly; V.muted = false;
  if (!listenOnly) {
    try { const stream=await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false, channelCount: 1, latency: 0 } });if(session!==voiceSession){stream.getTracks().forEach(t=>t.stop());return;}V.stream=stream;voiceWatchCapture(stream,session);if(session!==voiceSession)return; }
    catch { if(session===voiceSession){pushToast('Microphone not allowed. You can join listen-only.');const dn=$('voice-denied');if(dn){dn.hidden=false;state.panel!=='voice'&&typeof setPanel==='function'&&setPanel('voice');}} return; }
  }
  if(state._positionSuppressed){voiceCleanup();pushToast('Another tab is driving this account. Microphone stopped here.');return;}
  V.joining='room';voiceJoinUi();
  let jr;
  try { const pending=vApi('/join', { listenOnly, tab: TAB_ID, scope: V.scope, city: state.city });voicePendingJoin=pending;try{jr=await pending;}finally{if(voicePendingJoin===pending)voicePendingJoin=null;} } catch (e) { if(session===voiceSession){ /* #1395 the join's refusal is a sentence, and it is heard: e.message on its own is the server's words on a 4xx and "api 502" or "Failed to fetch" otherwise */ refuse(refusalText(e, 'Could not join the voice room. Try again.'), 'voice');voiceCleanup();}return; }
  if(session!==voiceSession)return;
  if (jr && jr.hear) { V.hearSet = new Set(jr.hear); V.inSet = new Set(jr.inbound || []); } if (jr && jr.room) V.room = jr.room;
  try { if (!V.ac && (window.AudioContext || window.webkitAudioContext)) { V.ac = new (window.AudioContext || window.webkitAudioContext)(); const ac=V.ac;ac.onstatechange=()=>{if(V.ac===ac&&V.on)voiceRender();};if (V.ac.state === 'suspended') V.ac.resume().catch(() => {}); } } catch {}
  /* #1378 there is one media path and it is LiveKit. The old code read the transport only to decide which cue to play, so a
     server reporting anything else - or a client whose /api/voice-ice had not landed yet - marked the player in the room,
     showed the live panel and played "you joined", with no audio in either direction: the mesh path was removed when it
     exposed player IP addresses, so there was nothing else to attach to. A player sat in a room nobody could hear while the
     panel said they were in it. Ask the transport before the room is entered and refuse if it is not one we can carry media
     on - a join that cannot work is a refusal, not a silent no-op. */
  const transport = await voiceTransport();
  if (session !== voiceSession) return;
  if (transport !== 'livekit') { voiceCleanup(); refuse('Voice is unavailable right now. Text chat still works.', 'voice'); return; }
  V.on = true; $('voice-intro').hidden = true; $('voice-live').hidden = false; voiceScopeRender();
  /* #1359 the join cue plays after the join is known to have worked, not before it is attempted. It used to sit on the line
     above, so a failed LiveKit join played the rising "you joined" figure and then the door-shut note from the failure - the
     player heard yes and no for one tap. */
  { try { await voiceLiveKitJoin(session, listenOnly); sfxVoice(true); } catch (e) { if (session === voiceSession) { const msg = /resting/.test(String(e && e.message)) ? 'Voice is resting for this month.' : refusalText(e, 'Voice service unavailable. Try again soon.'); /* #1386 the server's sentence when it has one, the generic line otherwise */ voiceCleanup(); refuse(msg); /* #1357 the player tapped Join voice and it did not happen; the message is built in a variable, so no scan could see it */ return; } } } /* no peer-to-peer fallback: that path exposed player IP addresses */
  if (V.stream) voiceLevelWatch(V.stream, session);
  clearInterval(V.timer); V.timer = setInterval(voicePoll, 1000); clearInterval(V.st); V.st = setInterval(voiceStats, 2000); voicePoll();
  if (!V.resumeHook) { V.resumeHook = true; const resumeAudio = () => { if (!V.on) return; if (V.ac && (V.ac.state === 'suspended' || V.ac.state === 'interrupted')) V.ac.resume().catch(() => {}); for (const p of V.peers.values()) if (p.audio) p.audio.play().catch(() => {}); for (const a of V.lkAudio.values()) a.el.play().catch(() => {}); }; document.addEventListener('touchend', resumeAudio, { passive: true }); document.addEventListener('click', resumeAudio); } // mobile browsers can re-suspend audio after the join gesture; any later tap revives it
  } finally { if(session===voiceSession){V.busy=false;V.joining=null;voiceJoinUi();} }
}
function voiceLkSpatial(pos, me) { /* positional volume: full within 10 m, fading to 20% at 80 m; unknown spots stay at full */
  const mp = pos && pos[me]; if (!mp) return;
  for (const [id, a] of V.lkAudio) { const p = pos[id]; let g = 1; if (p) { const d = Math.hypot(p[0] - mp[0], p[1] - mp[1]); g = d <= 10 ? 1 : Math.max(0.2, 1 - 0.8 * (d - 10) / 70); } a.el.volume = Math.max(0, Math.min(1, voiceVol(id) * g)); }
}
function voiceIdleCheck(members, me) { /* usage guard: leave after 3 min alone, 6 min with nobody speaking, or 2 min with the tab hidden; each free minute counts */
  const now = Date.now(); if (!V.idle) V.idle = { quiet: now, alone: now, hidden: 0 };
  const others = (members || []).filter(m => m.id !== me).length;
  if (others > 0) V.idle.alone = now;
  if (V.speaking || V.lkSpoke && now - V.lkSpoke < 1000) V.idle.quiet = now;
  if (document.hidden) { if (!V.idle.hidden) V.idle.hidden = now; } else V.idle.hidden = 0;
  const why = now - V.idle.alone > 180000 ? 'alone' : now - V.idle.quiet > 360000 ? 'quiet' : V.idle.hidden && now - V.idle.hidden > 120000 ? 'hidden' : '';
  if (why) { voiceLeave().then(() => pushToast('Left voice after a quiet spell. Tap Voice to rejoin.')); }
}
async function voiceLiveKitJoin(session, listenOnly) { /* LiveKit SFU media path (Dec 1): one global room; membership, block and report stay on our server; playback through the same proven <audio> element path */
  if (!window.LivekitClient) { /* #59 loaded on first use instead of at page start (saves 139 KB br on first load) */
    await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = '/vendor/livekit-client.umd.min.js'; sc.onload = ok; sc.onerror = () => no(new Error('LiveKit client not loaded')); document.head.appendChild(sc); });
  }
  if (!window.LivekitClient) throw new Error('LiveKit client not loaded');
  const tk = await vApi('/livekit-token', { listenOnly: !!listenOnly });
  if (session !== voiceSession || !tk || !tk.token) throw new Error('no LiveKit token');
  const room = new LivekitClient.Room({ adaptiveStream: false, dynacast: false, publishDefaults: { dtx: true, red: false, audioBitrate: 64000 } }); /* dtx on, RED off, 64kbps Opus: low-latency speech */
  V.lk = room;
  room.on(LivekitClient.RoomEvent.TrackSubscribed, (track, pub, participant) => {
    if (track.kind !== 'audio') return;
    const id = String(participant.identity);
    const old = V.lkAudio.get(id); if (old) { try { old.el.remove(); } catch {} V.lkAudio.delete(id); }
    const el = track.attach(); el.autoplay = true; el.setAttribute('playsinline', ''); el.muted = V.blocked.has(id); el.volume = voiceVol(id);
    document.body.appendChild(el);
    V.lkAudio.set(id, { el, track });
    el.play().catch(() => {}); /* a failed autoplay is revived by the tap-resume hook and voiceTap */
    voiceRender();
  });
  room.on(LivekitClient.RoomEvent.TrackUnsubscribed, (track, pub, participant) => {
    const id = String(participant.identity), a = V.lkAudio.get(id);
    if (a) { try { track.detach(a.el); a.el.remove(); } catch {} V.lkAudio.delete(id); }
    voiceRender();
  });
  /* voice-fix: iOS/Safari can block playback; room.startAudio() on the next tap unlocks it, and a watchdog replays any paused remote element */
  room.on(LivekitClient.RoomEvent.AudioPlaybackStatusChanged, () => { if (!room.canPlaybackAudio) pushToast('Tap anywhere to hear voice'); });
  if (!V.lkWatch) V.lkWatch = setInterval(() => { if (!V.on || !V.lk) return; for (const x of V.lkAudio.values()) { if (x.el.paused) x.el.play().catch(() => {}); } if (!V.lk.canPlaybackAudio) { /* needs a gesture */ } }, 2500);
  { const unlock = () => { try { if (V.lk === room && !room.canPlaybackAudio) room.startAudio().catch(() => {}); } catch {} }; document.addEventListener('touchend', unlock, { passive: true }); document.addEventListener('click', unlock); }
  room.on(LivekitClient.RoomEvent.Disconnected, () => { if (V.lk === room && V.on) pushToast('Voice connection dropped. Leave and rejoin voice.'); });
  room.on(LivekitClient.RoomEvent.ActiveSpeakersChanged, sp => { if (sp && sp.length) V.lkSpoke = Date.now(); });
  V.idle = null;
  await room.connect(tk.url, tk.token);
  if (session !== voiceSession) { try { room.disconnect(); } catch {} if (V.lk === room) V.lk = null; throw new Error('stale session'); }
  if (!listenOnly && V.stream) { const mt = V.stream.getAudioTracks()[0]; if (mt) await room.localParticipant.publishTrack(mt, { source: LivekitClient.Track.Source.Microphone }); }
  fetch('/api/voice-diag', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ s: 'lk-connected', pan: 'el', ael: listenOnly ? 'listen' : 'pub' }) }).catch(() => {});
}
function voiceAloneText() { return V.scope === 'area' ? 'You are in the Area room for ' + String(state.city || '').replace(/-/g, ' ') + '. Nobody else is here yet. Friends must pick Area too and be in the same city. Global is the shared room.' : 'You are in the room. Waiting for someone else to join.'; }
function voiceScopeLabel() { return V.scope === 'area' ? 'Area (' + String(state.city || '').replace(/-/g, ' ') + ')' : 'Global'; }
function voiceScopeRender() { /* Area/Global switch (Dec 1): gold marks the active scope */
  const a = $('voice-scope-area'), g = $('voice-scope-global'); if (!a || !g) return;
  a.className = 'lk-btn ' + (V.scope === 'area' ? 'lk-btn-gold' : 'lk-btn-ghost');
  g.className = 'lk-btn ' + (V.scope === 'global' ? 'lk-btn-gold' : 'lk-btn-ghost');
  a.textContent = 'Area'; g.textContent = 'Global';
}
async function voiceSetScope(scope) { /* switching rooms while live is a clean leave+join in the same mic mode; no new permission prompt since the session restarts */
  if (V.scope === scope || V.busy || V.leaving) return;
  V.scope = scope; try { localStorage.setItem('lk.voice.scope', scope); } catch {}
  voiceScopeRender();
  if (!V.on) return;
  const wasListen = V.listenOnly;
  await voiceLeave();
  await voiceJoin(wasListen);
}
function voiceCleanup() {
  voiceSession++;V.joining=null;V.pollStale=false;
  if(V.captureCleanup){V.captureCleanup();V.captureCleanup=null;}
  clearInterval(V.timer); V.timer = null; clearInterval(V.st); V.st = null; V.on = false; V.busy = false;
  clearInterval(V.lisT); V.lisT = null;
  for (const id of [...V.pan.keys()]) voiceDetach(id);
  for (const [id, p] of V.peers) { try { p.pc.close(); } catch {} if (p.audio) p.audio.remove(); }
  V.peers.clear(); V.hearSet = new Set(); V.inSet = new Set();
  if (V.lk) { try { V.lk.disconnect(); } catch {} V.lk = null; }
  for (const a of V.lkAudio.values()) { try { a.el.remove(); } catch {} } V.lkAudio.clear();
  V.speaking = false; if (V.levelTimer) { clearInterval(V.levelTimer); V.levelTimer = null; } if (V.levelCleanup) { V.levelCleanup(); V.levelCleanup = null; }
  if (V.ac) { try { V.ac.close(); } catch {} V.ac = null; }
  if (V.stream) { V.stream.getTracks().forEach(t => t.stop()); V.stream = null; }
  $('voice-intro').hidden = false; $('voice-live').hidden = true; $('btn-voice').textContent = 'Voice'; micBtnRender();voiceJoinUi();
}
async function voiceLeave() { if(V.leaving)return;const pending=voicePendingJoin,wasOn=V.on;V.leaving=true;voiceCleanup();if(wasOn)sfxVoice(false); /* #198 batch 6 */try { if(pending){try{await pending;}catch{}}await vApi('/leave', {}); } catch {}finally{V.leaving=false;voiceJoinUi();} }
let voiceGenSeq = 0;
function voiceAttach(id, p, stream) { /* global voice (Dec 1): every audible peer plays at full level. Playback is a plain <audio> element: Web Audio MediaStreamSource->destination is silent on iOS Safari and some mobile browsers even with a running AudioContext, which was the Dec 1 silent-voice bug (ICE connected, rx flowed, nothing heard). */
  if(!V.on||V.peers.get(id)!==p)return;
  if (!p.audio) { p.audio = document.createElement('audio'); p.audio.autoplay = true; p.audio.setAttribute('playsinline', ''); document.body.appendChild(p.audio); }
  p.audio.srcObject = stream; p.audio.muted = V.blocked.has(id); p.audio.volume = voiceVol(id); p.attachPath = 'el';
  p.audio.play().then(() => { if(!V.on||V.peers.get(id)!==p)return;p.needTap = false; voiceRender(); }).catch(() => { if(!V.on||V.peers.get(id)!==p)return;p.needTap = true; voiceRender(); });
}
function voiceDetach(id) { const n = V.pan.get(id); if (n) { try { n.src.disconnect(); if (n.pan) n.pan.disconnect(); n.g.disconnect(); } catch {} V.pan.delete(id); } }
function voiceClosePeer(id) { const p = V.peers.get(id); if (!p) return; voiceDetach(id); try { p.pc.close(); } catch {} if (p.audio) p.audio.remove(); V.peers.delete(id); }
function voiceDiag(s, p) { // outcome + network path only: no audio, no ids, no addresses
  (async () => {
    let pair = '';
    try {
      const st = await p.pc.getStats(); let cp = null, loc = null, rem = null;
      st.forEach(r => { if (r.type === 'candidate-pair' && r.state === 'succeeded' && (r.nominated || !cp)) cp = r; });
      if (cp) { st.forEach(r => { if (r.id === cp.localCandidateId) loc = r; if (r.id === cp.remoteCandidateId) rem = r; });
        pair = (loc ? loc.candidateType : '?') + '>' + (rem ? rem.candidateType : '?'); }
    } catch {}
    let idOf = null; for (const [pid, pp] of V.peers) if (pp === p) { idOf = pid; break; }
    fetch('/api/voice-diag', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ s, ice: p.pc.iceConnectionState, ms: Date.now() - p.t0, role: p.lower ? 'caller' : 'callee', pair, gather: p.gather ? [...p.gather].join('+') : '', rx: p.rx || 0, ac: V.ac ? V.ac.state : 'none', pan: pOf ? (pOf.attachPath || 'none') : 'none', ael: p.audio ? (p.audio.paused ? 'paused' : 'playing') : 'none' }) }).catch(() => {});
  })();
}
function voiceTuneSdp(desc) { /* low-latency Opus (Dec 1): 10ms frames, in-band FEC, DTX in silence, mono, 64kbps cap. fmtp/ptime-only edits; caller falls back to untouched SDP if a browser rejects the rewrite. */
  if (!desc || !desc.sdp) return desc;
  try {
    const pts = [];
    desc.sdp.split('\r\n').forEach(l => { const m = /^a=rtpmap:(\d+) opus\//.exec(l); if (m) pts.push(m[1]); });
    if (!pts.length) return desc;
    const hasPtime = /^a=ptime:/m.test(desc.sdp);
    const drop = /^(minptime|useinbandfec|usedtx|stereo|sprop-stereo|maxaveragebitrate)=/;
    const out = [];
    desc.sdp.split('\r\n').forEach(l => {
      if (/^a=ptime:/.test(l)) { out.push('a=ptime:10'); return; }
      const m = /^a=fmtp:(\d+) (.*)$/.exec(l);
      if (m && pts.includes(m[1])) {
        const kept = m[2].split(';').map(s => s.trim()).filter(s => s && !drop.test(s));
        out.push('a=fmtp:' + m[1] + ' ' + kept.concat(['minptime=10','useinbandfec=1','usedtx=1','stereo=0','sprop-stereo=0','maxaveragebitrate=64000']).join(';'));
        if (!hasPtime) out.push('a=ptime:10');
        return;
      }
      out.push(l);
    });
    return { type: desc.type, sdp: out.join('\r\n') };
  } catch { return desc; }
}
function voicePeer(id, gen, lower) {
  const session=voiceSession;
  const pc = new RTCPeerConnection({ iceServers: window.LW_VOICE_ICE || V.ice || ICE, iceTransportPolicy: window.LW_VOICE_FORCE_RELAY ? 'relay' : 'all' });
  const p = { pc, audio: null, state: 'new', pending: [], gen, rgen: 0, lower, t0: Date.now(), rx: 0, rxAt: 0, flowing: false, needTap: false, diag: false, audible: V.hearSet.has(id), trackStream: null, gather: new Set() };
  V.peers.set(id, p);
  const current=()=>V.on&&session===voiceSession&&V.peers.get(id)===p;
  try { if (V.stream) V.stream.getTracks().forEach(t => pc.addTrack(t, V.stream)); else pc.addTransceiver('audio', { direction: 'recvonly' }); }
  catch(e){if(V.peers.get(id)===p)V.peers.delete(id);try{pc.close();}catch{}throw e;}
  const send = data => {if(!current())return;return vApi('/signal', { to: id, data: Object.assign({ g: p.gen, f: p.rgen }, data) }).catch(() => {});};
  p.send = send;
  pc.onicecandidate = e => { if (e.candidate) { p.gather.add(e.candidate.type || 'unknown'); send({ c: e.candidate }); } };
  pc.onconnectionstatechange = () => { if(!current())return;p.state = pc.connectionState; if (!p.diag && (p.state === 'connected' || p.state === 'failed')) { p.diag = true; voiceDiag(p.state, p); if (p.state === 'connected') setTimeout(() => { if (current() && p.pc.connectionState === 'connected') voiceDiag('flow', p); }, 8000); } voiceRender(); };
  pc.ontrack = e => {
    if(!current())return;
    try { for (const rc of p.pc.getReceivers()) { if ('playoutDelayHint' in rc) rc.playoutDelayHint = 0; if ('jitterBufferTarget' in rc) rc.jitterBufferTarget = 0; if ('jitterBufferDelayHint' in rc) rc.jitterBufferDelayHint = 0; } } catch {} /* minimum receive-side buffering; unsupported properties skipped */
    const stream = e.streams[0] || new MediaStream([e.track]);
    p.trackStream = stream;
    if (p.audible) voiceAttach(id, p, stream); // inbound-only peers send us nothing we play; the connection exists so they hear us
  };
  return p;
}
async function voiceStats() {
  const session=voiceSession;
  for (const [id, p] of V.peers) {
    if (p.pc.connectionState !== 'connected') continue;
    try {
      const st = await p.pc.getStats(); if(!V.on||session!==voiceSession||V.peers.get(id)!==p)return; let rx = 0;
      st.forEach(r => { if (r.type === 'inbound-rtp' && (r.kind || r.mediaType) === 'audio') rx += r.bytesReceived || 0; });
      if (rx > p.rx) p.rxAt = Date.now(); p.rx = rx; p.flowing = Date.now() - p.rxAt < 4000 && rx > 0;
    } catch {}
  }
  if(V.on&&session===voiceSession)voiceRender();
}
async function voicePoll() {
  if (!V.on || V.busy) return;
  const session=voiceSession;
  V.busy = true;
  try { await voicePollInner(); } catch {} finally { if(session===voiceSession)V.busy = false; }
}
async function voicePollInner() {
  const session=voiceSession,city=state.city,gen=state._cityGen;
  const current=()=>V.on&&session===voiceSession&&city===state.city&&gen===state._cityGen; //299 each async negotiation continuation belongs to this room visit
  let r;
  const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),10000);
  try { r = await api('/players/'+state.account.playerId+'/voice?tab='+encodeURIComponent(TAB_ID),{signal:abort.signal}); }
  catch (e) { if(current()){if(e.status===409){voiceCleanup();pushToast(/voice room is full/.test(e.message)?e.message:'You left the voice room (connection paused too long). Tap Voice to rejoin.');}else{V.pollStale=true;voiceRender();}}return; }
  finally {clearTimeout(timeout);}
  if(!V.on||session!==voiceSession)return;
  if (V.scope === 'area' && city !== state.city) { const wasListen = V.listenOnly; setTimeout(() => { if (V.on && !V.leaving) voiceLeave().then(() => voiceJoin(wasListen)); }, 0); return; } /* area room follows the player across city travel: clean leave+join into the new city's room (mic permission persists, no new prompt) */
  if(city!==state.city||gen!==state._cityGen)return;
  V.pollStale=false;V.members = r.members; if (r.hearMax) V.hearMax = r.hearMax;
  const me = state.account.playerId;
  if (V.transport === 'livekit' && V.lk) { /* LiveKit carries media; mesh peers stay off this session */ V.hearSet = new Set(r.hear || []); V.inSet = new Set(r.inbound || []); voiceLkSpatial(r.pos, me); voiceIdleCheck(r.members, me); for (const [id, p] of [...V.peers]) { voiceDetach(id); voiceClosePeer(id); } } else {
  const hearNew = new Set(r.hear || []), inNew = new Set(r.inbound || []);
  const ids = new Set([...hearNew, ...inNew]); // connect only to voices nearby and to those nearby enough to hear us - not the whole room
  for (const [id, p] of [...V.peers]) { if (!ids.has(id)) { voiceDetach(id); voiceClosePeer(id); } else if (p.audible !== hearNew.has(id)) { p.audible = hearNew.has(id); if (p.audible && p.trackStream) voiceAttach(id, p, p.trackStream); if (!p.audible) { voiceDetach(id); if (p.audio) { p.audio.remove(); p.audio = null; } } } }
  V.hearSet = hearNew; V.inSet = inNew;
  // the lower id calls. A stuck or failed call is rebuilt with a newer generation.
  for (const m of r.members) {
    if (m.id === me || me > m.id || !ids.has(m.id)) continue;
    let p = V.peers.get(m.id);
    if (p && (p.pc.connectionState === 'failed' || (p.pc.connectionState !== 'connected' && Date.now() - p.t0 > 15000))) { if (!p.diag) { p.diag = true; voiceDiag('timeout', p); } voiceClosePeer(m.id); p = null; }
    if (!p) {
      try {
        p = voicePeer(m.id, Date.now() * 100 + (++voiceGenSeq % 100), true);
        const off = await p.pc.createOffer(); if(!current()||V.peers.get(m.id)!==p)return; try { await p.pc.setLocalDescription(voiceTuneSdp(off)); } catch { await p.pc.setLocalDescription(off); }
        if(!current()||V.peers.get(m.id)!==p)return;
        p.send({ d: p.pc.localDescription });
      } catch {
        if(!current())return;
        if(V.peers.get(m.id)===p)voiceClosePeer(m.id);
        // A failed local offer must not skip other nearby voices or this poll's signals.
      }
    }
  }
  for (const sg of r.signals) {
    if(!current())return;
    if (!ids.has(sg.from) || !sg.data) continue;
    const g = sg.data.g || 0, f = sg.data.f || 0, lowerIsThem = sg.from < me;
    let p = V.peers.get(sg.from);
    if (lowerIsThem) { // they call us: a newer generation replaces our side, an older one is ignored
      if (p && g < p.rgen) continue;
      if (!p || g > p.rgen) { voiceClosePeer(sg.from); try{p = voicePeer(sg.from, g, false);p.rgen = g;}catch{continue;} }
    } else { // we call them: accept only replies to our current call
      if (!p || f !== p.gen) continue;
    }
    try {
      if (sg.data.d) {
        await p.pc.setRemoteDescription(sg.data.d);
        if(!current()||V.peers.get(sg.from)!==p)return;
        for (const c of p.pending.splice(0)) { await p.pc.addIceCandidate(c).catch(() => {}); if(!current()||V.peers.get(sg.from)!==p)return; }
        if (sg.data.d.type === 'offer') { const an = await p.pc.createAnswer(); if(!current()||V.peers.get(sg.from)!==p)return; try { await p.pc.setLocalDescription(voiceTuneSdp(an)); } catch { await p.pc.setLocalDescription(an); } if(!current()||V.peers.get(sg.from)!==p)return; p.send({ d: p.pc.localDescription }); }
      } else if (sg.data.c) { if (p.pc.remoteDescription) await p.pc.addIceCandidate(sg.data.c).catch(() => {}); else if(p.pending.length<64)p.pending.push(sg.data.c); }
    } catch {
      if(!current())return;
      if(V.peers.get(sg.from)===p)voiceClosePeer(sg.from);
    }
  }
  } /* end p2p mesh block */
  if(current())voiceRender();
}
function voiceSoundNeedsTap(){return !!((V.ac&&V.pan.size&&['suspended','interrupted'].includes(V.ac.state))||[...V.peers.values()].some(p=>p.needTap));}
function voiceTap() { const hadAc = V.ac && ['suspended','interrupted'].includes(V.ac.state); if (hadAc) V.ac.resume().then(() => { for (const [id, p] of V.peers) if (!p.audio && V.pan.has(id)) p.needTap = false; voiceRender(); }).catch(() => voiceRender()); for (const p of V.peers.values()) if (p.audio) p.audio.play().then(() => { p.needTap = false; voiceRender(); }).catch(() => {}); for (const a of V.lkAudio.values()) a.el.play().catch(() => {}); }
function voicePeerLabel(p) {
  if (!p) return 'connecting';
  if (p.needTap) return 'connected · tap "Turn on sound"';
  if (p.pc.connectionState === 'failed') return 'could not connect (your networks may block voice)';
  if (p.pc.connectionState === 'disconnected') return 'connection dropped, retrying';
  if (p.pc.connectionState === 'connected') return p.flowing ? 'connected · audio arriving' : 'connected · waiting for audio';
  return 'connecting';
}
function voiceLevelWatch(stream, session) { // local speaking indicator from real mic level
  try {
    if (!V.ac) return;
    const src = V.ac.createMediaStreamSource(stream);
    const an = V.ac.createAnalyser(); an.fftSize = 256;
    src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    V.levelCleanup = () => { try { src.disconnect(); an.disconnect(); } catch {} };
    V.levelTimer = setInterval(() => {
      if (session !== voiceSession || V.stream !== stream || !V.on) return;
      an.getByteTimeDomainData(buf);
      let sum = 0; for (let i = 0; i < buf.length; i++) { const d = (buf[i] - 128) / 128; sum += d * d; }
      const s = !V.muted && Math.sqrt(sum / buf.length) > 0.02;
      if (s !== !!V.speaking) { V.speaking = s; const b = $('btn-mic'); if (b) b.classList.toggle('lk-mic-speaking', s); voiceRender(); }
    }, 200);
  } catch {}
}
function voiceRender() {
  if (!V.on) return;
  $('btn-voice').textContent = V.listenOnly ? 'Voice: listening' : (V.muted ? 'Voice: muted' : 'Voice: LIVE');
  const others = V.members.filter(m => m.id !== state.account.playerId);
  const linked = others.filter(m => V.peers.has(m.id));
  const conn = linked.filter(m => { const p = V.peers.get(m.id); return p && p.pc.connectionState === 'connected'; });
  const flow = conn.filter(m => V.peers.get(m.id).flowing && V.hearSet.has(m.id));
  let msg;
  if (!others.length) msg = voiceAloneText();
  else if (!linked.length) msg = 'No voice connections yet. ' + others.length + (others.length === 1 ? ' person is' : ' people are') + ' in the world voice room.';
  else if (!conn.length) msg = 'Connecting to ' + linked.length + (linked.length === 1 ? ' voice' : ' voices') + '. Nobody can hear anyone yet.';
  else msg = 'Connected to ' + conn.length + ' of ' + linked.length + '. Audio arriving from ' + flow.length + '.' + (others.length > linked.length ? ' ' + others.length + ' total in the room - you hear up to ' + V.hearMax + '.' : '') + (V.listenOnly ? '' : (V.muted ? ' Your mic is muted.' : ' Your mic is sent to connected people.'));
  if (V.lk) { /* LiveKit transport: there are no direct peers, so describe what the room is actually delivering */
    const n = V.lkAudio.size;
    msg = !others.length ? voiceAloneText() : (n ? 'Hearing ' + n + (n === 1 ? ' person' : ' people') + ' (' + others.length + ' in the room).' : 'Connected. Waiting for audio from ' + others.length + (others.length === 1 ? ' person.' : ' people.')) + (V.listenOnly ? '' : (V.muted ? ' Your mic is muted.' : ' Your mic is on.'));
    if (V.lk.canPlaybackAudio === false) msg += ' Sound is blocked by this browser. Tap anywhere to turn it on.';
  }
  if(V.pollStale)msg='Voice room updates are delayed. Nearby people and connections may be out of date. Existing audio may continue. Retrying...';
  if (voiceSoundNeedsTap()) msg += ' Sound playback is paused in this browser. Tap "Turn on sound".';
  $('voice-status').textContent = voiceScopeLabel() + ' room. ' + msg;
  $('voice-tap').hidden = !voiceSoundNeedsTap();
  $('voice-mute').hidden = V.listenOnly; $('voice-mute').textContent = V.muted ? 'Unmute mic' : 'Mute mic';
  micBtnRender();
  const ul = $('voice-list'),listKey=JSON.stringify([voiceSession,state.account.playerId,V.speaking,V.members.map(m=>[m.id,m.name,m.listenOnly,V.hearSet.has(m.id),V.blocked.has(m.id),voiceVol(m.id),V.peers.get(m.id)?.gen,V.peers.has(m.id)?voicePeerLabel(V.peers.get(m.id)):null])]);
  if(ul.dataset.content===listKey)return;ul.dataset.content=listKey;ul.innerHTML = '';
  for (const m of V.members) {
    const li = document.createElement('li'); const me = m.id === state.account.playerId; const p = V.peers.get(m.id);
    li.className = 'lk-vm' + (me && V.speaking ? ' is-speaking' : '') + (m.listenOnly ? ' is-listen' : '') + (me && V.muted ? ' is-muted' : '');
    li.innerHTML = '<i class="lk-av" aria-hidden="true">' + esc((m.name || '?').trim().charAt(0).toUpperCase()) + '</i><span>' + esc(m.name) + (me ? ' (you)' : '') + (me && V.muted && !m.listenOnly ? ' · muted' : '') + (me && V.speaking ? ' · speaking' : '') + (m.listenOnly ? ' · listening' : '') + (!me && V.hearSet.has(m.id) ? ' · nearby' : '') + (!me && V.peers.has(m.id) ? ' · ' + voicePeerLabel(p) : (!me ? ' · in the room' : '')) + '</span>';
    if (!me) {
      const mb = document.createElement('button'); mb.className = 'lk-mini'; mb.textContent = V.blocked.has(m.id) ? 'Unmute' : 'Mute'; mb.setAttribute('aria-label', (V.blocked.has(m.id) ? 'Unmute ' : 'Mute ') + m.name);
      mb.onclick = () => { if (V.blocked.has(m.id)) V.blocked.delete(m.id); else V.blocked.add(m.id); try { localStorage.setItem('lk.voice.blocked', JSON.stringify([...V.blocked])); } catch {} if (p && p.audio) p.audio.muted = V.blocked.has(m.id); const la = V.lkAudio.get(m.id); if (la) la.el.muted = V.blocked.has(m.id); const n = V.pan.get(m.id); if (n) n.g.gain.value = V.blocked.has(m.id) ? 0 : 1; voiceRender(); };
      const vb = document.createElement('button'); vb.className = 'lk-mini'; vb.textContent = 'Vol ' + Math.round(voiceVol(m.id) * 100) + '%'; vb.setAttribute('aria-label', 'Volume for ' + m.name);
      vb.onclick = () => { const cur = voiceVol(m.id), nx = cur === 1 ? .65 : cur === .65 ? .35 : 1; if (nx === 1) V.vol.delete(String(m.id)); else V.vol.set(String(m.id), nx); try { localStorage.setItem('lk.voice.vol', JSON.stringify(Object.fromEntries(V.vol))); } catch {} if (p && p.audio) p.audio.volume = nx; const la = V.lkAudio.get(m.id); if (la) la.el.volume = nx; voiceRender(); };
      const rb = document.createElement('button'); rb.className = 'lk-mini'; rb.textContent = 'Report'; rb.setAttribute('aria-label', 'Report ' + m.name);
      rb.onclick = async () => { const why = prompt('What happened? (short note, saved for the site owner)'); if (why === null) return; try { await vApi('/report', { target: m.id, reason: why }); V.blocked.add(m.id); if (p && p.audio) p.audio.muted = true; const lar = V.lkAudio.get(m.id); if (lar) lar.el.muted = true; const n = V.pan.get(m.id); if (n) n.g.gain.value = 0; pushToast('Reported and muted ' + m.name); voiceRender(); } catch (e) { refuse(refusalText(e, 'Could not send report'), 'voice'); } /* #1392 vApi is api() with a prefix, so it throws with the route's words: the seventh site #1386's list of names could not see */ };
      /* #1523 THE STAR ASKS, AND THE OTHER PLAYER LEARNS. It used to write a private row into `lk.friends` and tell nobody: a player who
         tapped "Friend" reasonably believed the other person had agreed to something, and the other person never heard about it. It now
         sends a real request through the route that already exists (#195), and its label is the server's answer - requested, or friends
         once the other player accepts. NOTHING IS AUTO-ACCEPTED: the accept is the other player's act, and a request the server cannot
         deliver is a refusal shown to the sender, not a row saved locally. Existing `lk.friends` rows are NOT replayed as requests -
         nobody is told today that they were added months ago by a tap they never saw; the panel below draws them as what they are. */
      /* #1532 THE BUTTON SAYS THE VERB. A hollow star beside the word "Friend" reads as a status - as if that person were a friend -
         when it is an action nobody has taken. Three states, three sentences, and no state may look like another: "Add friend" while
         it can be tapped, "Requested" while it is pending, and the filled star with "Friend" only when the SERVER says the
         relationship exists. The device list is not consulted for this at all: a row saved here is not an agreement by anyone. */
      const fb = document.createElement('button'); fb.className = 'lk-mini lk-vm-act'; fb.dataset.peer = m.id; fb.textContent = 'Add friend'; fb.setAttribute('aria-label', ('Add ' + (m.name || 'them') + ' as a friend').slice(0, 60));
      fb.onclick = async () => {
        if (!state.account || !state.account.playerId) { refuse('Join the game first.', 'friend'); return; } /* #1531 same rule, same panel: a refusal here is must-see or it is nothing */
        fb.disabled = true;
        try {
          const r = await api('/players/' + state.account.playerId + '/friend-request', { method: 'POST', /* #1541 THE ROW KNOWS THE ID, SO IT SENDS THE ID. It sent only name and handle, and the server resolves handle then name and
             refuses with 409 when two players share a name (#1527, correctly) - but from a row built from `m`, that refusal is
             unresolvable: two players in one voice room with the same display name makes Add friend fail every time, and the catch
             dropped the matches so the player could not even choose. `id` closes the case without touching the server. */
          body: JSON.stringify({ id: m.id || undefined, name: String(m.name || '').slice(0, 24), handle: m.handle || undefined }) });
          if (r && (r.status === 'friends' || r.status === 'already friends')) { fb.textContent = '\u2605 Friend'; lkAnnounce('You and ' + (m.name || 'they') + ' are friends', 'friend'); }
          else if (r && r.status === 'requested') { fb.textContent = 'Requested'; lkAnnounce('Request sent to ' + (m.name || 'them'), 'friend'); }
          /* #1530 THE ONE PLACE A REFUSAL COULD NOT BE SEEN. `refuse(..., deco=true)` draws a DECORATIVE toast, and the stylesheet hides
             decorative toasts while a panel is open ("panels own the screen") - and the star exists only inside a panel. So every
             failure this button could produce was drawn and then suppressed: measured on the stub rig, the toast was in the DOM with a
             zero-height box. The refusal is not decoration here, it is the answer to a tap, so it floats like one. */
          else { fb.disabled = false; refuse('Could not send that request. Try again.', 'friend'); }
        } catch (e) { fb.disabled = false; refuse(refusalText(e, 'Could not send that request'), 'friend'); }
      };
      /* #1532 THE ROW BREATHES. Five controls laid flat pushed the name onto two lines and Report onto a third at phone width; the
         name keeps one line, the action stays at the right, and the secondary controls sit behind one disclosure. Nothing is
         shrunk to fit - a player in a voice room is tapping fast. */
      const nm = li.querySelector('span'); if (nm) nm.className = 'lk-vm-name';
      const more = document.createElement('button'); more.type = 'button'; more.className = 'lk-mini lk-vm-more'; more.textContent = '\u22EF';
      more.setAttribute('aria-label', 'More for ' + (m.name || 'them')); more.setAttribute('aria-expanded', 'false');
      const extra = document.createElement('div'); extra.className = 'lk-vm-extra'; extra.hidden = true;
      more.onclick = () => { extra.hidden = !extra.hidden; more.setAttribute('aria-expanded', String(!extra.hidden)); };
      /* #1541 MUTE IS THE CONTROL A PLAYER REACHES FOR IN A HURRY. Someone is loud, someone is abusive: that is the urgent tap in a voice
         room, and Add friend never is. The visible row carries the name and Mute; Volume, Report, Message and Add friend sit behind the
         disclosure. The row still holds one line and nothing is shrunk to fit. */
      extra.append(vb, rb);
      if (SOCIAL_ON) { const dmb = document.createElement('button'); dmb.className = 'lk-mini'; dmb.textContent = 'Message'; dmb.setAttribute('aria-label', 'Message ' + m.name); dmb.onclick = () => { DM.mode='thread';DM.peer = { id: m.id, name: m.name }; if (state.panel === 'dm') state.panel = 'none'; setPanel('dm'); }; extra.appendChild(dmb); }
      /* Add friend is last: it is the one control here that is never urgent, and the row already knows exactly who was tapped. */
      extra.append(fb);
      li.append(mb, more, extra);
    }
    ul.appendChild(li);
  }
  /* #1532 WHAT THE SERVER ALREADY KNOWS. "Add friend" is the safe default because it is what the button does, but a player who is
     already friends must not be offered it: the same route that answers the tap also answers a read, so the labels are corrected from
     the server's own lists. A failure leaves the default alone - a wrong-looking label is better than a row that pretends to know. */
  if (state.account && state.account.playerId) {
    api('/players/' + state.account.playerId + '/friends').then((d) => {
      const map = new Map();
      for (const p of (d && d.friends) || []) map.set(p.id, 'friend');
      for (const p of (d && d.outgoing) || []) map.set(p.id, 'requested');
      V.rel = map;
      for (const b of ul.querySelectorAll('.lk-vm-act')) {
        const st = map.get(b.dataset.peer);
        if (st === 'friend') b.textContent = '\u2605 Friend';
        else if (st === 'requested') b.textContent = 'Requested';
      }
    }).catch(() => { /* the default label stands */ });
  }
}
window.__voice = V;
/* ---------- Ludo ---------- */
let ludoApplied = 0, ludoBarrier = 0;
let ludoSeq = 0;
let ludoPollPending=false,ludoStale=false;
/* #1424b the movable piece centres for this render, in viewBox units: the tap is resolved against these rather than against
   per-piece hit circles, because a circle large enough to be a 44 px target overlaps its neighbour (adjacent centres on the
   board's ring are 14.3 units apart) and paint order then decides which piece moves. */
let ludoHitPoints=[];
let ludoTimer = null, ludoG = null, ludoBusy = false, ludoRewarded = null;
const LUDO_COL = ['#e0483b', '#2f7bd9'];
const LUDO_START = [0, 26], LUDO_SAFE = [0, 8, 13, 21, 26, 34, 39, 47];
function ludoStop() { clearInterval(ludoTimer); ludoTimer = null; }
function ludoOpen() {
  ludoStop(); ludoPoll();
  ludoTimer = setInterval(ludoPoll, 1500);
}
async function ludoCall(path, body) {
  const wasMyRoll = !!(ludoG && ludoG.status === 'playing' && ludoG.turn === ludoG.you && ludoG.phase === 'roll');
  if(ludoStale&&['/roll','/move'].includes(path))return;
  if (!state.account || !state.account.token) { refuse('Join first to play'); return; }
  if (ludoBusy) return; ludoBusy = true;
  const seq=++ludoSeq, me=state.account.playerId; ludoBarrier=seq;
  try {
    const r = await api('/players/' + state.account.playerId + '/ludo' + path, body ? { method: 'POST', body: JSON.stringify(body) } : undefined);
    /* #200 a roll with no legal move silently passes the turn and clears the dice, so the press looked like it did nothing */
    if (wasMyRoll && r.game && r.game.log && /no move possible/i.test(r.game.log[r.game.log.length - 1] || '')) pushToast('No move possible. Roll again.', 'ludo') /* #1368 the roll happened and this is its outcome, not a refusal of the tap: the player asked to roll and they rolled. Same shape as "Nobody has walked in here yet" in #1350 - the cue belongs to the act of refusing, not to words that read like a no. */;
    if(seq===ludoSeq&&me===(state.account&&state.account.playerId)){ludoApplied=seq;ludoStale=false;ludoG = r.game; ludoRender();}
  } catch (e) { pushToast(String(e.message || e)); await ludoPoll(true); }
  ludoBusy = false;
}
async function ludoPoll(force) {
  if(ludoPollPending)return;
  if (ludoBusy && !force) return;
  if (!state.account || !state.account.token) { ludoG = null; ludoRender(); return; }
  const seq=++ludoSeq, me=state.account.playerId;
  ludoPollPending=true;
  try { const r = await boundedRead('/players/' + state.account.playerId + '/ludo'); if(seq<ludoBarrier||seq<ludoApplied||me!==state.account?.playerId)return;ludoApplied=seq;ludoStale=false;ludoG=r.game;ludoRender(); }catch{if(seq>=ludoBarrier&&seq>=ludoApplied&&me===state.account?.playerId){ludoStale=true;ludoRender();}}finally{ludoPollPending=false;}
}
function ludoWire() {
  /* #1424b one tap handler for the whole board: convert the tap to viewBox units and take the NEAREST movable centre within
     22 units (the 44 px radius at the widest the board gets). Two pieces on one square have identical centres, so the tie
     breaks on index - which is the piece the player meant, because they tapped the stack they can see. A tap that is not
     within 22 units of any movable piece does nothing, rather than moving whichever piece happened to be painted last.

     #1424c WHY NEAREST-CENTRE AND NOT TOPMOST-DISC, recorded because the two rules disagree and someone will want to change this
     back. Two of a player's pieces can be one ring square apart - 14.26 units, 16.1 px on a 340 px board - so their 10-unit
     discs overlap. In the overlap the visible disc belongs to the FAR piece, and the two rules disagree across a band about
     2.9 units wide, roughly 3.3 px: nearest-centre moves the piece the finger is closest to, topmost-disc moves the piece the
     eye is on. Nearest-centre wins because topmost-disc reintroduces the bug this resolver was written to fix in the case that
     matters more - when an OPPONENT's disc is drawn over yours, topmost hands the tap to a piece that cannot move and the
     resolver has to fall back anyway - and because the band is 3.3 px: a finger within 3 px of a boundary is genuinely
     ambiguous rather than misread. Measured on the deployed build at 10:44pm: two pieces 14.25 units apart, tapped 6 px from
     A toward B with B's disc owning the point, and A moved - the nearer piece, as this rule says. The complement tap (nearer
     B) was not taken because the pair separated; if it is taken later it should move B, and that is the reading that would
     show the rule failing rather than working. */
  { const svg = $('ludo-board');
    if (svg && !svg._tapBound) { svg._tapBound = true; svg.addEventListener('click', ev => {
      if (!ludoHitPoints.length) return;
      const r = svg.getBoundingClientRect(); if (!r.width) return;
      const vx = (ev.clientX - r.left) / r.width * 300, vy = (ev.clientY - r.top) / r.height * 300;
      let best = null, bestD = 22;
      for (const p of ludoHitPoints) { const d = Math.hypot(p.x - vx, p.y - vy); if (d <= bestD) { best = p; bestD = d; } }
      if (best) ludoCall('/move', { piece: best.idx });
    }); } }
  $('ludo-find').onclick = () => ludoCall('/new', { mode: 'human' });
  $('ludo-bot').onclick = () => ludoCall('/new', { mode: 'computer' });
  $('ludo-roll').onclick = () => ludoCall('/roll', {});
  $('ludo-leave').onclick = () => { ludoCall('/leave', {}); };
}

const EVENT_KINDS = { 'open-stage': 'Open Stage', 'dance-night': 'Dance Night', 'music-hour': 'Music Hour', 'folk-show': 'Folk Show', 'party-time': 'Party Time' };

/* ---------- Echo Dance ---------- */
let echoApplied = 0, echoBarrier = 0;
let echoSeq = 0, echoDemo = 0, echoDeal = null;
let echoPollPending=false,echoStale=false;
let echoTimer = null, echoG = null, echoBusy = false, echoAnimRev = 0, echoPick = [];
const ECHO_MOVES = ['dance', 'party', 'bhangra', 'disco', 'robot', 'spin', 'moonwalk', 'garba'];
const ECHO_LABEL = { dance: 'Dance', party: 'Party', bhangra: 'Bhangra', disco: 'Disco', robot: 'Robot', spin: 'Spin', moonwalk: 'Moonwalk', garba: 'Garba' };
function echoStop() { clearInterval(echoTimer); echoTimer = null; echoDemo++; echoAnimRev = 0; }
function echoOpen() { echoStop(); echoPoll(); echoTimer = setInterval(echoPoll, 1500); }
async function echoCall(path, body) {
  if (!state.account || !state.account.token) { refuse('Join first to play'); return; }
  if (echoBusy) return; echoBusy = true;
  const seq=++echoSeq, me=state.account.playerId; echoBarrier=seq;
  try {
    const r = await api('/players/' + state.account.playerId + '/echo' + path, body ? { method: 'POST', body: JSON.stringify(body) } : undefined);
    if(seq===echoSeq&&me===(state.account&&state.account.playerId)){echoApplied=seq;echoStale=false;echoG = r.game; echoRender();}
  } catch (e) { pushToast(String(e.message || e)); await echoPoll(true); }
  finally { echoBusy = false; }
}
async function echoPoll(force) {
  if(echoPollPending)return;
  if (echoBusy && !force) return;
  if (!state.account || !state.account.token) { echoG = null; echoRender(); return; }
  const seq=++echoSeq, me=state.account.playerId;
  echoPollPending=true;
  try { const r = await boundedRead('/players/' + state.account.playerId + '/echo'); if(seq<echoBarrier||seq<echoApplied||me!==(state.account&&state.account.playerId))return; echoApplied=seq;echoStale=false; echoG = r.game; echoRender(); } catch {if(seq>=echoBarrier&&seq>=echoApplied&&me===state.account?.playerId){if(!echoStale){echoDemo++;echoAnimRev=0;}echoStale=true;echoRender();}}finally{echoPollPending=false;}
}
/* #200 keyboard: starting a game hides the menu that held focus, which dropped keyboard users onto the page body. Keep focus inside the open panel. */
function gameFocusSwap(panelId, menu) {
  const box = $(panelId), a = document.activeElement;
  if (!box || box.hidden) return;
  if (!a || a === document.body || (menu && menu.contains(a)) || !box.contains(a)) box.focus({ preventScroll: true });
}
function echoRender() {
  if(state.panel!=='echo')return;
  const g = echoG, menu = $('echo-menu'), game = $('echo-game');
  // mobile watch mode: compact top banner (CSS, <=520px) so the dancing avatar stays visible below
  $('panel-echo').classList.toggle('echo-watch', !!(g && g.status === 'playing' && g.phase === 'watch'));
  menu.hidden = !!g; game.hidden = !g;
  if (g) gameFocusSwap('panel-echo', menu); else gameFocusSwap('panel-echo');
  if (!g) { echoAnimRev = 0; echoDeal = null; echoPick = []; return; }
  if(echoStale){myEmote=null;$('echo-status').textContent='Game updates paused. Waiting to reconnect before the next move.';$('echo-big').textContent='Connecting...';for(const b of $('echo-pad').children)b.disabled=true;$('echo-submit').hidden=$('echo-clear').hidden=true;return;}
  const deal = JSON.stringify([g.id,g.round,g.attempts]);
  if(deal!==echoDeal){echoDeal=deal;echoPick=[];$('echo-picked').textContent='';}
  const names = g.players.map((p, i) => p ? p.name + (i === g.you ? ' (you)' : '') : 'Waiting…');
  let st;
  if (g.status === 'waiting') st = 'Waiting for another dancer to join… (the computer is available if nobody comes)';
  else if (g.status === 'finished') st = g.forfeit ? (g.winner === g.you ? 'They left - you win!' : 'Game over.') : g.draw ? "A draw - nobody's memory gave in!" : (g.winner === g.you ? 'You remembered best - you win!' : names[g.winner] + ' remembered best.');
  else if (g.phase === 'watch') st = 'Round ' + g.round + ' - watch the ' + g.seqLen + ' moves…';
  /* #1427 the seconds are the time left to tap, so they belong to a player who can still tap. Once this player has submitted
     they are waiting on the other dancer - the computer answers in about four seconds - and a countdown ticking through that
     gap tells them to hurry while nothing they can do matters. The clock stays in the line only where the player still has it. */
  else st = 'Round ' + g.round + ' - tap the ' + g.seqLen + ' moves in order' + (g.submitted[g.you] ? ' (submitted - waiting for ' + (names[1 - g.you] || 'the other dancer') + ')' : ' · ' + Math.ceil(g.inputMs / 1000) + 's');
  $('echo-status').textContent = st;
  $('echo-leave').textContent = g.status === 'finished' ? 'Back to menu' : 'Leave game';
  // watch animation: play the served sequence once per round, big in the middle
  const big = $('echo-big');
  if (g.status === 'playing' && g.phase === 'watch' && g.seq && echoAnimRev !== g.rev) {
    echoAnimRev = g.rev; echoPick = [];
    let k = 0; const demo=echoDemo; big.textContent = '…';
    const stepIt = () => {
      if(state.panel!=='echo'||demo!==echoDemo)return;
      if (!echoG || echoG.rev !== g.rev || k >= g.seq.length) { if (echoG && echoG.rev === g.rev) big.textContent = ''; return; }
      const mv = g.seq[k++];
      big.textContent = ECHO_LABEL[mv];
      myEmote = mv; myEmoteAt = performance.now(); // local-only avatar dance; not broadcast, auto-clears like a manual emote
      setTimeout(stepIt, 800);
    };
    setTimeout(stepIt, 600);
  }
  if (g.phase !== 'watch') big.textContent = '';
  // input pad
  const pad = $('echo-pad');
  const canInput = g.status === 'playing' && g.phase === 'input' && !g.submitted[g.you];
  if (!pad.children.length) for (const m of ECHO_MOVES) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'lk-chip'; b.textContent = ECHO_LABEL[m];
    b.onclick = () => { if (!echoStale && state.panel==='echo' && echoG && echoG.status==='playing' && echoG.phase==='input' && !echoG.submitted[echoG.you] && echoPick.length < echoG.seqLen) { echoPick.push(m); $('echo-picked').textContent = echoPick.map(x => ECHO_LABEL[x]).join(' · '); $('echo-submit').disabled = echoPick.length !== echoG.seqLen; } };
    pad.appendChild(b);
  }
  for (const b of pad.children) { b.disabled = !canInput; b.style.opacity = canInput ? '1' : '.45'; }
  if (!canInput && g.phase !== 'input') $('echo-picked').textContent = '';
  else if (!canInput) $('echo-picked').textContent = 'Submitted.';
  $('echo-submit').hidden = !canInput; $('echo-clear').hidden = !canInput;
  $('echo-submit').disabled = echoPick.length !== g.seqLen;
  $('echo-log').innerHTML = g.log.slice().reverse().map(l => '<li>' + esc(l) + '</li>').join('');
}
function echoWire() {
  $('echo-find').onclick = () => echoCall('/new', { mode: 'human' });
  $('echo-bot').onclick = () => echoCall('/new', { mode: 'computer' });
  $('echo-leave').onclick = () => { echoCall('/leave', {}); };
  $('echo-clear').onclick = () => { echoPick = []; $('echo-picked').textContent = ''; echoRender(); };
  $('echo-submit').onclick = () => { if (!echoStale && echoG && echoPick.length === echoG.seqLen) { const seq = echoPick.slice(); echoCall('/submit', { seq }); } }; // preserve recalled moves for same-phase retry after failure
  $('ludo-toecho').onclick = e => { e.preventDefault(); setPanel('echo'); };
  $('echo-toludo').onclick = e => { e.preventDefault(); setPanel('ludo'); };
}

/* ---------- Freeze Beat ---------- */
let freezeApplied = 0, freezeBarrier = 0;
let freezeSeq = 0;
let freezePollPending=false,freezeStale=false;
let freezeTimer = null, freezeG = null, freezeBusy = false, freezeSeenRound = 0, freezeSeenAt = 0;
/* #1426 a rhythm game that starts muted. Freeze Beat is described on the games card as "musical statues: dance, then freeze
   the instant the beat stops", and the beat was off unless the player had once turned it on - so a first-timer was told to
   listen for a stop that never sounded. It now defaults on, keeps a player's explicit off, and respects the site's own Sound
   toggle: the beat is generated straight into its own AudioContext, so it used to play even for someone who had muted the
   site. Muting stops it. */
let freezeActx = null, freezeBeatIt = null, freezeSound = true;
try { const s = localStorage.getItem('lk_freeze_sound'); freezeSound = s == null ? true : s === '1'; } catch (e) { freezeSound = true; }
function freezeBeatStop() { clearInterval(freezeBeatIt); freezeBeatIt = null; }
function freezeBeatStart() {
  if (!freezeSound || state.muted || freezeBeatIt) return; /* #1426 the site's Sound toggle wins over the game's own */
  try {
    freezeActx = freezeActx || new (window.AudioContext || window.webkitAudioContext)();
    if (freezeActx.state === 'suspended') freezeActx.resume();
    let step = 0;
    freezeBeatIt = setInterval(() => { // original generated kick pattern, no audio assets
      const t = freezeActx.currentTime;
      const o = freezeActx.createOscillator(), gn = freezeActx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(step % 4 === 0 ? 160 : 110, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
      gn.gain.setValueAtTime(0.22, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      o.connect(gn); gn.connect(freezeActx.destination); o.start(t); o.stop(t + 0.16);
      step++;
    }, 240);
  } catch (e) {}
}
function freezeStop() { clearInterval(freezeTimer); freezeTimer = null; freezeBeatStop(); }
function freezeOpen() { freezeStop(); freezePoll(); freezeTimer = setInterval(freezePoll, 500); }
async function freezeCall(path, body) {
  if (!state.account || !state.account.token) { refuse('Join first to play'); return; }
  if (freezeBusy) return; freezeBusy = true;
  const seq=++freezeSeq, me=state.account.playerId; freezeBarrier=seq;
  try {
    const r = await api('/players/' + state.account.playerId + '/freeze' + path, body ? { method: 'POST', body: JSON.stringify(body) } : undefined);
    if(seq===freezeSeq&&me===(state.account&&state.account.playerId)){freezeApplied=seq;freezeStale=false;freezeG = r.game; freezeRender();}
  } catch (e) { pushToast(String(e.message || e)); await freezePoll(true); }
  finally { freezeBusy = false; }
}
async function freezePoll(force) {
  if(freezePollPending)return;
  if (freezeBusy && !force) return;
  if (!state.account || !state.account.token) { freezeG = null; freezeRender(); return; }
  const seq=++freezeSeq, me=state.account.playerId;
  freezePollPending=true;
  try { const r = await boundedRead('/players/' + state.account.playerId + '/freeze'); if(seq<freezeBarrier||seq<freezeApplied||me!==(state.account&&state.account.playerId))return; freezeApplied=seq;freezeStale=false; freezeG = r.game; freezeRender(); } catch (e) {if(seq>=freezeBarrier&&seq>=freezeApplied&&me===state.account?.playerId){freezeStale=true;freezeRender();}}finally{freezePollPending=false;}
}
function freezeRender() {
  if(state.panel!=='freeze'){freezeBeatStop();return;}
  const g = freezeG, menu = $('freeze-menu'), game = $('freeze-game');
  $('panel-freeze').classList.toggle('freeze-live', !!(g && g.status === 'playing'));
  menu.hidden = !!g; game.hidden = !g;
  if (g) gameFocusSwap('panel-freeze', menu); else gameFocusSwap('panel-freeze');
  if (!g) { freezeSeenRound = 0; freezeBeatStop(); return; }
  if(freezeStale){freezeBeatStop();myEmote=null;$('freeze-status').textContent='Game updates paused. Waiting to reconnect before the next cue.';$('freeze-big').textContent='Connecting...';$('freeze-big').className='';$('freeze-tap').disabled=true;$('freeze-tap').hidden=true;return;}
  const names = g.players.map((p, i) => p ? (p.bot && p.name !== 'Computer' ? p.name + ' (computer)' : p.name) + (i === g.you ? ' (you)' : '') : 'Waiting…');
  let st;
  if (g.status === 'waiting') st = 'Waiting for another dancer… (the computer is available if nobody comes)';
  else if (g.status === 'finished') st = g.forfeit ? (g.winner === g.you ? 'They left - you win!' : 'Game over.') : g.draw ? 'A draw - nobody froze best!' : (g.winner === g.you ? 'You froze fastest - you win!' : names[g.winner] + ' froze fastest.');
  else if (g.phase === 'play') st = 'Round ' + g.round + ' - dance! Freeze the instant the beat stops.' + (g.fouled[g.you] ? ' Too early - this round is lost.' : '');
  else st = 'Round ' + g.round + ' - FREEZE NOW!' + (g.tapped[g.you] ? ' Frozen - waiting…' : '');
  $('freeze-status').textContent = st;
  $('freeze-score').textContent = g.status === 'waiting' ? '' : names.map((n, i) => n + ' ' + '●'.repeat(g.players[i].wins) + '○'.repeat(Math.max(0, g.winTarget - g.players[i].wins))).join('  ·  ');
  $('freeze-leave').textContent = g.status === 'finished' ? 'Back to menu' : 'Leave game';
  const playing = g.status === 'playing' && g.phase === 'play';
  if (playing) freezeBeatStart(); else freezeBeatStop(); // silence is the stop cue's other half
  const big = $('freeze-big');
  if (g.status === 'playing' && g.phase === 'stop') {
    // key on the ROUND, not the rev: the other player's tap bumps rev mid-window
    // and must not restart this device's reaction clock
    if (freezeSeenRound !== g.round) { freezeSeenRound = g.round; freezeSeenAt = performance.now(); myEmote = null; } // reaction measured from the cue on this device; avatar freezes locally
    big.textContent = 'FREEZE!'; big.className = 'freeze-stopcue';
  } else if (g.status === 'playing' && g.phase === 'play') {
    big.textContent = g.fouled[g.you] ? 'Too early!' : 'Dance…'; big.className = 'freeze-playcue';
    if (!g.fouled[g.you]) { myEmote = 'dance'; myEmoteAt = performance.now(); } // local-only avatar dance; not broadcast, auto-clears like a manual emote
  } else { big.textContent = ''; big.className = ''; freezeSeenRound = 0; }
  const tapLive = g.status === 'playing' && (g.phase === 'play' || g.phase === 'stop') && !g.tapped[g.you] && !g.fouled[g.you];
  $('freeze-tap').hidden = g.status !== 'playing'; // end state shows no dead button
  $('freeze-tap').disabled = !tapLive;
  $('freeze-sound').textContent = 'Sound: ' + (freezeSound ? 'on' : 'off');
  $('freeze-log').innerHTML = g.log.slice().reverse().map(l => '<li>' + esc(l) + '</li>').join('');
}

function gamesWire() {
  $('games-ludo').onclick = () => setPanel('ludo');
  $('games-echo').onclick = () => setPanel('echo');
  $('games-freeze').onclick = () => setPanel('freeze');
  $('ludo-togames').onclick = e => { e.preventDefault(); setPanel('games'); };
  $('echo-togames').onclick = e => { e.preventDefault(); setPanel('games'); };
  $('freeze-togames').onclick = e => { e.preventDefault(); setPanel('games'); };
}
function freezeWire() {
  $('freeze-find').onclick = () => freezeCall('/new', { mode: 'human' });
  $('freeze-bot').onclick = () => freezeCall('/new', { mode: 'computer' });
  $('freeze-leave').onclick = () => freezeCall('/leave', {});
  $('freeze-sound').onclick = () => { freezeSound = !freezeSound; try { localStorage.setItem('lk_freeze_sound', freezeSound ? '1' : '0'); } catch (e) {} if (!freezeSound) freezeBeatStop(); freezeRender(); };
  $('freeze-tap').onclick = () => {
    if (freezeStale || !freezeG || freezeG.status !== 'playing') return;
    if (freezeG.phase === 'stop' && freezeSeenAt) { const ms = Math.round(performance.now() - freezeSeenAt); freezeCall('/tap', { reactionMs: ms }); } // retain cue origin for same-round retry after network failure
    else freezeCall('/tap', {}); // during the music this is a false start and loses the round
  };
  $('freeze-toludo').onclick = e => { e.preventDefault(); setPanel('ludo'); };
  $('freeze-toecho').onclick = e => { e.preventDefault(); setPanel('echo'); };
  $('ludo-tofreeze').onclick = e => { e.preventDefault(); setPanel('freeze'); };
  $('echo-tofreeze').onclick = e => { e.preventDefault(); setPanel('freeze'); };
}
function ludoXY(g, pl, prog, idx) {
  const cx = 150, cy = 150;
  if (prog === -1) { const bx = pl === 0 ? 60 : 240, by = pl === 0 ? 38 : 262; return [bx + (idx % 2) * 22 - 11, by + Math.floor(idx / 2) * 22 - 11]; }
  if (prog === 56) { return [cx + (pl === 0 ? -34 : 34) + (idx - 1.5) * 7, cy + 34]; }
  const ang = a => (a / 52) * Math.PI * 2 - Math.PI / 2;
  if (prog <= 50) { const a = ang((LUDO_START[pl] + prog) % 52); return [cx + 118 * Math.cos(a), cy + 118 * Math.sin(a)]; }
  const a = ang((LUDO_START[pl] + 50) % 52), r = 118 - (prog - 50) * 16; return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}
function ludoRender() {
  const g = ludoG;
  $('ludo-menu').hidden = !!g; $('ludo-game').hidden = !g;
  if (g) gameFocusSwap('panel-ludo', $('ludo-menu')); else gameFocusSwap('panel-ludo');
  if (!g) return;
  const NS = 'http://www.w3.org/2000/svg', svg = $('ludo-board');
  /* #1424j the board is rebuilt on every render, and a keyboard player standing on a piece loses it: the node they are on is
     destroyed, focus drops to the body, and the next Tab starts again from the top of the panel. Remember which piece had
     focus before the wipe, by its own label - the label names the piece, not its position - and put focus back on the piece
     that replaced it once the board is drawn. */
  /* the label names the piece AND its progress ("on the board", "at base"), so the stable part is everything before the first
     comma: a piece that has just moved carries the same "Your red piece 3" and a different tail. */
  const focusLabel = (() => { const a = document.activeElement; if (!(a && a.getAttribute && svg.contains(a))) return null; const l = a.getAttribute('aria-label'); return l ? l.replace(/,.*$/, '') : null; })();
  svg.innerHTML = ''; ludoHitPoints = [];
  const el = (t, a, parent) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); (parent || svg).appendChild(e); return e; };
  /* #1424j the play disc, and the thing the keyboard focus ring lights up. The disc's edge already sits at the play area's own
     radius, so brightening that edge is the whole indication: no second circle to size, nothing to cross, and it cannot clip the
     base quadrants because the edge is inside them by construction. CSS strokes it on #ludo-board:focus-visible; the rectangle
     the global [tabindex] focus-ring rule drew around the square box (#90) is stood down for the board. */
  el('circle', { cx: 150, cy: 150, r: 128, fill: '#0f3a32', stroke: 'rgba(255,255,255,.2)', class: 'ludo-disc' });
  for (let i = 0; i < 52; i++) {
    const a = (i / 52) * Math.PI * 2 - Math.PI / 2, safe = LUDO_SAFE.includes(i);
    el('circle', { cx: 150 + 118 * Math.cos(a), cy: 150 + 118 * Math.sin(a), r: safe ? 6 : 4.5, fill: i === 0 ? LUDO_COL[0] : i === 26 ? LUDO_COL[1] : safe ? '#ffd23f' : 'rgba(255,255,255,.25)' });
  }
  for (let pl = 0; pl < 2; pl++) for (let k = 1; k <= 5; k++) { const [x, y] = ludoXY(g, pl, 50 + k, 0); el('circle', { cx: x, cy: y, r: 4.5, fill: LUDO_COL[pl], opacity: .4 }); }
  for (let pl = 0; pl < 2; pl++) { const [bx, by] = ludoXY(g, pl, -1, 0); el('rect', { x: bx - 22, y: by - 22, width: 66, height: 66, rx: 12, fill: LUDO_COL[pl], opacity: .18 }); }
  const names = g.players.map((p, i) => p ? p.name + (i === g.you ? ' (you)' : '') : 'Waiting…');
  g.pieces.forEach((arr, pl) => arr.forEach((prog, idx) => {
    const [x, y] = ludoXY(g, pl, prog, idx);
    const movable = !ludoStale && pl === g.you && g.legal.includes(idx);
    /* #1424j three ring states, three meanings: dim white for a piece that cannot move, yellow for one that can, and solid white
       for the one holding keyboard focus (style.css). The inert ring is dim rather than solid white because eight pieces wearing
       bright white rings was the noisiest thing on the board, and because focus can only land on a movable piece - so if inert and
       focused were both white, focusing would swap "you can move this" for the colour of the pieces you cannot. The .4 and why it
       may sit under 3:1 on the player fills are argued at the focus rule in style.css, with the numbers; do not raise it here
       without reading that. */
    const c = el('circle', { cx: x, cy: y, r: movable ? 10 : 8, fill: LUDO_COL[pl], stroke: movable ? '#ffd23f' : 'rgba(255,255,255,.4)', 'stroke-width': movable ? 3 : 1.5 });
    c.setAttribute('aria-label', (pl === g.you ? 'Your' : 'Their') + ' ' + g.players[pl].color + ' piece ' + (idx + 1) + (prog === -1 ? ', at base' : prog === 56 ? ', home' : ', on the board') + (movable ? ', can move' : ''));
    if (movable) { c.setAttribute('role', 'button'); c.setAttribute('tabindex', '0'); c.style.cursor = 'pointer'; c.setAttribute('class', 'ludo-movable'); const go = () => ludoCall('/move', { piece: idx }); c.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      /* #1424 the visible piece is a 10-unit circle on a 300-unit board - about 22 px on a phone, half the 44 px target this
         UI holds itself to - so the natural tap was a near miss. The tap area is resolved on the board instead of drawn here:
         a circle big enough to help would overlap the next piece (ring centres are 14.3 units apart) and paint order would
         then decide which piece moves. Its centre is recorded for that resolution. #1424c: this circle carries NO click listener -
         a per-piece handler fires on the target before the board's, sets ludoBusy, and the board's own call is then dropped, so
         nearest-centre never ran for a tap that landed inside a disc. The board is the only pointer path; keyboard stays here. */
      ludoHitPoints.push({ idx, x, y }); }
  }));
  /* #1424j the piece that had focus gets it back, matched on the label the old node carried. If that piece is gone from the
     board entirely (home, or the game ended), the board takes focus rather than the body, so Tab continues inside it and the
     trap still wraps from a node that is inside the dialog.
     #1424j why the board also holds focus on the NEXT render, which is the render after the move: the board carries
     aria-label="Ludo board", so focusLabel above reads "Ludo board" out of it, no circle on the board matches that label, and
     this block puts focus back on the board. That is the whole mechanism - there is no separate persistence and nothing
     subtler to look for. It is the outcome we want (a keyboard player keeps their place) and it arrives by this route. */
  if (focusLabel) {
    const again = [...svg.querySelectorAll('circle[aria-label]')].find(c => String(c.getAttribute('aria-label')).replace(/,.*$/, '') === focusLabel);
    /* the property is "focus lands", not "a tabindex attribute exists": call focus and see. The piece you just moved is usually
       not movable any more - the turn has passed - so it cannot take focus, and the board takes it instead of the panel. The
       board is inside the dialog, so the Tab trap still wraps from it, the next Tab reaches the first movable piece rather
       than the Close button, and nothing shifts under a screen reader that is reading the log. */
    if (again) { try { again.focus({ preventScroll: true }); } catch (e) {} }
    if (!again || document.activeElement !== again) { try { $('ludo-board').focus({ preventScroll: true }); } catch (e) {} }
  }
  const T = (x, y, t, fill) => { const e = el('text', { x, y, 'text-anchor': 'middle', fill, 'font-size': 11, 'font-weight': 700 }); e.textContent = t; };
  T(60, 100, names[0].slice(0, 14), '#ffb3ab'); T(240, 200, names[1].slice(0, 14), '#a9cdf5');
  const done = pl => g.pieces[pl].filter(p => p === 56).length;
  T(150, 146, 'Home', '#f3ead2'); T(150, 162, done(0) + ' - ' + done(1), '#ffd23f');
  const mine = g.turn === g.you;
  let st;
  if (g.status === 'waiting') st = 'Waiting for another player to join… (the computer is available if nobody comes)';
  else if (g.status === 'finished') st = g.winner === g.you ? 'You won!' + (g.reward && g.reward.pid ? ' +' + g.reward.points + ' points' : '') : (g.players[g.winner].name + ' won.');
  else st = mine ? (g.phase === 'roll' ? 'Your turn: roll the dice.' : 'Your turn: tap a glowing piece to move it.') : 'Waiting for ' + g.players[g.turn].name + '…';
  $('ludo-status').textContent = ludoStale?'Game updates paused. Board positions may be old. Waiting to reconnect.':st;
  /* #200 the Roll button stays in place and reports whether it can act, instead of vanishing between turns and taking keyboard focus with it.
     #1424f a finished game is not a turn: the button stays wired to /roll and the server answers a tap on it with "game not in
     progress", which the client shows as a toast on the win screen. It goes away when the game is over, and "Back to menu" is the
     only action left, which is what the panel already says. */
  const rollHadFocus = document.activeElement === $('ludo-roll');
  $('ludo-roll').hidden = g.status === 'finished';
  /* #1424f a keyboard player can finish the game with Enter on Roll, and hiding the button they are standing on drops focus to the
     body until the next render puts it on the panel. Hand it straight to the one action the finished panel still offers. */
  if (rollHadFocus && $('ludo-roll').hidden) { try { $('ludo-leave').focus({ preventScroll: true }); } catch (e) {} }
  { const canRoll = !ludoStale && g.status === 'playing' && mine && g.phase === 'roll'; $('ludo-roll').setAttribute('aria-disabled', canRoll ? 'false' : 'true'); }
  $('ludo-leave').textContent = g.status === 'finished' ? 'Back to menu' : 'Leave game';
  $('ludo-dice').textContent = g.dice ? (mine ? 'You' : g.players[g.turn].name) + ' rolled ' + g.dice : '';
  $('ludo-log').innerHTML = g.log.slice().reverse().map(l => '<li>' + esc(l) + '</li>').join('');
  if (g.status === 'finished' && g.you >= 0 && ludoRewarded !== g.id) { ludoRewarded = g.id; if (g.reward && g.reward.pid === state.account.playerId) { /* #1396 then #1424g: this used to add the reward to whatever the client was showing, and that number is wrong in both directions. Low on the ordinary returning path, where the pill opens on the account saved in localStorage and the boot resync can fail on a cold host, so a win adds 10 to a stale base. High when the server's total already includes the win by the time this renders - a collect that resolved in between, or a second device finishing the game - because then the +10 goes on top of a total that has it. Only a write of the server's own total corrects either, so read it back - and read it with the retry, because one boundedRead is a coin toss on a cold host and a player who wins and then does nothing would sit on the old number while the sentence above says they were paid. The server paid; the client only reports. */ resyncPointsRetry(); chime([523, 659, 784], .4); } }
}
/* #256 the bundle can now be added by a script after the first paint instead of sitting in the page, and by then
   DOMContentLoaded has already fired: a listener registered that late never runs, so the app sat at stage "intro" with
   the join card hidden and the loading screen had to give up with "The world did not load." Boot immediately when the
   document is already past that point. */
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
{ const cl = document.getElementById('credits-link'); if (cl) cl.onclick = e => { e.preventDefault(); setPanel('help'); }; }
window.__lk = { pushToast, setCitySize, /* #1583z pushToast is on the rig surface so the one-slot priority can be exercised: a probe cannot prove a refusal outranks the card if it has no way to fire one */ /* #1424zh the mission step itself, so a rig reads the queue rather than re-deriving it from localStorage: the two can disagree, and when they did the rig could not tell which branch hid the pill */ missionStep, /* #552 the nav selection is readable so a rig can watch it across a stamp instead of guessing why the bar keeps naming a landmark that is already in the passport */ get navSelection() { try { const s = localMap && localMap.selected; return s ? { x: s.x, z: s.z, name: s.name || null } : null; } catch (e) { return 'err'; } }, sfxMount, get soundLevel() { const ac = AC; return ac && ac._out ? +ac._out.gain.value.toFixed(2) : null; }, /* #198 the Volume row's real effect, for a rig to read back */ sfxEmote, sfxTaxi, get player(){return player;}, get cam(){return cam;}, get worldData(){return worldData;}, showArrival, sfxStamp, goalBurst, toggleRide, updatePlayer, keys, bumpGoal, footballVisit, outing, get drivePractice(){return drivePractice;}, get football(){return football;}, discovery, loadTransit, abortTransit, arriveTransit, pollWorld, setVehicle, get transitSound() { return transitNode ? { kind: transitNode.kind, gain: +transitNode.g.gain.value.toFixed(3), ac: audio() && audio().state } : null; }, get cityAmbience() { return { kind: cityBed ? cityBed.kind : null, unlocked: audioUnlocked, on: !!(cityBed && cityBed._open) }; }, /* #173 */ /* 150i */ /* 150 */ occDebug: () => ({ xr: occStash.size, hold: +(cam._occX || 0).toFixed(2) }), /* 149 */ voice: V, ping, cam, taxiRoute, taxiDropoff, taxiCurbPoints, taxiGrid, get worldData() { return worldData; }, remotes, beatNow, FLY, splashes, parkSpotClearLand, buildVehicle, scene, camera, parked, enterParked, useParkedButton, loadCity, startTaxi, taxiPlaces, openTaxiPanel, step(dt) { updatePlayer(dt); footballTick(dt);drivePracticeTick(dt); discovery.tick(); updateRemotes(dt); updateCamera(dt); updateBalls(dt); updateWaves(dt); updateBoatWake(dt); updateDustPuffs(dt); updateLabels(); } /* 118v 118x */, get remotes() { return remotes; }, state, pickups, cam, get balls() { return balls; }, get waves() { return waves; }, get wake() { return wakePool; }, get dust() { return dustPool; }, get player() { return player; }, get scene() { return scene; }, get camera() { return camera; }, get world() { return worldData; }, get renderer() { return renderer; }, respawnPickup, get sparks() { return sparks; }, get freeze() { return { g: freezeG, beat: !!freezeBeatIt, sound: freezeSound, actx: freezeActx ? freezeActx.state : null }; } };

/* ---- social DMs / server block / report (SOCIAL flag; every path below is unreachable when SOCIAL_ON is false) ---- */
var SOCIAL_ON = false, PAIR_UI_ON=false;
// DM.gen bumps on open, peer switch, close and block: every async completion checks it plus the peer id before touching the UI.
const DM = { mode:'inbox',peer: null, timer: null, gen: 0, polling: false, loadingOlder: false, seen: new Map(), more: false, all: [], drafts: {}, rev: {}, peerShown: null };
function dmApi(p, body) { return api('/players/' + state.account.playerId + p, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) }); }
const dmLive = (gen, id) => SOCIAL_ON && gen === DM.gen && DM.peer && DM.peer.id === id && state.panel === 'dm';
/* ---------- world text chat (global + area rooms) ---------- */
const CHAT = { bgSeen: 0, tab: 'global', seen: 0, timer: null, gen: 0, busy: false, roomShown: '', filled: false };
const chatRoomKey = () => CHAT.tab === 'area' ? 'city:' + state.city : 'global';
function chatStatus(t, err) { const el = $('chat-status'); el.textContent = t || ''; el.style.color = err ? '#e88' : ''; }
function chatSyncTabs() {
  const area = CHAT.tab === 'area';
  $('chat-tab-global').classList.toggle('is-on', !area);
  $('chat-tab-area').classList.toggle('is-on', area);
  $('chat-tab-global').setAttribute('aria-selected', String(!area)); $('chat-tab-area').setAttribute('aria-selected', String(area)); /* Jason CH-1 */
  $('chat-title').textContent = area ? 'Area chat' : 'Global chat';
  $('chat-scope-note').textContent = area ? 'Only players in ' + (state.city === 'kerala' ? 'Kerala' : (CITY_DEFS[state.city] || {}).name || 'this city') + ' read this room. It follows you when you travel.' : 'Everyone in the world reads this room.';
}
function chatStop() { CHAT.gen++; if (CHAT.timer) { clearInterval(CHAT.timer); CHAT.timer = null; } }
function chatOpen() {
  CHATBG.n = 0; chatBadge(); CHATBG.base = null;
  if (CHAT.timer) { clearInterval(CHAT.timer); CHAT.timer = null; }
  const gen = ++CHAT.gen;
  CHAT.seen = 0; CHAT.filled = false; CHAT.roomShown = ''; /* #543 a replay is history, not news */
  $('chat-thread').innerHTML = '';
  chatSyncTabs();
  chatFetch(gen);
  CHAT.timer = setInterval(() => chatFetch(gen), 3000);
}
async function chatFetch(gen) {
  if (CHAT.busy || state.panel !== 'chat' || !state.account || !state.account.playerId) return;
  const room = chatRoomKey();
  if (room !== CHAT.roomShown) { CHAT.roomShown = room; CHAT.seen = 0; CHAT.filled = false; $('chat-thread').innerHTML = ''; chatSyncTabs(); } /* #543 travelling with the panel open replays the room */ /* travel moved the area room */
  CHAT.busy = true;
  try {
    const r = await api('/players/' + state.account.playerId + '/chat?room=' + encodeURIComponent(room) + '&after=' + CHAT.seen);
    if (gen !== CHAT.gen) return;
    if (r.messages && r.messages.length) chatAppend(r.messages);
    CHAT.filled = true; /* #198 batch 11: from here on a line from someone else is news, not history */
  } catch (e) { if (gen === CHAT.gen) chatStatus(e.message, true); }
  finally { CHAT.busy = false; }
}
function chatAppend(list) {
  const ul = $('chat-thread');
  const nearBottom = ul.scrollTop + ul.clientHeight >= ul.scrollHeight - 40;
  for (const m of list) {
    if (!(m.id > CHAT.seen)) continue;
    CHAT.seen = m.id;
    const mine = !!(state.account && m.sender === state.account.playerId);
    /* #198 batch 11 / #543: the same silence from the other side. chatBgPoll covers a line that lands while you are walking;
       this covers one that lands while you are reading the thread. CHAT.filled marks a room whose first paint has already
       happened, and it is reset to false at every replay - opening the panel, switching tab, changing room on travel - so
       the cue fires for news only. Without those resets the cue fired for the whole history on every open after the first,
       which is the review finding that put this line here. */
    if (!mine && CHAT.filled) { try { sfxRecv(); } catch (e) {} }
    { const RR = !mine && remotes.get(m.sender); const age = m.at ? Date.now() - new Date(m.at).getTime() : 0; if (RR && age < 15000 && typeof m.body === 'string' && m.body) { if (RR.bub) RR.bub.el.remove(); RR.bub = makeLabel('lk-say', esc(m.body.length > 60 ? m.body.slice(0, 57) + '...' : m.body)); RR.sayT = Date.now() + 6000; } }
    const li = document.createElement('li');
    li.className = 'lk-chat-msg' + (mine ? ' is-mine' : '');
    const head = document.createElement('div'); head.className = 'lk-chat-head';
    const who = document.createElement('b'); who.textContent = mine ? 'You' : (m.name || 'Player');
    const tm = document.createElement('time'); const d = m.at ? new Date(m.at) : new Date();
    tm.textContent = isNaN(d) ? '' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    head.appendChild(who); head.appendChild(tm);
    const body = document.createElement('div'); body.className = 'lk-chat-body'; body.textContent = m.body;
    li.appendChild(head); li.appendChild(body);
    if (/^\p{Extended_Pictographic}{1,3}$/u.test(String(m.body).trim())) body.classList.add('is-emoji');
    ul.appendChild(li);
    CHAT.bgSeen = Math.max(CHAT.bgSeen || 0, m.id);
  }
  while (ul.children.length > 120) ul.removeChild(ul.firstChild);
  if (nearBottom) ul.scrollTop = ul.scrollHeight;
}
/* unread badge: while the chat panel is closed, poll the global room lightly and count messages from others */
const CHATBG = { n: 0, base: null, busy: false };
function chatBadge() { const mb = $('btn-menu'); if (mb) { let d = mb.querySelector('.lk-badge'); if (!CHATBG.n) { if (d) d.remove(); } else { if (!d) { d = document.createElement('span'); d.className = 'lk-badge'; mb.appendChild(d); } d.textContent = CHATBG.n > 9 ? '9+' : String(CHATBG.n); } } const b = $('btn-chat'); if (!b) return; let s = b.querySelector('.lk-badge'); if (!CHATBG.n) { if (s) s.remove(); return; } if (!s) { s = document.createElement('span'); s.className = 'lk-badge'; b.appendChild(s); } s.textContent = CHATBG.n > 9 ? '9+' : String(CHATBG.n); b.setAttribute('aria-label', 'Text chat, ' + CHATBG.n + ' unread'); }
async function chatBgPoll() {
  if (CHATBG.busy || document.hidden || state.panel === 'chat' || !state.account || !state.account.playerId) { if (state.panel === 'chat') { CHATBG.n = 0; CHATBG.base = Math.max(CHATBG.base || 0, CHAT.bgSeen || 0); chatBadge(); } return; }
  CHATBG.busy = true;
  try {
    const r = await api('/players/' + state.account.playerId + '/chat?room=global&after=' + (CHATBG.base || 0));
    const ms = (r && r.messages) || [];
    if (CHATBG.base === null) { CHATBG.base = ms.length ? ms[ms.length - 1].id : 0; }
    else if (ms.length) {
      CHATBG.base = ms[ms.length - 1].id;
      const fromOthers = ms.filter(m => m.sender !== state.account.playerId).length;
      CHATBG.n += fromOthers; chatBadge();
      if (fromOthers) sfxRecv(); /* #198 batch 10: the dot is not a sound */
    }
  } catch {} finally { CHATBG.busy = false; }
}
setInterval(chatBgPoll, 8000); setTimeout(chatBgPoll, 2500);
function chatSetTab(tab) { if (CHAT.tab === tab) return; CHAT.tab = tab; CHAT.roomShown = ''; CHAT.seen = 0; CHAT.filled = false; /* #543 a tab switch is a replay */ $('chat-thread').innerHTML = ''; chatSyncTabs(); chatFetch(CHAT.gen); }

/* ---- ACCOUNT: email sign-in via Privy (server-side; link or recover an explorer) ---- */
const ACCT = { mode: 'link', step: 'email', email: '', busy: false };
function acctSet(mode) {
  ACCT.mode = mode; ACCT.step = 'email'; ACCT.email = '';
  $('acct-tab-link').setAttribute('aria-selected', String(mode === 'link'));
  $('acct-tab-recover').setAttribute('aria-selected', String(mode === 'recover'));
  $('acct-title').textContent = mode === 'link' ? 'Save your explorer' : 'Get your explorer back';
  $('acct-sub').textContent = mode === 'link'
    ? 'Add your email so you can get this explorer back on any phone or after a reset. We only use it to sign you in. No spam.'
    : 'Playing on a new phone? Enter the email you saved and we will bring your explorer back here.';
  $('acct-code').hidden = true; $('acct-code').value = ''; $('acct-email').hidden = false; $('acct-email').disabled = false;
  $('acct-go').textContent = 'Send code'; $('acct-status').textContent = '';
}
function acctOpen() { acctSet(ACCT.mode); }
async function acctSubmit(ev) {
  ev.preventDefault(); if (ACCT.busy) return;
  const st = $('acct-status'); ACCT.busy = true; $('acct-go').disabled = true;
  try {
    if (ACCT.step === 'email') {
      const email = $('acct-email').value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { st.textContent = 'Enter a valid email.'; return; }
      if (ACCT.mode === 'link' && !(state.account && state.account.playerId)) { st.textContent = 'Start playing first, then save your explorer.'; return; }
      await api('/privy/init', { method: 'POST', body: JSON.stringify({ email }) });
      ACCT.email = email; ACCT.step = 'code';
      $('acct-email').disabled = true; $('acct-code').hidden = false; $('acct-code').focus();
      $('acct-go').textContent = 'Verify'; st.textContent = 'We sent a 6-digit code to ' + email + '. It can take a minute.';
    } else {
      const code = $('acct-code').value.replace(/\D/g, '');
      if (code.length !== 6) { st.textContent = 'Enter the 6-digit code.'; return; }
      const r = await api('/privy/verify', { method: 'POST', body: JSON.stringify({ mode: ACCT.mode, email: ACCT.email, code, playerId: state.account && state.account.playerId }) });
      if (ACCT.mode === 'link') { st.textContent = 'Saved. This explorer is now linked to ' + r.email + '.'; pushToast('Explorer saved to ' + r.email, 'invite', true); ACCT.step = 'done'; $('acct-code').hidden = true; $('acct-go').hidden = true; }
      else {
        state.account = { playerId: r.player.id, token: r.token, name: r.player.name, district: r.player.district, look: r.player.look };
      state._stampsEver = Number(r.player.stampsEver) || 0; seedPassport(r.player); /* #349 */ /* #304 lifetime stamps, from the login payload */
        saveAccount(); st.textContent = 'Welcome back, ' + r.player.name + '. Reloading...'; setTimeout(() => location.reload(), 900);
      }
    }
  } catch (e) { st.textContent = e.message || 'Something went wrong. Try again.'; }
  finally { ACCT.busy = false; $('acct-go').disabled = false; }
}
/* ---- DAILY DROP: one spot per day for everyone, +points once per explorer per day (points only) ---- */
let DROP = null, dropAt = 0;
async function dropRefresh() {
  try { const r = await fetch('/api/drop'); if (!r.ok) return; DROP = await r.json(); dropAt = Date.now(); } catch {}
  dropChip();
}
/* #211 the daily drop is a reason to travel, so it only speaks once the explorer has been somewhere: a brand-new player's
   first screen stays about the first goal. Once seen in any city it stays on, including back in the hub. */
function beenToCity() {
  if (state.city && state.city !== 'elysiumhub') { if (prefGet('city', '') !== state.city) prefSet('city', state.city); return true; }
  if (prefGet('city', '') !== '') return true;
  try { if (anyVisit(localStorage, state.account && state.account.playerId)) return true; } catch { /* storage blocked */ }
  try { const w = window.LWElysium && window.LWElysium.collection && window.LWElysium.collection(); if (w && w.cities && w.cities.length) return true; } catch { /* no wallet */ }
  return false;
}
function dropChip() {
  /* #236 the world view keeps one line at the top: the mission pill. The daily drop lives in Goals now. */
  const el = document.getElementById('drop-chip'); if (el && !el.hidden) el.hidden = true;
  const gd = document.getElementById('goals-drop'), gs = document.getElementById('goals-drop-s');
  if (!gd || !gs) return;
  if (!DROP || !DROP.drop || !state.account || !state.account.playerId || !beenToCity()) { if (!gd.hidden) gd.hidden = true; return; }
  const d = DROP.drop; let txt = d.cityName + ' \u00b7 +' + d.reward + ' pts';
  if (player && state.city === d.city && Number.isFinite(player.x)) {
    const dx = d.x - player.x, dz = d.z - player.z, m = Math.round(Math.hypot(dx, dz));
    const ang = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360, dir = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(ang / 45) % 8];
    txt = m + ' m ' + dir + ' \u00b7 +' + d.reward + ' pts';
  }
  if (gs.textContent !== txt) gs.textContent = txt;
  const al = 'Daily drop: ' + d.cityName + ' +' + d.reward + ' points. Opens the world map.'; if (gd.getAttribute('aria-label') !== al) gd.setAttribute('aria-label', al);
  if (gd.hidden) gd.hidden = false;
}
setInterval(() => { if (state.account && state.account.playerId) { if (Date.now() - dropAt > 120000) dropRefresh(); else dropChip(); } }, 1500);
let dmErr = false; const dmMsg = (t, err) => { $('dm-status').textContent = t; dmErr = !!err; };
function dmSaveDraft() { if (DM.peerShown) { const v = $('dm-input').value; if (v) DM.drafts[DM.peerShown] = v; else delete DM.drafts[DM.peerShown]; } }
const DM_GONE = new Set(); // ids this tab deleted or saw leave: ids are never reused, so a late (held) poll response cannot bring them back
let DM_EPOCH = 0; // bumps on every delete/prune: a poll that started before one is discarded whole, so tombstone eviction can never let a stale response resurrect a row
function dmGone(id) { DM_EPOCH++; DM_GONE.add(id); if (DM_GONE.size > 2000) DM_GONE.delete(DM_GONE.values().next().value); }
function dmAdd(msgs) { for (const m of msgs) if (!DM_GONE.has(m.id)) DM.seen.set(m.id, m); } // history already seen stays on screen: a new message cannot push the oldest one out
function dmRenderThread(keepScroll) {
  const ul = $('dm-thread'), prevH = ul.scrollHeight, prevT = ul.scrollTop; ul.innerHTML = '';
  const all = [...DM.seen.values()].sort((x, y) => x.id - y.id);
  for (const m of all) { const li = document.createElement('li'), mine = m.sender === state.account.playerId; li.className = mine ? 'me' : '';
    const sp = document.createElement('span'); sp.textContent = m.body; li.appendChild(sp);
    if (mine) { const bt = document.createElement('button'); bt.type = 'button'; bt.className = 'dm-del'; bt.textContent = 'Delete'; bt.setAttribute('aria-label', 'Delete this message for both of you'); bt.onclick = () => dmDelete(m.id); li.appendChild(bt); }
    ul.appendChild(li); }
  if (keepScroll) ul.scrollTop = prevT + (ul.scrollHeight - prevH); else ul.scrollTop = ul.scrollHeight;
  $('dm-older').hidden = !DM.more; DM.all = all;
}
async function dmLoadOlder() {
  const gen = DM.gen, id = DM.peer && DM.peer.id; if (!id || !DM.all.length || DM.loadingOlder) return; // one page request at a time
  DM.loadingOlder = true; const ep = DM_EPOCH;
  try { const r = await dmApi('/dm?with=' + encodeURIComponent(id) + '&before=' + DM.all[0].id); if (!dmLive(gen, id) || ep !== DM_EPOCH) return; dmAdd(r.messages); DM.more = r.hasMore; dmRenderThread(true); } // a page that raced a delete/prune is dropped whole; the next tap re-fetches current data
  catch (e) { if (dmLive(gen, id)) dmMsg(e.message); }
  finally { if (gen === DM.gen) DM.loadingOlder = false; }
}
async function dmDelete(mid) { // sender-only; the server removes it for both people. A failed delete leaves the message on screen.
  const gen = DM.gen, id = DM.peer && DM.peer.id;
  try { await api('/players/' + state.account.playerId + '/dm/' + mid, { method: 'DELETE' }); if (!dmLive(gen, id)) return; DM.seen.delete(mid); dmGone(mid); dmRenderThread(true); }
  catch (e) { if (dmLive(gen, id)) dmMsg(e.status === 404 ? 'That message is already gone.' : e.message, true); if (e.status === 404 && dmLive(gen, id)) { DM.seen.delete(mid); dmGone(mid); dmRenderThread(true); } }
}
async function dmPoll() {
  const gen = DM.gen, id = DM.peer && DM.peer.id;
  if (!SOCIAL_ON || !id || state.panel !== 'dm' || DM.polling) return; // never overlap polls: a slow response cannot rewind a newer one
  DM.polling = true;
  try {
    const ep = DM_EPOCH; const before = new Set(DM.seen.keys()); // snapshot BEFORE the request: anything added while it is in flight (my own send) is never a prune candidate
    const r = await dmApi('/dm?with=' + encodeURIComponent(id));
    if (!dmLive(gen, id) || ep !== DM_EPOCH) return;
    const first = DM.seen.size === 0; dmAdd(r.messages); if (first) DM.more = r.hasMore; // `before` = what was on screen when this poll started: a message I send mid-poll is never pruned by it
    { // reconcile deletions/expiry: re-read every page that covers what is on screen (bounded), then drop on-screen ids the server no longer returns inside that covered range
      const fetched = new Set(r.messages.map(m => m.id)); let low = r.hasMore && r.messages.length ? r.messages[0].id : -1, lastMore = r.hasMore, pages = 0, maxPages = Math.min(100, Math.max(20, Math.ceil(before.size / 50) + 2));
      let minSeen = Infinity; for (const k of before) if (k < minSeen) minSeen = k;
      while (lastMore && low > minSeen && pages++ < maxPages) { const o = await dmApi('/dm?with=' + encodeURIComponent(id) + '&before=' + low); if (!dmLive(gen, id) || ep !== DM_EPOCH) return; for (const m of o.messages) fetched.add(m.id); lastMore = o.hasMore; low = o.messages.length ? o.messages[0].id : -1; if (!o.messages.length) lastMore = false; }
      if (lastMore && low > minSeen) { for (const k of before) if (k < low) DM.seen.delete(k); DM.more = true; } // hard bound (100 pages, ~5000 messages): rows older than the reconciled window leave the screen WITHOUT a tombstone (they are not deleted), so Load older re-fetches them current from the server
      for (const k of before) if (k >= (lastMore ? low : -1) && !fetched.has(k)) { DM.seen.delete(k); dmGone(k); }
    }
    if (r.retentionDays && $('dm-retention')) $('dm-retention').textContent = 'Messages are stored as readable text on the server and expire from this chat after ' + r.retentionDays + (r.retentionDays === 1 ? ' day' : ' days') + '. Server backups may keep copies longer. You can remove messages you sent from both chats.';
    const ul = $('dm-thread'); dmRenderThread(DM.seen.size > 50 && ul.scrollTop + ul.clientHeight < ul.scrollHeight - 4);
    if (dmErr) dmMsg(''); // a good poll clears an old error only; confirmations (Reported, Unblocked) are not wiped by the next poll
    $('dm-send').disabled = false; $('dm-unblock').hidden = true;
  } catch (e) {
    if (!dmLive(gen, id)) return;
    dmMsg(e.status === 403 ? 'You cannot message this person.' : e.message, true); $('dm-send').disabled = e.status === 403; $('dm-unblock').hidden = e.status !== 403;
  } finally { if (gen === DM.gen) DM.polling = false; }
}
async function dmBlockedList() {
  const gen = DM.gen; const ul = $('dm-blocked-list'); ul.innerHTML = ''; dmMsg('');
  try {
    const r = await dmApi('/blocks'); if (gen !== DM.gen || state.panel !== 'dm' || DM.peer) return;
    const people = r.people || [];
    if (!people.length) { const li = document.createElement('li'); li.textContent = 'You have not blocked anyone.'; ul.appendChild(li); return; }
    for (const p of people) { const li = document.createElement('li'); const sp = document.createElement('span'); sp.textContent = p.name; const b = document.createElement('button'); b.className = 'lk-mini lk-tap'; b.textContent = 'Unblock'; b.setAttribute('aria-label', 'Unblock ' + p.name);
      b.onclick = async () => { b.disabled = true; try { await dmApi('/unblock', { target: p.id }); } catch (e) { if (gen === DM.gen) dmMsg(e.message); } if (gen === DM.gen && state.panel === 'dm' && !DM.peer) dmBlockedList(); };
      li.appendChild(sp); li.appendChild(b); ul.appendChild(li); }
  } catch (e) { if (gen === DM.gen) dmMsg(e.message); }
}
let dmInboxRows=[],dmInboxMore=false,dmInboxBusy=false;
async function dmInboxLoad(older=false){
 const gen=DM.gen;if(!SOCIAL_ON||DM.mode!=='inbox'||state.panel!=='dm'||dmInboxBusy)return;
 dmInboxBusy=true;const list=$('dm-inbox-list');if(!older){dmInboxRows=[];list.textContent='Loading chats...';} $('dm-inbox-more').disabled=true;
 try{const before=older&&dmInboxRows.length?dmInboxRows.at(-1).latestId:null;
  const r=await dmApi('/dm/inbox'+(before?'?before='+before:''));if(gen!==DM.gen||DM.mode!=='inbox'||state.panel!=='dm')return;
  for(const row of r.conversations)if(!dmInboxRows.some(x=>x.id===row.id))dmInboxRows.push(row);
  dmInboxMore=r.hasMore;list.replaceChildren();
  for(const row of dmInboxRows){const li=document.createElement('li'),b=document.createElement('button'),name=document.createElement('strong'),preview=document.createElement('span');
   b.type='button';b.className='lk-inbox-chat';name.textContent=row.name+(row.unread?' · '+row.unread+' unread':'');preview.textContent=row.body;b.append(name,preview);
   b.onclick=()=>{DM.mode='thread';DM.peer={id:row.id,name:row.name};dmOpen();};li.append(b);list.append(li);}
  if(!dmInboxRows.length)list.textContent='No chats yet. Use Message beside a person in Voice to start one. You do not need to join Voice to read existing chats.';
  $('dm-inbox-more').hidden=!dmInboxMore;dmMsg('');
 }catch{if(gen===DM.gen){list.textContent='Chats are unavailable. Reopen Messages to retry.';dmMsg('Your messages have not been reset.',true);}}
 finally{if(gen===DM.gen){dmInboxBusy=false;$('dm-inbox-more').disabled=false;}}
}
function dmShowInbox(){DM.mode='inbox';DM.peer=null;if(state.panel==='dm')dmOpen();else setPanel('dm');}
function dmOpen() {callCleanupRender();
  dmSaveDraft(); DM.gen++; DM.polling = false; DM.loadingOlder = false;dmInboxBusy=false; clearInterval(DM.timer); DM.timer = null; dmMsg('');
  const inbox=DM.mode==='inbox',thread=!inbox&&!!DM.peer;
  callStop();$('dm-call').hidden=!(PAIR_UI_ON&&thread);if(PAIR_UI_ON&&thread)callOpen();
  $('call-check-area').hidden=!(inbox&&PAIR_UI_ON);$('call-check-open').hidden=true;$('call-check-status').textContent='No background call notifications. Check here for a pending invitation.';
  $('dm-inbox').hidden=!inbox;$('dm-inbox-back').hidden=inbox;
  for (const id of ['dm-thread', 'dm-form', 'dm-safety']) $(id).hidden = !thread;
  $('dm-blocked').hidden = thread||inbox; $('dm-older').hidden = true; $('dm-unblock').hidden = true;
  if(inbox){DM.peerShown=null;$('dm-title').textContent='Messages';dmInboxLoad();return;}
  if (!thread) { DM.peerShown = null; $('dm-title').textContent = 'Blocked people'; dmBlockedList(); return; }
  if (DM.peerShown !== DM.peer.id) { DM.seen = new Map(); DM.more = false; DM.all = []; DM.peerShown = DM.peer.id; }
  $('dm-input').value = DM.drafts[DM.peer.id] || ''; // per-peer draft: one person's unsent text never carries to another
  $('dm-title').textContent = 'Message ' + DM.peer.name; $('dm-thread').innerHTML = ''; $('dm-send').disabled = false;
  dmPoll(); DM.timer = setInterval(dmPoll, 3000);
}
function dmStop() { callStop(); if (DM.timer || DM.peerShown) dmSaveDraft(); DM.gen++; DM.polling = false; DM.loadingOlder = false; clearInterval(DM.timer); DM.timer = null; }
function dmWire() {
 $('call-invite').onclick=()=>callAction('invite');$('call-accept').onclick=()=>callAction('accept');$('call-end').onclick=()=>callAction('end');$('call-options').onclick=callOptions;
  $('chat-tab-global').onclick=()=>chatSetTab('global');$('chat-tab-area').onclick=()=>chatSetTab('area');
  $('chat-quick').onclick = ev => { const b = ev.target.closest('button'); if (!b) return; const v = b.dataset.send || b.textContent; /* #362 the pill draws its reaction but still sends the character, so the other side gets a real emoji and not an image */ const i = $('chat-input'); i.value = (i.value ? i.value + ' ' : '') + v; i.focus(); if (v.length <= 3 || /\?$/.test(v)) $('chat-form').requestSubmit(); };
  $('chat-form').onsubmit = async ev => {
    ev.preventDefault(); const text = $('chat-input').value.trim(); if (!text || !state.account || !state.account.playerId) return;
    $('chat-send').disabled = true;
    try {
      const r = await api('/players/' + state.account.playerId + '/chat', { method: 'POST', body: JSON.stringify({ room: chatRoomKey(), body: text }) });
      $('chat-input').value = ''; if (r.message) chatAppend([r.message]); chatStatus(''); bumpGoal('chat'); markStep('chat'); sfxSend(); /* #198 batch 6 */ /* #368 the arrival record learns that this player talked */
    } catch (e) {
      /* #1376 the player asked to say something and the server said no, so it is a refusal and it is heard: the same cue as
         every other refusal, not a status line alone. A 429 is the one that matters - it is the server refusing this message
         for rate, and before this it was the quietest "no" in the game. Every 4xx from this route is the same class (429 too
         fast, 422 unsafe words, 400 empty or unknown room), so all of them refuse with their own words; a 5xx or a network
         failure is not a refusal and keeps the status line. */
      const msg = e.status === 429 ? 'Slow down a little.' : refusalText(e, 'Could not send that.');
      if (e.status >= 400 && e.status < 500) refuse(msg, 'chat'); else chatStatus(msg, true);
    }
    finally { $('chat-send').disabled = false; }
  };
  $('call-check').onclick=callInboxCheck;$('call-check-open').onclick=callInboxOpen;$('call-cleanup-retry').onclick=callRetryCleanup;$('btn-messages').onclick=dmShowInbox;$('dm-inbox-back').onclick=dmShowInbox;$('dm-inbox-more').onclick=()=>dmInboxLoad(true);
  $('dm-older').onclick = dmLoadOlder;
  $('dm-input').addEventListener('input', () => { if (DM.peerShown) DM.rev[DM.peerShown] = (DM.rev[DM.peerShown] || 0) + 1; });
  $('dm-form').onsubmit = async ev => {
    ev.preventDefault(); const text = $('dm-input').value.trim(); const gen = DM.gen, id = DM.peer && DM.peer.id; if (!text || !id) return;
    const rev0 = DM.rev[id] || 0; // input revision at click: any typing afterwards (even identical text) means the box holds a NEW draft
    $('dm-send').disabled = true;
    try { await dmApi('/dm', { to: id, body: text }); sfxSend(); /* #198 batch 6 */ if ((DM.rev[id] || 0) === rev0) { if (DM.peerShown === id && DM.peer && DM.peer.id === id && state.panel === 'dm' && $('dm-input').value.trim() === text) $('dm-input').value = ''; if (DM.drafts[id] === text) delete DM.drafts[id]; } /* untouched since the click: clear what was sent; edited since: keep it */ if (dmLive(gen, id)) { $('dm-send').disabled = false; dmPoll(); } }
    catch (e) { if (dmLive(gen, id)) { dmMsg(e.status === 403 ? 'You cannot message this person.' : e.message); $('dm-send').disabled = e.status === 403; $('dm-unblock').hidden = e.status !== 403; } }
  };
  $('dm-block').onclick = async () => {
    const id0 = DM.peer && DM.peer.id, name = DM.peer && DM.peer.name; if (!id0 || !confirm('Block ' + name + '? Neither of you can message or voice-chat with the other until you unblock.')) return;
    const gen = ++DM.gen, id = id0; DM.polling = false; DM.loadingOlder = false; // invalidates every in-flight poll/page/send completion from before the block
    $('dm-send').disabled = true; // no sending while the block request is pending; restored below if it fails
    try { await dmApi('/block', { target: id }); if (dmLive(gen, id)) { dmMsg('Blocked. You can unblock from this screen or from the Voice panel (Blocked people).'); DM.polling = false; dmPoll(); } } catch (e) { if (dmLive(gen, id)) { dmMsg(e.message); $('dm-send').disabled = false; } }
  };
  $('dm-unblock').onclick = async () => {
    const id = DM.peer && DM.peer.id; if (!id) return; const gen = ++DM.gen; DM.polling = false; DM.loadingOlder = false;
    try { await dmApi('/unblock', { target: id }); if (dmLive(gen, id)) { dmMsg('Unblocked.'); DM.polling = false; dmPoll(); } } catch (e) { if (dmLive(gen, id)) dmMsg(e.message); }
  };
  $('dm-report').onclick = async () => {
    const gen = DM.gen, id = DM.peer && DM.peer.id; if (!id) return;
    try { await dmApi('/report', { target: id, category: $('dm-cat').value }); if (dmLive(gen, id)) dmMsg('Reported. Reports are only saved for now and nobody reviews them yet, so use Block to stop messages from this person.'); } catch (e) { if (dmLive(gen, id)) dmMsg(e.message); }
  };
  const vb = document.createElement('button'); vb.className = 'lk-mini lk-tap'; vb.id = 'voice-blocked'; vb.textContent = 'Blocked people'; vb.hidden = true; vb.onclick = () => { DM.mode='blocked';DM.peer = null; if (state.panel === 'dm') state.panel = 'none'; setPanel('dm'); };
  $('panel-voice').appendChild(vb);
}
dmWire();

/* Private invitation preview, separately gated from text. No capture or voice join. */
let callComposition=null;const callPendingCleanup=new Map();
function callCleanupRender(){ $('call-cleanup').hidden=!callPendingCleanup.size; }
async function callRetryCleanup(){const button=$('call-cleanup-retry');if(button.disabled)return;button.disabled=true;let failed=false;for(const [id,cleanup] of callPendingCleanup){try{await cleanup();if(callPendingCleanup.get(id)===cleanup)callPendingCleanup.delete(id);}catch{failed=true;}}button.disabled=false;$('call-cleanup-status').textContent=failed?'Still unconfirmed. Audio remains off. Retry when connected.':'';callCleanupRender();}

const CALL_UI={timer:null,gen:0,busy:false,call:null,loaded:false};
function callStop(){callComposition?.dispose();callComposition=null;$('call-options-panel').hidden=true;clearInterval(CALL_UI.timer);CALL_UI.timer=null;CALL_UI.gen++;CALL_UI.busy=false;CALL_UI.loaded=false;CALL_UI.call=null;$('dm-call').hidden=true;}
function callRender(){
 const c=CALL_UI.call,same=c&&DM.peer&&c.peer===DM.peer.id,busy=CALL_UI.busy;
 $('call-state').textContent=!CALL_UI.loaded?'Checking invitation...':!c?'No private call pending.':!same?'Another private invitation or call is pending. End it in its conversation before inviting here.':c.state==='accepted'?'Invitation accepted. No audio connected.':c.incoming?'This person invited you. Accept or decline without using your microphone.':'Waiting for this person to accept. No audio connected.';
 $('call-invite').hidden=!!c||!CALL_UI.loaded;$('call-accept').hidden=!(same&&c.incoming&&c.state==='ringing');$('call-end').hidden=!same;
 $('call-options').hidden=!(same&&c.state==='accepted');$('call-options').disabled=busy;
 $('call-end').textContent=c&&c.state==='accepted'?'End invitation':c&&c.incoming?'Decline':'Cancel invitation';
 for(const id of ['call-invite','call-accept','call-end'])$(id).disabled=busy;
}
function callOpen(){CALL_UI.loaded=false;$('call-error').textContent='';callRender();callCheck();CALL_UI.timer=setInterval(callCheck,3000);}
async function callCheck(){
 if(!PAIR_UI_ON||!DM.peer||state.panel!=='dm'||CALL_UI.busy)return;
 const gen=CALL_UI.gen,id=DM.peer.id;CALL_UI.busy=true;
 try{const r=await dmApi('/private-call');if(gen!==CALL_UI.gen||!dmLive(DM.gen,id))return;const old=CALL_UI.call;CALL_UI.call=r.call;CALL_UI.loaded=true;if(old&&!r.call)$('call-error').textContent='Invitation ended or expired. You can invite again.';else if($('call-error').textContent.startsWith('Could not check'))$('call-error').textContent='';callRender();}
 catch(e){if(gen===CALL_UI.gen){CALL_UI.loaded=false;$('call-error').textContent='Could not check invitation. Retrying while this chat is open.';callRender();}}
 finally{if(gen===CALL_UI.gen){CALL_UI.busy=false;callRender();}}
}
async function callAction(action){
 if(!PAIR_UI_ON||!DM.peer||state.panel!=='dm'||CALL_UI.busy)return;
 const gen=CALL_UI.gen,peer=DM.peer.id,c=CALL_UI.call;
 if(action!=='invite'&&(!c||c.peer!==peer))return;
 CALL_UI.busy=true;$('call-error').textContent='';callRender();
 try{const r=await dmApi('/private-call/'+action,action==='invite'?{to:peer}:{id:c.id});if(gen!==CALL_UI.gen)return;CALL_UI.call=action==='end'?null:r.call;CALL_UI.loaded=true;callRender();}
 catch(e){if(gen===CALL_UI.gen)$('call-error').textContent=e.message;}
 finally{if(gen===CALL_UI.gen){CALL_UI.busy=false;callRender();}}
}

async function callOptions(){
 if(!PAIR_UI_ON||CALL_UI.busy||!DM.peer||!CALL_UI.call||CALL_UI.call.peer!==DM.peer.id||CALL_UI.call.state!=='accepted')return;
 const gen=CALL_UI.gen,c=CALL_UI.call,peer={...DM.peer},owner=state.account.playerId;CALL_UI.busy=true;callRender();
 try{const {mountPrivateCall}=await import('./private-call-composition.js');if(gen!==CALL_UI.gen)return;
  callComposition?.dispose();const root=$('call-options-panel');root.hidden=false;root.style.cssText='position:fixed;inset:0 0 0 31px;z-index:100;background:#103f35;color:#e4eadf;padding:24px;overflow:auto;box-sizing:border-box';
  callComposition=mountPrivateCall(root,{api:dmApi,callId:c.id,peerId:peer.id,playerId:state.account.playerId,peerName:peer.name,iceServers:V.ice||ICE,acquireAudio:()=>navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}}),onCleanupError:()=>{callPendingCleanup.set(c.id,async()=>{if(state.account.playerId!==owner)throw new Error('Rejoin the same account to finish cleanup');try{await dmApi('/private-call/end',{id:c.id});}catch(e){if(e.status!==404)throw e;}});callCleanupRender();},onDismiss:()=>{callComposition?.dispose();callComposition=null;root.hidden=true;}});
 }catch(e){if(gen===CALL_UI.gen)$('call-error').textContent=e.message;}
 finally{if(gen===CALL_UI.gen){CALL_UI.busy=false;callRender();}}
}

let callInboxFound=null;
async function callInboxCheck(){
 if(!PAIR_UI_ON||DM.mode!=='inbox'||state.panel!=='dm'||$('call-check').disabled)return;
 const gen=DM.gen;$('call-check').disabled=true;$('call-check-status').textContent='Checking your private invitation...';$('call-check-open').hidden=true;callInboxFound=null;
 try{const r=await dmApi('/private-call');if(gen!==DM.gen||DM.mode!=='inbox'||state.panel!=='dm')return;
 callInboxFound=r.call;$('call-check-status').textContent=r.call?(r.call.incoming?'Invitation from ':'Invitation with ')+(r.call.peerName||'Unknown player')+'. Opening it does not connect audio.':'No pending private invitation. You can check again.';$('call-check-open').hidden=!r.call;
 }catch{if(gen===DM.gen)$('call-check-status').textContent='Could not check invitations. Try again when connected.';}
 finally{$('call-check').disabled=false;}
}
function callInboxOpen(){if(!PAIR_UI_ON||!callInboxFound||DM.mode!=='inbox'||state.panel!=='dm')return;DM.mode='thread';DM.peer={id:callInboxFound.peer,name:callInboxFound.peerName||'Unknown player'};dmOpen();}

/* HUD v2: keep goal and landmark chips below the HUD even when its pills wrap */
try { const hud = document.querySelector('.lk-hud'); if (hud) { const setH = () => document.documentElement.style.setProperty('--hud-h', Math.ceil(hud.getBoundingClientRect().bottom) + 'px'); setH(); if (window.ResizeObserver) new ResizeObserver(setH).observe(hud); addEventListener('resize', setH); } } catch (e) {}


/* Dec 4: minting as an in-game experience - emblem cards with real eligibility states (locked with progress, mintable, minted),
   original SVG emblems, mint celebration. Eligibility mirrors server BADGE_DEFS from the player's own record. */
const BADGE_ART = {
  1: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.4-3 8.4-7 10-4-1.6-7-5.6-7-10V6z"/><path d="M12 8.2l1.2 2.4 2.6.4-1.9 1.9.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.9 2.6-.4z"/></svg>',
  2: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2.2 4.8-4.8 2.2 2.2-4.8z"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/></svg>',
  3: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5v13"/><path d="M12 5.5c3.4 1.2 5.4 4 5.9 8H12z"/><path d="M12 8.5c-2.3.9-3.6 2.7-4 5h4z"/><path d="M4.5 18.5c2.3 1.6 4.7 2 7.5 2s5.2-.4 7.5-2"/></svg>',
  4: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17.5h16"/><path d="M5 17.5L3.8 8l4.7 3.4L12 5.5l3.5 5.9L20.2 8 19 17.5z"/></svg>',
  5: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 13.5L3 11l1.5-1.5 5.5.8 3.4-3.8c.8-.9 2-1.4 2.9-1.2.5.1.8.5.7 1-.2.9-.9 1.9-1.8 2.6l-3.2 2.8.9 5.5-1.5 1.5-2.4-5.2z" transform="rotate(45 12 12)"/><path d="M6 18l2.5-2.5M18 6l-2.5 2.5" transform="rotate(45 12 12)"/></svg>'
};
const SEASON_ART = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5V4.5"/><path d="M4 19.5h16"/><path d="M7.5 15.5l3.5-4 3 2.5 4.5-6"/></svg>';
/* P2-6: read-only chain reconcile. Claimed/published state must survive a new device or cleared storage,
   so renderBadges asks the chain (eth_call via the same-origin /ely-rpc proxy, no ethers, no wallet prompt)
   and treats it as truth; the localStorage maps below only remember tx hashes for the explorer links. */
const CHAIN_READ_TTL = 60000;
let chainReadCache = { wallet: '', at: 0, data: null };
async function chainClaimed(contract, seasonContract, wallet) {
  if (!contract || !/^0x[0-9a-fA-F]{40}$/.test(wallet || '')) return null;
  const key = String(wallet).toLowerCase();
  if (chainReadCache.wallet === key && Date.now() - chainReadCache.at < CHAIN_READ_TTL) return chainReadCache.data;
  try {
    const addr = key.slice(2).padStart(64, '0');
    const call = async (to, data) => {
      const r = await fetch('/ely-rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data }, 'latest'] }) });
      const j = await r.json();
      if (!(j && typeof j.result === 'string' && /^0x[0-9a-fA-F]{64}$/.test(j.result))) throw new Error('rpc read failed'); /* #12 a failed read is unknown, not zero */
      return BigInt(j.result);
    };
    const SEL_TOB = '0xca9e306c', SEL_PTS = '0x4c4bd4c6', SEL_HAS = '0x28d3faed'; /* tokenOfBadge(address,uint256), pointsOf(uint256,address), hasRecord(uint256,address) */
    const SEASON1 = ''.padStart(63, '0') + '1';
    const claimed = {};
    const ids = await Promise.all([1, 2, 3, 4, 5].map(id => call(contract, SEL_TOB + addr + String(id).padStart(64, '0'))));
    ids.forEach((t, i) => { if (t > 0n) claimed[i + 1] = t; });
    let season = null;
    if (seasonContract) { const [p, h] = await Promise.all([call(seasonContract, SEL_PTS + SEASON1 + addr), call(seasonContract, SEL_HAS + SEASON1 + addr)]); season = { points: Number(p), has: h > 0n }; }
    const data = { claimed, season };
    chainReadCache = { wallet: key, at: Date.now(), data };
    return data;
  } catch { return null; }
}
async function renderBadges() {
  const ul = $('badge-list'), msg = $('badge-msg'); if (!ul) return;
  ul.replaceChildren(...[1, 2, 3, 4].map(() => { const sk = document.createElement('li'); sk.className = 'lk-mintcard lk-skel'; sk.setAttribute('aria-hidden', 'true'); return sk; })); /* skeletons: no wrong-state flash while the record loads */
  let info, me = null; /* parallel fetches: the card render waits on both, so they go together */
  try { const [i, m] = await Promise.all([fetch('/api/badges/info').then(r => r.json()), state.account && state.account.playerId ? api('/players/' + state.account.playerId).then(r => r.player).catch(() => null) : Promise.resolve(null)]); info = i; me = m; } catch { return; }
  if (!info.enabled) { ul.replaceChildren(); msg.textContent = 'Badges are not open yet.'; return; }
  const chain = await chainClaimed(info.contract, info.season, (me && me.wallet) || state.wallet); /* read-only reconcile: the chain is the truth for claimed/published, localStorage is only a cache of it (new device, cleared storage) */
  const pts = me ? (Number(me.points) || 0) : (Number(state.points) || 0);
  const TARGET = { 2: 100, 3: 500, 4: 1000 };
  const eligible = b => b.id === 1 ? Boolean(me && me.founder) : b.id === 5 ? Boolean(me && me.pilot) : pts >= (TARGET[b.id] || 0);
  ul.replaceChildren();
  let claimedMap = {}; try { claimedMap = JSON.parse(localStorage.getItem('vagroClaimed') || '{}'); } catch {} /* Dec 4: device-local record of this wallet's mints, so async passport re-renders keep the Minted state and no second tap fires a reverting tx */
  for (const b of info.badges) {
    const li = document.createElement('li');
    const chainTok = chain && chain.claimed[b.id]; /* on-chain mint, seen from any device */
    const claimed = !!claimedMap[b.id] || !!chainTok, ok = eligible(b);
    li.className = 'lk-mintcard ' + (claimed ? 'claimed' : ok ? (state.walletVerified ? 'mintable' : 'needwallet') : 'locked');
    li.dataset.badge = b.id;
    const art = document.createElement('span'); art.className = 'lk-mintcard-art'; const artImg = document.createElement('img'); artImg.src = '/art/badge-' + b.id + '-256.png'; artImg.alt = ''; artImg.loading = 'lazy'; art.append(artImg); /* the real NFT card art, same image wallets show */
    const txt = document.createElement('span'); txt.className = 'lk-mintcard-txt';
    const s = document.createElement('strong'); s.textContent = b.name;
    const r = document.createElement('span'); r.className = 'lk-mintcard-rule'; r.textContent = b.rule;
    txt.append(s, r);
    if (claimed) { const link = document.createElement('a'); link.className = 'lk-mintcard-tx'; link.href = claimedMap[b.id] ? CHAIN.explorer + '/tx/' + claimedMap[b.id] : CHAIN.explorer + '/token/' + info.contract + '/instance/' + chainTok; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'View on ' + CHAIN.chainName; txt.append(link); } /* tx hash from this device when we have it, the token itself when the chain told us */
    if (!claimed && !ok && TARGET[b.id]) {
      const bar = document.createElement('span'); bar.className = 'lk-mintcard-bar';
      const fill = document.createElement('i'); fill.style.width = Math.min(100, Math.round(pts / TARGET[b.id] * 100)) + '%'; bar.append(fill);
      const num = document.createElement('span'); num.className = 'lk-mintcard-num'; num.textContent = pts + ' / ' + TARGET[b.id] + ' points';
      txt.append(bar, num);
    }
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'lk-btn lk-mintcard-mintbtn';
    if (claimed) { btn.textContent = 'Minted \u2713'; btn.disabled = true; }
    else if (!ok) { btn.textContent = 'Locked'; btn.disabled = true; }
    else if (!state.walletVerified) { btn.textContent = 'Verify wallet'; btn.disabled = false; btn.onclick = async () => { await walletConnect(); renderBadges(); }; }
    else {
      btn.textContent = 'Mint';
      btn.onclick = async () => { btn.disabled = true; btn.textContent = 'Minting...'; msg.textContent = 'Checking eligibility...';
        let minted = null; /* #501 the cue fires on this, after the error path has closed */
        try {
          const att = await api('/players/' + state.account.playerId + '/badges/attest', { method: 'POST', body: JSON.stringify({ badgeId: b.id }) });
          if (att && att.error) throw new Error(att.error);
          const m = await loadChunk(import('/badges.js')); const hash = await m.claimBadge(att, t => { msg.textContent = t; });
          claimedMap[b.id] = hash; try { localStorage.setItem('vagroClaimed', JSON.stringify(claimedMap)); } catch {}
          minted = hash;
          renderBadges().then(() => { const c = ul.querySelector('[data-badge="' + b.id + '"]'); if (c) c.classList.add('lk-mintcard-minted'); }); /* re-render from the persisted record: a passport refresh can land during the mint and rebuild the rows */
          msg.textContent = 'Minted ' + b.name + '. Transaction ' + hash.slice(0, 12) + '...';
        } catch (e) { if (!isUserReject(e)) safeSfx(sfxBadgeFail); msg.textContent = String((e && (e.shortMessage || e.message)) || e).slice(0, 160); btn.textContent = 'Mint'; }
        /* #501 outside the try on purpose: a throw from the cue must never be caught as a failed claim and re-arm a button
           for a transaction the chain already accepted. Once per claim, on the resolved hash, and never on a render. */
        if (minted) safeSfx(sfxBadge);
        btn.disabled = !state.walletVerified || !!claimedMap[b.id]; };
    }
    li.append(art, txt, btn); ul.append(li);
  }
  if (info.season) {
    let pub = null; try { pub = JSON.parse(localStorage.getItem('vagroSeasonPub') || 'null'); } catch {} /* Dec 4: device-local record of the last publish; re-arms only when points grew */
    const pubPts = Math.max(pub ? (pub.points || 0) : 0, chain && chain.season ? chain.season.points : 0); /* chain truth wins: a publish from another device still counts */
    const everPub = Boolean(pub && pub.hash) || Boolean(chain && chain.season && chain.season.has);
    const current = pts >= 0 && me ? Boolean((me.points || 0) > pubPts) : false, done = Boolean(me && everPub && (me.points || 0) <= pubPts);
    const li = document.createElement('li'); li.className = 'lk-mintcard ' + (done ? 'claimed' : state.walletVerified ? 'mintable' : 'needwallet');
    const art = document.createElement('span'); art.className = 'lk-mintcard-art'; art.innerHTML = SEASON_ART;
    const txt = document.createElement('span'); txt.className = 'lk-mintcard-txt';
    const s = document.createElement('strong'); s.textContent = 'Season 1 record';
    const r = document.createElement('span'); r.className = 'lk-mintcard-rule'; r.textContent = 'Publish your points and achievements on ' + CHAIN.chainName + '. Stats only, it only ever moves forward.';
    txt.append(s, r);
    if (done) { if (pub && pub.hash && (pub.points || 0) >= (chain && chain.season ? chain.season.points : 0)) { const link = document.createElement('a'); link.className = 'lk-mintcard-tx'; link.href = CHAIN.explorer + '/tx/' + pub.hash; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'Published at ' + pubPts + ' points · View on X Layer'; txt.append(link); } else { const note = document.createElement('span'); note.className = 'lk-mintcard-rule'; note.textContent = 'Published at ' + pubPts + ' points.'; txt.append(note); } }
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'lk-btn lk-mintcard-mintbtn';
    if (done) { btn.textContent = 'Published \u2713'; btn.disabled = true; }
    else if (chain === null && state.walletVerified && /^0x[0-9a-fA-F]{40}$/.test((me && me.wallet) || state.wallet || '')) { /* #12 chain read failed: do not offer Publish on a guess */
      btn.textContent = 'Retry'; btn.disabled = false; msg.textContent = 'Could not check your published record. Retry.'; btn.onclick = () => { chainReadCache = { wallet: '', at: 0, data: null }; renderBadges(); };
    }
    else {
      btn.textContent = !state.walletVerified ? 'Verify wallet' : (current ? 'Publish update' : 'Publish record'); btn.disabled = false;
      if (!state.walletVerified) btn.onclick = async () => { await walletConnect(); renderBadges(); };
      else btn.onclick = async () => { btn.disabled = true; btn.textContent = 'Publishing...'; msg.textContent = 'Preparing your record...';
        try {
          const att = await api('/players/' + state.account.playerId + '/season/checkpoint', { method: 'POST', body: '{}' });
          const m = await loadChunk(import('/badges.js')); const hash = await m.publishSeason(att, t => { msg.textContent = t; });
          try { localStorage.setItem('vagroSeasonPub', JSON.stringify({ points: att.points, hash })); } catch {}
          renderBadges(); /* re-render from the persisted record, same race reason as badge mints */
          msg.textContent = 'Published ' + att.points + ' points. Transaction ' + hash.slice(0, 12) + '...';
        } catch (e) { msg.textContent = String((e && (e.shortMessage || e.message)) || e).slice(0, 160); btn.textContent = 'Publish record'; btn.disabled = !state.walletVerified; } };
    }
    li.append(art, txt, btn); ul.append(li);
  }
}

/* #195 Friends by exact username: request, accept, list. No messages. */
/* #237 a player's card floats over the world: you tapped someone standing next to you, so the world stays visible */
async function openPlayerCard(pid, name) {
  const old = document.getElementById('player-card'), oldScrim = document.getElementById('player-card-scrim');
  if (old) old.remove(); if (oldScrim) oldScrim.remove();
  const tag = document.querySelector('.lk-nametag-remote[data-pid="' + String(pid).replace(/"/g, '') + '"]');
  const tr = tag ? tag.getBoundingClientRect() : null;
  const scrim = document.createElement('div'); scrim.id = 'player-card-scrim'; scrim.className = 'pc-scrim';
  const box = document.createElement('div'); box.id = 'player-card'; box.className = 'pc-card'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Player card');
  box.innerHTML = '<header><h2></h2><button type="button" class="pc-x" aria-label="Close player card">Close</button></header><p class="pc-handle"></p><div class="pc-row"><button type="button" class="fr-addfriend">Add friend</button><button type="button" class="fr-watch">Watch</button><button type="button" class="fr-ride">Ride</button></div><p class="fr-msg" role="status"></p>';
  box.querySelector('h2').textContent = name;
  document.body.append(scrim, box);
  /* #240 place it at the bottom unless that box would actually cover the person you tapped */
  { const cr = box.getBoundingClientRect();
    if (tr && !(cr.right <= tr.left || tr.right <= cr.left || cr.bottom <= tr.top || tr.bottom <= cr.top)) box.classList.add('pc-top'); }
  const msg = box.querySelector('.fr-msg'), me = state.account && state.account.playerId;
  /* #242 the handle is the identity, so the card shows it under the display name */
  try { const d = await api('/players/' + encodeURIComponent(pid)); const h = d && d.player && d.player.handle;
    if (h && document.body.contains(box)) box.querySelector('.pc-handle').textContent = '@' + h; } catch {}
  const close = () => { box.remove(); scrim.remove(); };
  scrim.onclick = close; box.querySelector('.pc-x').onclick = close;
  const add = box.querySelector('.fr-addfriend');
  add.onclick = async () => { if (!me) { msg.textContent = 'Join first'; return; } add.disabled = true;
    try { const r = await api('/players/' + me + '/friend-request', { method: 'POST', body: JSON.stringify({ name }) });
      msg.textContent = r.status === 'friends' ? 'You are friends' : r.status === 'already friends' ? 'Already friends' : 'Request sent'; add.hidden = true; }
    catch (e) { msg.textContent = e.message; } finally { add.disabled = false; } };
  const wb = box.querySelector('.fr-watch'), rb = box.querySelector('.fr-ride'), rr = remotes.get(pid);
  wb.hidden = !rr; rb.hidden = !(rr && rr.veh);
  wb.onclick = () => { close(); specStart(pid, name); };
  rb.onclick = () => { close(); rideStart(pid, name); };
}

async function openFriends() {
  let box = document.getElementById('friends-sheet');
  if (box) box.remove();
  box = document.createElement('div'); box.id = 'friends-sheet'; box.className = 'fr-sheet'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Friends');
  box.innerHTML = '<header><h2>Friends</h2><button type="button" class="fr-x" aria-label="Close friends">Close</button></header><form class="fr-add"><input name="n" maxlength="24" placeholder="Username or @handle" autocomplete="off" aria-label="Friend username or handle"><button type="submit">Add</button></form><p class="fr-msg" role="status"></p><div class="fr-list"></div>';
  document.body.append(box);
  /* #1530 the second list, in the same sheet: the server's relationships above, this device's saved people below. */
  { const sec = document.createElement('section'); sec.className = 'fr-starred';
    const sh = document.createElement('p'); sh.className = 'lk-eyebrow'; sh.textContent = 'Starred';
    const sn = document.createElement('p'); sn.className = 'lk-sub fr-starred-note'; sn.textContent = 'Saved on this device. This is not a friend request, and the person listed was not told.';
    const sl = document.createElement('div'); sl.className = 'fr-starred-list';
    sec.append(sh, sn, sl); box.append(sec);
    const fill = async () => { try { const rows = await starredRows(fill); sl.replaceChildren(...rows); } catch { /* a list that cannot load says nothing rather than lying */ } };
    fill();
  }
  const msg = box.querySelector('.fr-msg'), list = box.querySelector('.fr-list');
  const id = state.account && state.account.playerId; if (!id) { msg.textContent = 'Join first'; return; }
  const post = (a, b) => api('/players/' + id + '/' + a, { method: 'POST', body: JSON.stringify(b) });
  const row = (p, btns) => { const r = document.createElement('div'); r.className = 'fr-row'; const n = document.createElement('span'); n.textContent = p.name + (p.handle ? ' \u00b7 @' + p.handle : ''); r.append(n); for (const [t, fn] of btns) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = async () => { try { await fn(); } catch (e) { msg.textContent = e.message; } await load(); }; r.append(b); } return r; };
  async function load() {
    try {
      const d = await api('/players/' + id + '/friends'); list.textContent = '';
      for (const p of d.incoming) list.append(row(p, [['Accept', () => post('friend-accept', { target: p.id })], ['No', () => post('friend-decline', { target: p.id })]]));
      for (const p of d.friends) list.append(row(p, [['Remove', () => post('friend-remove', { target: p.id })]]));
      for (const p of d.outgoing) { const r = row(p, []); r.append(Object.assign(document.createElement('em'), { textContent: 'sent' })); list.append(r); }
      if (!list.children.length) { const p = document.createElement('p'); p.className = 'lk-sub fr-empty'; p.textContent = 'No friends yet. Type a username or @handle above to add someone.'; const ib = document.createElement('button'); ib.type = 'button'; ib.className = 'lk-chip fr-empty'; ib.textContent = 'Invite a friend'; ib.setAttribute('aria-label', 'Open the invite panel and bring a friend to this city'); ib.onclick = () => { box.remove(); inviteOpen(); }; list.append(p, ib); }
    } catch (e) { msg.textContent = e.message; }
  }
  box.querySelector('.fr-x').onclick = () => box.remove();
  let picks = null;
  const paintPicks = () => { list.querySelectorAll('.fr-pick').forEach(b => b.remove()); if (!picks) return; list.querySelectorAll('.fr-empty').forEach(n => n.remove());
    for (const m of picks) { const b = document.createElement('button'); b.type = 'button'; b.className = 'lk-chip fr-pick';
      b.textContent = (m.name || 'Player') + (m.handle ? ' @' + m.handle : ''); b.setAttribute('aria-label', 'Add ' + (m.name || 'player') + (m.handle ? ' @' + m.handle : ''));
      b.onclick = () => pick(m.handle || m.name); list.prepend(b); } };
  const pick = async h => {
    try { const r = await post('friend-request', { handle: h, name: h });
      msg.textContent = r.status === 'friends' ? 'You are friends' : r.status === 'already friends' ? 'Already friends' : 'Request sent' + (r.handle ? ' to @' + r.handle : '');
      box.querySelector('form').n.value = ''; picks = null; }
    catch (e) { msg.textContent = e.message; /* #242 a shared name lists its handles instead of dead-ending */
      picks = e.data && Array.isArray(e.data.matches) ? e.data.matches : null; }
    await load(); paintPicks();
  };
  box.querySelector('form').onsubmit = async ev => { ev.preventDefault(); const v = ev.target.n.value.trim(); if (!v) return; await pick(v); };
  await load();
}

/* #244 the handle claim screen. Preview only: it opens from ?claim=1 and has no entry point in the game until main approves it. */
/* #245 the passport is where a player looks at who they are, so the handle lives there with a way to change it */
let _ppHandle = null;
async function fillPassportWho() {
  const nm = document.getElementById('pp-name'), hd = document.getElementById('pp-handle'), ed = document.getElementById('pp-handle-edit');
  if (!nm || !hd) return;
  nm.textContent = (state.account && state.account.name) || 'Explorer';
  const id = state.account && state.account.playerId; if (!id) { hd.textContent = ''; if (ed) ed.hidden = true; return; }
  if (_ppHandle === null) { try { const d = await api('/players/' + id); _ppHandle = (d.player && d.player.handle) || ''; } catch { _ppHandle = ''; } }
  hd.textContent = _ppHandle ? '@' + _ppHandle : 'no handle yet';
  if (ed && !ed.dataset.wired) { ed.dataset.wired = '1'; ed.onclick = () => openHandleClaim(); }
}
async function openHandleClaim() {
  const old = document.getElementById('handle-claim'); if (old) old.remove();
  const id = state.account && state.account.playerId; if (!id) return;
  const box = document.createElement('div'); box.id = 'handle-claim'; box.className = 'hc-card'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Your handle');
  box.innerHTML = '<header><h2>Your handle</h2><button type="button" class="fr-x" aria-label="Close handle screen">Close</button></header>'
    + '<p class="fr-sub">The name friends use to add you. Your display name over your head does not change.</p>'
    + '<p class="fr-now" id="hc-now">...</p>'
    + '<form class="fr-add"><input name="h" maxlength="20" autocomplete="off" spellcheck="false" aria-label="Your handle" placeholder="your_handle"><button type="submit">Save</button></form>'
    + '<p class="fr-msg" role="status"></p>';
  const scrim = document.createElement('div'); scrim.className = 'pc-scrim'; scrim.id = 'handle-claim-scrim';
  document.body.append(scrim, box);
  const msg = box.querySelector('.fr-msg'), inp = box.querySelector('input'), nowEl = box.querySelector('#hc-now');
  /* #245 the field is what the card is for, so it takes focus: no ring on Close, and a stray Enter saves instead of shutting the card */
  queueMicrotask(() => { try { inp.focus({ preventScroll: true }); } catch (e) {} });
  const close = () => { box.remove(); scrim.remove(); };
  box.querySelector('.fr-x').onclick = close; scrim.onclick = close;
  try { const d = await api('/players/' + id); nowEl.textContent = d.player && d.player.handle ? 'Now: @' + d.player.handle : 'No handle yet'; } catch (e) { nowEl.textContent = ''; }
  let t = null;
  inp.addEventListener('input', () => { clearTimeout(t); const v = inp.value.trim().toLowerCase().replace(/^@/, ''); if (v !== inp.value) inp.value = v;
    if (!v) { msg.textContent = ''; return; }
    t = setTimeout(async () => { try { const r = await api('/players/' + id + '/handle-check?h=' + encodeURIComponent(v)); msg.textContent = r.ok ? '@' + r.handle + ' is free' : r.reason; } catch (e) { msg.textContent = e.message; } }, 350); });
  box.querySelector('form').onsubmit = async ev => { ev.preventDefault(); const v = inp.value.trim(); if (!v) return;
    try { const r = await api('/players/' + id + '/handle-claim', { method: 'POST', body: JSON.stringify({ handle: v }) }); msg.textContent = 'Saved. You are @' + r.handle; nowEl.textContent = 'Now: @' + r.handle; _ppHandle = r.handle; fillPassportWho(); }
    catch (e) { msg.textContent = e.message; } };
}
{ let tries = 0; if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('claim')) {
  const go = () => { if (state.account && state.account.playerId) return openHandleClaim(); if (++tries < 120) setTimeout(go, 500); };
  go(); } }

/* #216 the drop banner is a pill like the points pill, so it reads as tappable: make the tap go somewhere.
   It stays inert mid-ride and mid-crossing, where opening the travel panel would fight the thing in progress. */
{ const gd = document.getElementById('goals-drop'); if (gd && !gd.dataset.tap) { gd.dataset.tap = '1';
  gd.addEventListener('click', () => { if (state.stage !== 'play' || state.transit || state.journey || state._ride || (player && player.vkind)) return; setPanel('goals'); const b = document.getElementById('btn-travel'); if (b) b.click(); else setPanel('travel'); });
} }
{ const dc = document.getElementById('drop-chip'); if (dc && !dc.dataset.tap) { dc.dataset.tap = '1';
  dc.setAttribute('role', 'button'); dc.tabIndex = 0;
  const go = () => { if (state.stage !== 'play' || state.transit || state.journey || state._ride || (player && player.vkind)) return; const b = document.getElementById('btn-travel'); if (b) b.click(); else setPanel('travel'); };
  dc.addEventListener('click', go);
  dc.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
} }
{ const fg = document.getElementById('first-goal'); if (fg && !fg.dataset.tap) { fg.dataset.tap = '1'; fg.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fg.click(); } }); /* #358 the pill is role=button, so it must answer the keyboard as well as the thumb */ fg.addEventListener('click', () => { if (fg.dataset.welcome === '1') { setPanel('goals'); return; } if (fg.dataset.trav === '1') { pushToast('The little traveler is hiding close to the spire', 'travhint', true); return; } /* #251 */ if (fg.dataset.trail === '1') { openTravelAt(fg.dataset.trailNext); return; } /* #554 the pill names the next stop, so the panel starts on it */ /* #553 the trail pill says "next London", which is a place to go, and its tap fell through to "Walk up to the landmark to stamp it" - an instruction about a different thing. The next stop is another city, so the tap opens travel, the same action the 'next' branch takes. */
    if (fg.dataset.next === '1') { const b = document.getElementById('btn-travel'); if (b) b.click(); else setPanel('travel'); return; } pushToast('Walk up to the landmark to stamp it'); /* #359 the stamp pill is live in every city now, so its tap always answers */ }); } } { const cg = document.querySelector('.lk-goal'); if (cg && !cg.dataset.tap) { cg.dataset.tap = '1'; /* #338 the bar sat on screen for a whole first session saying "City goal 120/500" with the meaning hidden in a desktop title attribute; on a phone there is no hover, so the number was unreadable. One tap, one line, in the words of what it actually counts (#250: everyone's collects in this city, wrapped at the target). */ const say = () => pushToast('Everyone collecting in this city adds to it. At 500 the round closes and a new one starts.', 'citygoal', true); cg.addEventListener('click', say); cg.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); say(); } }); } }
{ const dl = document.getElementById('daily-line'); if (dl && !dl.dataset.tap) { dl.dataset.tap = '1'; dl.addEventListener('click', () => { /* #334 the arrival line offers a place to go, so its tap opens travel; the goal line keeps opening goals */ /* #571 while the collect step owns this line, the useful action is a direction to the nearest item: the landmark chip has
     already taught the player that a chip with a bearing tells them where to go, and neither a list of goals nor a map of
     forty cities helps someone find an item twelve metres away. */
    /* #581 the tap has to work in the state the line is actually alone on screen, which is not the state where the mission
       queue is on collect: measured live, a player who had collected two items but not stamped saw this line with the queue
       on stamp, and the old test sent the tap to the goals panel instead of turning the camera. The line's own goal decides,
       and the target is the same nearest live pickup the count beside it reads. */
    if ((state._dailyKey === 'collect' || missionStep() === 'collect')) { const p = nearestPickupPoint(); if (p && p.d > 0.5) {
      cam.yaw = bearingTo(p.x, p.z); pushToast(Math.round(p.d) + ' m that way', 'goal', true); return; } }
    if (dl.dataset.travel === '1') { const b = document.getElementById('btn-travel'); if (b) b.click(); else setPanel('travel'); return; } setPanel('goals'); }); } } /* #256 the daily line opens the goals list */ /* UX: the goal pill reads as tappable, so say what to do */
