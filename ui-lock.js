/* ui-lock.js - PIN lock. The PIN is stored only as a salted hash on this phone.
   It is a screen lock for your privacy, not encryption of the data. */
const PIN_KEY = 'mda_pin', PINLEN_KEY = 'mda_pinlen', LOCKDELAY_KEY = 'mda_lockdelay';
let pinBuf = '', lockedFlag = false, covering = false, pinFails = 0, pinWait = 0, hiddenAt = 0;

function pinSet() { return !!localStorage.getItem(PIN_KEY); }
function pinLen() { return Number(localStorage.getItem(PINLEN_KEY)) || 4; }
function lockDelay() { const v = localStorage.getItem(LOCKDELAY_KEY); return v === null ? 60 : Number(v); }

async function hashPin(pin, salt) {
  const s = salt + ':' + pin;
  if (window.crypto && crypto.subtle && window.TextEncoder) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return 'f' + h.toString(16);
}
async function setPin(pin) {
  const salt = Math.random().toString(36).slice(2, 10);
  localStorage.setItem(PIN_KEY, salt + ':' + await hashPin(pin, salt));
  localStorage.setItem(PINLEN_KEY, String(pin.length));
}
async function checkPin(pin) {
  const v = localStorage.getItem(PIN_KEY) || '', i = v.indexOf(':');
  return i > 0 && (await hashPin(pin, v.slice(0, i))) === v.slice(i + 1);
}
function removePin() { localStorage.removeItem(PIN_KEY); localStorage.removeItem(PINLEN_KEY); }

/* ---------- lock screen ---------- */
function lockEl() {
  let d = $('lock');
  if (!d) { d = document.createElement('div'); d.id = 'lock'; document.body.appendChild(d); }
  return d;
}

function lockUI(msg) {
  const dots = Array.from({ length: pinLen() }).map((_, i) => '<i class="' + (i < pinBuf.length ? 'on' : '') + '"></i>').join('');
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
  lockEl().innerHTML = '<div class="lk"><div class="lkt">My Daily Accounts</div><div class="lks">' + esc(msg || 'Enter PIN') + '</div><div class="dots">' + dots + '</div><div class="pad">' +
    keys.map(k => k === '' ? '<span></span>' : '<button onclick="pinKey(\'' + k + '\')">' + (k === 'del' ? '&#9003;' : k) + '</button>').join('') +
    '</div><button class="link lkf" onclick="forgotPin()">Forgot PIN?</button></div>';
}

function showLock(msg) { pinBuf = ''; lockEl().style.display = 'block'; lockUI(msg); }
function lockNow() { lockedFlag = true; showLock(''); }
function unlock() { lockedFlag = false; covering = false; pinBuf = ''; lockEl().style.display = 'none'; render(); }

async function pinKey(k) {
  if (Date.now() < pinWait) return;
  if (k === 'del') pinBuf = pinBuf.slice(0, -1);
  else if (pinBuf.length < pinLen()) pinBuf += k;
  lockUI('');
  if (pinBuf.length !== pinLen()) return;
  if (await checkPin(pinBuf)) { pinFails = 0; unlock(); return; }
  pinFails++; pinBuf = '';
  if (pinFails >= 5) { pinFails = 0; pinWait = Date.now() + 30000; lockUI('Too many wrong tries. Wait 30 seconds'); }
  else lockUI('Wrong PIN');
}

function forgotPin() {
  lockEl().innerHTML = '<div class="lk"><div class="lkt">Reset PIN</div><div class="lks">Enter your sync secret key to remove the PIN</div>' +
    '<input type="password" id="fp_key" autocomplete="off"><div id="fp_err" class="lke"></div>' +
    '<button class="btn" onclick="resetPin()">Remove PIN</button><button class="btn add" onclick="lockUI(\'\')">Back</button></div>';
}

function resetPin() {
  const key = $('fp_key').value.trim(), real = cfg().key;
  if (real && key === real) { removePin(); unlock(); toast('PIN removed'); }
  else $('fp_err').textContent = real ? 'Wrong key' : 'The sync key is not set on this phone, so the PIN cannot be reset here';
}

// hide the screen when the app goes to the background, and lock again if it stayed away long enough
document.addEventListener('visibilitychange', () => {
  if (!pinSet()) return;
  if (document.visibilityState === 'hidden') {
    hiddenAt = Date.now();
    if (!lockedFlag) { covering = true; showLock(''); }
  } else if (covering) {
    covering = false;
    if (Date.now() - hiddenAt < lockDelay() * 1000) lockEl().style.display = 'none';
    else lockedFlag = true;
  }
});

/* ---------- settings: set / change / remove PIN ---------- */
function lockSettingsHtml() {
  if (!pinSet()) return '<h2>App lock</h2><div class="hint">Ask for a PIN every time the app opens. If you forget it, you can reset it with your sync secret key.</div><button class="btn add" onclick="openPinSetup(false)">Set PIN</button>';
  const d = String(lockDelay());
  return '<h2>App lock</h2><div class="hint">PIN lock is on.</div>' +
    fld('Ask for PIN again after', '<select onchange="localStorage.setItem(LOCKDELAY_KEY,this.value)"><option value="0"' + (d === '0' ? ' selected' : '') + '>Every time I leave the app</option><option value="60"' + (d === '60' ? ' selected' : '') + '>1 minute</option><option value="300"' + (d === '300' ? ' selected' : '') + '>5 minutes</option></select>') +
    '<button class="btn add" onclick="openPinSetup(true)">Change PIN</button><button class="btn ghost" onclick="openPinRemove()">Remove PIN</button>';
}

function openPinSetup(change) {
  modal('<h3>' + (change ? 'Change PIN' : 'Set PIN') + '</h3>' +
    (change ? fld('Current PIN', '<input type="password" inputmode="numeric" maxlength="6" id="pn_old" autocomplete="off">') : '') +
    fld('New PIN (4 to 6 digits)', '<input type="password" inputmode="numeric" maxlength="6" id="pn_new" autocomplete="off">') +
    fld('Confirm PIN', '<input type="password" inputmode="numeric" maxlength="6" id="pn_conf" autocomplete="off">') +
    '<div id="err" class="err"></div><button class="btn" id="sv" onclick="savePin(' + (change ? 'true' : 'false') + ')">Save PIN</button>');
}

async function savePin(change) {
  const n = $('pn_new').value.trim(), c = $('pn_conf').value.trim();
  if (change && !(await checkPin($('pn_old').value.trim()))) return showErr('Current PIN is wrong');
  if (!/^\d{4,6}$/.test(n)) return showErr('PIN must be 4 to 6 digits');
  if (n !== c) return showErr('The two PINs do not match');
  await setPin(n);
  closeModal(); toast('PIN saved');
}

function openPinRemove() {
  modal('<h3>Remove PIN</h3>' + fld('Current PIN', '<input type="password" inputmode="numeric" maxlength="6" id="pn_old" autocomplete="off">') +
    '<div id="err" class="err"></div><button class="btn" id="sv" style="background:var(--exp)" onclick="doRemovePin()">Remove PIN</button><button class="btn add" onclick="closeModal()">Cancel</button>');
}

async function doRemovePin() {
  if (!(await checkPin($('pn_old').value.trim()))) return showErr('Current PIN is wrong');
  removePin(); closeModal(); toast('PIN removed');
}
