// The House 3D sidebar panel. Home Assistant gives it `hass`; the dashboard itself runs in a same-origin iframe and reads hass from
// window.parent.__house3d. Add ?kiosk to the address (or turn it on in Setup) to hide the Home Assistant sidebar and header.
class House3DPanel extends HTMLElement {
  constructor() { super(); this._hass = null; this._built = false; }
  set panel(p) { this._app = p.config.app; this._admin = !!p.config.admin; this._build(); }
  set hass(h) {
    this._hass = h;
    window.__house3d = window.__house3d || {};
    Object.defineProperty(window.__house3d, 'hass', {configurable: true, get: () => this._hass});
    this._build();
    this._frame?.contentWindow?.house3dHass?.();
  }
  set narrow(n) { this._narrow = n; }
  async _build() {
    if (this._built || !this._app || !this._hass) return;    // the page needs hass the moment it starts
    this._built = true;
    const v = await fetch(`${this._app}/version.txt?t=${Date.now()}`, {cache: 'no-store'}).then(r => r.ok ? r.text() : '').catch(() => '');
    // the frame fills this box; the box takes the whole height Home Assistant gives it, or the window height if the page around it gives none
    this.style.cssText = 'display:block;position:relative;height:100%;min-height:100vh;min-height:100dvh;width:100%';
    const q = new URLSearchParams(location.search);
    const kiosk = q.has('kiosk') || localStorage.getItem('house3d.kiosk') === '1';      // the address, or the switch on the Setup page (kept per browser)
    const phone = matchMedia('(max-width: 700px)').matches;
    const mode = q.has('phone') ? 'phone' : phone ? 'phone' : 'tablet';
    const frame = document.createElement('iframe');
    frame.style.cssText = 'border:0;position:absolute;inset:0;width:100%;height:100%;display:block;background:#0b0d11';
    frame.allow = 'fullscreen';
    frame.src = `${this._app}/preview.html?${mode}${this._admin ? '&admin' : '&admin=0'}${kiosk ? '&kiosk' : ''}${q.has('selftest') ? '&selftest' : ''}${v ? '&v=' + encodeURIComponent(v.trim()) : ''}`;
    this._frame = frame;
    this.appendChild(frame);
    if (kiosk) hideChrome();
  }
}
// hide the sidebar and let the panel use the whole window, from inside the Home Assistant frontend
function hideChrome() {
  const apply = () => {
    const main = document.querySelector('home-assistant')?.shadowRoot?.querySelector('home-assistant-main');
    const root = main?.shadowRoot;
    if (!root) return false;
    if (!root.querySelector('#house3d-kiosk')) {
      const style = document.createElement('style');
      style.id = 'house3d-kiosk';
      style.textContent = 'ha-sidebar{display:none!important} ha-drawer{--mdc-drawer-width:0px!important} :host{--mdc-drawer-width:0px!important}';
      root.appendChild(style);
    }
    return true;
  };
  if (!apply()) { const t = setInterval(() => { if (apply()) clearInterval(t); }, 300); setTimeout(() => clearInterval(t), 15000); }
}
customElements.define('house-3d-panel', House3DPanel);
