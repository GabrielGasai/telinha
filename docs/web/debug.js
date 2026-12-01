// Painel de diagnóstico do Telinha (só aparece com ?debug no endereço).
// Mostra cada tentativa de ligação com outro PC: se a oferta chegou, quais
// caminhos (candidatos) cada lado tem e em que etapa a ligação parou.
;(function () {
  if (!/[?&]debug/.test(location.search)) return
  const Orig = window.RTCPeerConnection
  const recs = []
  const byPc = new WeakMap()
  window.__telinhaDebug = recs

  const short = (c) => {
    const p = String(c).replace(/^a=/, '').split(' ')
    const typ = p[p.indexOf('typ') + 1]
    return `${typ} ${p[2]} ${p[4]}:${p[5]}`
  }

  function Wrapped(...args) {
    const pc = new Orig(...args)
    const rec = { id: recs.length + 1, t: new Date().toLocaleTimeString(), pc, local: [], remote: [], log: [], remoteSet: false, pair: '' }
    recs.push(rec)
    byPc.set(pc, rec)
    pc.addEventListener('icecandidate', (e) => {
      if (e.candidate && e.candidate.candidate) rec.local.push(short(e.candidate.candidate))
    })
    for (const ev of ['iceconnectionstatechange', 'connectionstatechange']) {
      pc.addEventListener(ev, () => {
        const v = ev.startsWith('ice') ? pc.iceConnectionState : pc.connectionState
        rec.log.push(`${new Date().toLocaleTimeString()} ${ev.startsWith('ice') ? 'ice' : 'conexão'}=${v}`)
      })
    }
    return pc
  }
  Wrapped.prototype = Orig.prototype
  Object.setPrototypeOf(Wrapped, Orig)
  window.RTCPeerConnection = Wrapped

  const P = Orig.prototype
  const origRemote = P.setRemoteDescription
  P.setRemoteDescription = function (desc) {
    const rec = byPc.get(this)
    if (rec && desc && desc.sdp) {
      rec.remoteSet = true
      rec.log.push(`${new Date().toLocaleTimeString()} recebeu ${desc.type}`)
      for (const line of desc.sdp.split(/\r?\n/)) if (line.startsWith('a=candidate:')) rec.remote.push(short(line))
    }
    return origRemote.apply(this, arguments)
  }
  const origAdd = P.addIceCandidate
  P.addIceCandidate = function (c) {
    const rec = byPc.get(this)
    if (rec && c && c.candidate) rec.remote.push(short(c.candidate))
    return origAdd.apply(this, arguments)
  }

  const box = document.createElement('pre')
  box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;max-width:62vw;max-height:55vh;overflow:auto;margin:0;padding:10px;background:rgba(0,0,0,.9);color:#7CFC9A;font:11px/1.35 Consolas,monospace;border:1px solid #3ddc97;border-radius:8px;white-space:pre-wrap;user-select:text'
  const count = (arr) => {
    const m = {}
    for (const x of arr) { const t = x.split(' ')[0]; m[t] = (m[t] || 0) + 1 }
    return Object.entries(m).map(([k, v]) => `${k}×${v}`).join(' ') || 'nenhum'
  }

  async function draw() {
    const active = recs.filter((r) => r.remoteSet)
    let out = `DIAGNÓSTICO TELINHA  ${new Date().toLocaleTimeString()}\n`
    out += `ligações preparadas: ${recs.length} | com resposta de alguém: ${active.length}\n`
    for (const r of active) {
      if (r.pc.connectionState === 'connected' && !r.pair) {
        try {
          const st = await r.pc.getStats()
          st.forEach((x) => {
            if (x.type === 'transport' && x.selectedCandidatePairId) {
              const pr = st.get(x.selectedCandidatePairId)
              const l = st.get(pr.localCandidateId), rm = st.get(pr.remoteCandidateId)
              r.pair = `${l.candidateType} ${l.address}:${l.port} <-> ${rm.candidateType} ${rm.address}:${rm.port}`
            }
          })
        } catch {}
      }
      out += `\n#${r.id} (${r.t}) estado: ${r.pc.connectionState} / ice ${r.pc.iceConnectionState}\n`
      out += `  meus caminhos: ${count(r.local)}\n`
      out += `  caminhos do outro: ${r.remote.join(', ') || 'nenhum'}\n`
      if (r.pair) out += `  ligado por: ${r.pair}\n`
      out += `  ${r.log.slice(-6).join(' | ')}\n`
    }
    if (!active.length) out += '\n(ninguém respondeu ainda: a oferta não chegou a ninguém ou ninguém respondeu)'
    box.textContent = out
  }
  addEventListener('DOMContentLoaded', () => document.body.appendChild(box))
  setInterval(draw, 1000)
})()
