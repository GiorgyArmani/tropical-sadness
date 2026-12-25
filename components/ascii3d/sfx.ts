// Sonidos del 3D, hechos al vuelo con Web Audio (no hay archivos de sonido).
//
// Los navegadores no dejan sonar nada hasta que la persona toca, hace clic o aprieta una tecla
// (la rueda del mouse no cuenta). En la compu alcanza con que ya haya tocado la página antes: el audio
// se crea recién al primer sonido. En el celular unlock() se llama con el toque (el iPhone lo exige).
//
// Mientras suena algo fuerte, la radio baja un momento (duck) para que se escuche.

import { DUCK_EVENT } from "../MusicBar"

// Volumen general de los efectos: con 1 cada uno llega a ~0.7 de pico; 0.7 los deja en ~0.5, así al
// sumarse con la radio la salida no pasa del máximo (si pasa, se escucha saturado)
const VOLUME = 0.7

// Baja la radio: a "to" (0..1 del volumen elegido) durante ms
const duck = (ms: number, to: number) => window.dispatchEvent(new CustomEvent(DUCK_EVENT, { detail: { ms, to } }))

export const createSfx = () => {
  let ac: AudioContext | null = null
  let noise: AudioBuffer | null = null

  const unlock = () => {
    try {
      ac ??= new AudioContext()
      if (ac.state === "suspended") void ac.resume()
      if (!noise) {
        noise = ac.createBuffer(1, Math.floor(ac.sampleRate * 1.5), ac.sampleRate)
        const ch = noise.getChannelData(0)
        for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1
      }
    } catch {} // sin audio el juego sigue igual
  }

  // Lo común de cada sonido: el audio listo, su salida y el momento de arranque. Sonido limpio: sin
  // limitador ni saturación; los volúmenes están puestos para que los picos queden debajo del máximo
  const begin = (level: number) => {
    unlock()
    if (!ac || !noise) return null
    const out = ac.createGain()
    out.gain.value = level * VOLUME
    out.connect(ac.destination)
    return { ctx: ac, buf: noise, out, t0: ac.currentTime + 0.01 }
  }

  // Envolvente: sube a peak en attack, se queda hold y se apaga en release (segundos)
  const env = (g: GainNode, t0: number, peak: number, attack: number, hold: number, release: number) => {
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(peak, t0 + attack)
    g.gain.setValueAtTime(peak, t0 + attack + hold)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + hold + release)
    return t0 + attack + hold + release
  }

  // Ruido filtrado (estática, susurro, roce)
  const hiss = (ctx: AudioContext, buf: AudioBuffer, type: BiquadFilterType, freq: number, q: number) => {
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    const g = ctx.createGain()
    src.connect(f).connect(g)
    return { src, f, g }
  }

  // El susto: un golpe grave (el empujón), un latigazo de estática y un chillido agudo que sube,
  // tiembla y se cae (limpio, sin distorsión). strength: 1 = sale detrás tuyo, menos = el de las luces cortadas
  const scream = (strength = 1) => {
    const s = begin(0.42 + 0.17 * strength) // pico ~0.7
    if (!s) return
    duck(1800, 0.15)
    try {
      const { ctx, buf, out, t0 } = s
      const end = t0 + 1.5
      // Golpe grave
      const thud = ctx.createOscillator()
      thud.frequency.setValueAtTime(95, t0)
      thud.frequency.exponentialRampToValueAtTime(32, t0 + 0.35)
      const tg = ctx.createGain()
      env(tg, t0, 0.9 * strength + 0.1, 0.01, 0, 0.44)
      thud.connect(tg).connect(out)
      thud.start(t0)
      thud.stop(t0 + 0.5)
      // Estática que cae de agudo a grave
      const st = hiss(ctx, buf, "bandpass", 3200, 0.9)
      st.f.frequency.exponentialRampToValueAtTime(350, t0 + 0.9)
      env(st.g, t0, 0.45, 0.01, 0, 0.89)
      st.g.connect(out)
      st.src.start(t0)
      st.src.stop(t0 + 1)
      // Chillido: cuatro tonos triangulares desafinados con vibrato rápido (la sierra sonaba áspera)
      const sg = ctx.createGain()
      env(sg, t0, 0.5, 0.025, 0.42, 1.05)
      const hp = ctx.createBiquadFilter()
      hp.type = "highpass"
      hp.frequency.value = 550
      const into = ctx.createGain()
      into.connect(hp).connect(sg).connect(out)
      const lfo = ctx.createOscillator()
      lfo.frequency.value = 21
      lfo.start(t0)
      lfo.stop(end)
      for (const r of [1, 1.06, 1.49, 2.02]) {
        const f = 1150 * r
        const o = ctx.createOscillator()
        o.type = "triangle"
        o.frequency.setValueAtTime(f * 0.8, t0)
        o.frequency.exponentialRampToValueAtTime(f * 1.15, t0 + 0.07)
        o.frequency.exponentialRampToValueAtTime(f * 0.42, end)
        const depth = ctx.createGain()
        depth.gain.value = f * 0.045
        lfo.connect(depth).connect(o.frequency)
        const og = ctx.createGain()
        og.gain.value = r > 1.4 ? 0.12 : 0.22
        o.connect(og).connect(into)
        o.start(t0)
        o.stop(end)
      }
    } catch {}
  }

  // La aparición al fondo del pasillo, lejos. demon: el demonio gruñe grave y suelta un chillido
  // lejano; si no, los ojos: un susurro que va y viene sobre un zumbido
  const presence = (demon: boolean) => {
    const s = begin(demon ? 0.71 : 0.9) // pico ~0.7
    if (!s) return
    duck(4000, 0.45)
    try {
      const { ctx, buf, out, t0 } = s
      // Zumbido grave de fondo, que tiembla
      const drone = ctx.createOscillator()
      drone.type = demon ? "sawtooth" : "sine"
      drone.frequency.setValueAtTime(demon ? 52 : 41, t0)
      drone.frequency.linearRampToValueAtTime(demon ? 44 : 38, t0 + 3.5)
      const lp = ctx.createBiquadFilter()
      lp.type = "lowpass"
      lp.frequency.value = demon ? 380 : 200
      const dg = ctx.createGain()
      const end = env(dg, t0, demon ? 0.55 : 0.45, 0.6, 1.8, 1.2)
      const trem = ctx.createOscillator()
      trem.frequency.value = demon ? 9 : 3
      const td = ctx.createGain()
      td.gain.value = demon ? 0.25 : 0.15
      trem.connect(td).connect(dg.gain)
      drone.connect(lp).connect(dg).connect(out)
      drone.start(t0)
      drone.stop(end)
      trem.start(t0)
      trem.stop(end)
      // Susurro: ruido angosto que se abre y se cierra, como aire entre dientes
      const wh = hiss(ctx, buf, "bandpass", demon ? 900 : 2600, demon ? 3 : 7)
      const wl = ctx.createOscillator()
      wl.frequency.value = demon ? 1.7 : 2.6
      const wd = ctx.createGain()
      wd.gain.value = demon ? 500 : 1100
      wl.connect(wd).connect(wh.f.frequency)
      env(wh.g, t0 + 0.2, demon ? 0.35 : 0.5, 0.5, 1.6, 1.1)
      wh.g.connect(out)
      wh.src.start(t0)
      wh.src.stop(end)
      wl.start(t0)
      wl.stop(end)
      if (demon) {
        // Un chillido lejano y corto, apagado por la distancia
        const sc = ctx.createOscillator()
        sc.type = "sawtooth"
        sc.frequency.setValueAtTime(1300, t0 + 0.9)
        sc.frequency.exponentialRampToValueAtTime(700, t0 + 1.8)
        const far = ctx.createBiquadFilter()
        far.type = "bandpass"
        far.frequency.value = 1100
        far.Q.value = 2
        const sg = ctx.createGain()
        env(sg, t0 + 0.9, 0.22, 0.05, 0.25, 0.6)
        sc.connect(far).connect(sg).connect(out)
        sc.start(t0 + 0.9)
        sc.stop(t0 + 1.9)
      }
    } catch {}
  }

  // Una puerta vieja: el pestillo, las bisagras que chirrían y, al cerrarse, el golpe
  const door = (closing = false) => {
    const s = begin(closing ? 0.1 : 0.2) // pico ~0.17: de fondo, no tapa la radio (seguía sonando fuerte)
    if (!s) return
    duck(1700, 0.75)
    try {
      const { ctx, buf, out, t0 } = s
      // Pestillo: un clic seco
      const click = hiss(ctx, buf, "highpass", 2500, 0.7)
      env(click.g, closing ? t0 + 1.05 : t0, 0.6, 0.002, 0.01, 0.05)
      click.g.connect(out)
      click.src.start(t0)
      click.src.stop(t0 + 1.3)
      // Chirrido: una sierra grave que tiembla, pasada por un filtro angosto que se corre
      const cs = closing ? t0 : t0 + 0.06
      const creak = ctx.createOscillator()
      creak.type = "sawtooth"
      creak.frequency.setValueAtTime(closing ? 150 : 95, cs)
      creak.frequency.linearRampToValueAtTime(closing ? 100 : 145, cs + 0.95)
      const wob = ctx.createOscillator()
      wob.frequency.value = 11
      const wd = ctx.createGain()
      wd.gain.value = 18
      wob.connect(wd).connect(creak.frequency)
      const bp = ctx.createBiquadFilter()
      bp.type = "bandpass"
      bp.Q.value = 9
      bp.frequency.setValueAtTime(closing ? 1300 : 650, cs)
      bp.frequency.linearRampToValueAtTime(closing ? 700 : 1350, cs + 0.95)
      const cg = ctx.createGain()
      const end = env(cg, cs, closing ? 0.5 : 1.4, 0.08, 0.6, 0.3) // al abrir el chirrido es más grave: necesita más
      creak.connect(bp).connect(cg).connect(out)
      creak.start(cs)
      creak.stop(end)
      wob.start(cs)
      wob.stop(end)
      if (closing) {
        // El golpe de la puerta contra el marco
        const thud = ctx.createOscillator()
        thud.frequency.setValueAtTime(110, t0 + 1.05)
        thud.frequency.exponentialRampToValueAtTime(45, t0 + 1.3)
        const tg = ctx.createGain()
        env(tg, t0 + 1.05, 0.8, 0.005, 0, 0.3)
        thud.connect(tg).connect(out)
        thud.start(t0 + 1.05)
        thud.stop(t0 + 1.4)
      }
    } catch {}
  }

  // La hallaca está lista: unas burbujas que suben y dos notas limpias de campanita (pico ~0.5; baja la radio)
  const ready = () => {
    const s = begin(0.75)
    if (!s) return
    duck(2200, 0.4)
    try {
      const { ctx, out, t0 } = s
      for (let i = 0; i < 6; i++) {
        const b = ctx.createOscillator()
        const at = t0 + i * 0.09 + Math.random() * 0.03
        b.frequency.setValueAtTime(300 + Math.random() * 200, at)
        b.frequency.exponentialRampToValueAtTime(900 + Math.random() * 300, at + 0.06)
        const g = ctx.createGain()
        env(g, at, 0.25, 0.005, 0, 0.06)
        b.connect(g).connect(out)
        b.start(at)
        b.stop(at + 0.08)
      }
      ;[880, 1320].forEach((f, i) => {
        const at = t0 + 0.6 + i * 0.22
        const o = ctx.createOscillator()
        o.type = "sine"
        o.frequency.value = f
        const g = ctx.createGain()
        const end = env(g, at, 0.6, 0.005, 0.05, 0.9)
        o.connect(g).connect(out)
        o.start(at)
        o.stop(end)
      })
    } catch {}
  }

  // Echar la hallaca a la olla: un "plop" grave y un chapoteo corto
  const plop = () => {
    const s = begin(0.6)
    if (!s) return
    try {
      const { ctx, buf, out, t0 } = s
      const o = ctx.createOscillator()
      o.frequency.setValueAtTime(420, t0)
      o.frequency.exponentialRampToValueAtTime(110, t0 + 0.12)
      const g = ctx.createGain()
      env(g, t0, 0.8, 0.004, 0.02, 0.12)
      o.connect(g).connect(out)
      o.start(t0)
      o.stop(t0 + 0.2)
      const sp = hiss(ctx, buf, "highpass", 1800, 0.7)
      env(sp.g, t0 + 0.03, 0.35, 0.01, 0.05, 0.25)
      sp.g.connect(out)
      sp.src.start(t0 + 0.03)
      sp.src.stop(t0 + 0.4)
    } catch {}
  }

  // Comer: dos mordiscos (ruido corto y grave) y un "mmm" bajito
  const eat = () => {
    const s = begin(0.6)
    if (!s) return
    duck(1200, 0.6)
    try {
      const { ctx, buf, out, t0 } = s
      for (let i = 0; i < 2; i++) {
        const bite = hiss(ctx, buf, "bandpass", 700, 1.2)
        const at = t0 + i * 0.25
        env(bite.g, at, 0.8, 0.004, 0.03, 0.08)
        bite.g.connect(out)
        bite.src.start(at)
        bite.src.stop(at + 0.15)
      }
      const m = ctx.createOscillator()
      m.type = "triangle"
      m.frequency.setValueAtTime(180, t0 + 0.6)
      m.frequency.linearRampToValueAtTime(150, t0 + 1.1)
      const g = ctx.createGain()
      const end = env(g, t0 + 0.6, 0.35, 0.06, 0.25, 0.2)
      m.connect(g).connect(out)
      m.start(t0 + 0.6)
      m.stop(end)
    } catch {}
  }

  // El eco del espectrograma: un retardo con realimentación y sin agudos, el aire vaporwave. Uno solo por
  // audio, compartido por las notas y el dron
  let echo: GainNode | null = null
  const space = (ctx: AudioContext) => {
    if (echo) return echo
    echo = ctx.createGain()
    const d = ctx.createDelay(1)
    d.delayTime.value = 0.42
    const fb = ctx.createGain()
    fb.gain.value = 0.42
    const f = ctx.createBiquadFilter()
    f.type = "lowpass"
    f.frequency.value = 2200
    const wet = ctx.createGain()
    wet.gain.value = 0.5 * VOLUME
    echo.connect(d).connect(f).connect(fb).connect(d)
    f.connect(wet).connect(ctx.destination)
    return echo
  }

  // Una nota del espectrograma (parkour.ts), en hiyaz de re (re, mi bemol, fa sostenido, sol, la): el escalón da
  // el tono (abajo grave, arriba agudo) y la forma el timbre. Cuadrado: armonio (dos cuadradas un poco
  // desafinadas, suaves). Círculo: flauta bansuri (seno con vibrato que entra tarde y un soplo). Triángulo:
  // oud punteado (sierra con el filtro que se cierra y la nota que cae un pelo al tono, el meend)
  const NOTE_HZ = [293.66, 311.13, 369.99, 392, 440]
  const note = (shape: number, tier: number) => {
    const s = begin(1)
    if (!s) return
    duck(900, 0.35)
    try {
      const { ctx, buf, out, t0 } = s
      const hz = NOTE_HZ[tier] ?? 293.66
      out.connect(space(ctx))
      const g = ctx.createGain()
      g.connect(out)
      const oscs: OscillatorNode[] = []
      let end: number
      if (shape === 0) {
        for (const cents of [-7, 7]) {
          const o = ctx.createOscillator()
          o.type = "square"
          o.frequency.value = hz
          o.detune.value = cents
          oscs.push(o)
        }
        const f = ctx.createBiquadFilter()
        f.type = "lowpass"
        f.frequency.value = 1100
        oscs.forEach((o) => o.connect(f))
        f.connect(g)
        end = env(g, t0, 0.18, 0.08, 0.25, 0.7)
      } else if (shape === 1) {
        const o = ctx.createOscillator()
        o.type = "sine"
        o.frequency.value = hz * 2 // la flauta suena una octava arriba
        const lfo = ctx.createOscillator()
        lfo.frequency.value = 5.2
        const depth = ctx.createGain()
        depth.gain.setValueAtTime(0, t0)
        depth.gain.linearRampToValueAtTime(14, t0 + 0.45) // el vibrato entra tarde, en cents
        lfo.connect(depth).connect(o.detune)
        oscs.push(o, lfo)
        o.connect(g)
        end = env(g, t0, 0.5, 0.09, 0.25, 1.1)
        const air = hiss(ctx, buf, "bandpass", hz * 4, 2)
        air.g.connect(out)
        env(air.g, t0, 0.05, 0.04, 0.05, 0.3)
        air.src.start(t0)
        air.src.stop(t0 + 0.5)
      } else {
        const o = ctx.createOscillator()
        o.type = "sawtooth"
        o.frequency.setValueAtTime(hz * 1.025, t0) // un poco arriba y cae al tono
        o.frequency.exponentialRampToValueAtTime(hz, t0 + 0.09)
        const f = ctx.createBiquadFilter()
        f.type = "lowpass"
        f.Q.value = 4
        f.frequency.setValueAtTime(3200, t0)
        f.frequency.exponentialRampToValueAtTime(500, t0 + 0.6)
        oscs.push(o)
        o.connect(f).connect(g)
        end = env(g, t0, 0.4, 0.003, 0.03, 0.9)
      }
      oscs.forEach((o) => (o.start(t0), o.stop(end)))
    } catch {}
  }

  // El sonido base del espectrograma: un dron de tanpura en re (re grave, la, re) con el filtro que respira
  // despacio y un vaivén de cinta (wow), que entra y sale suave. on: si debe sonar; se llama en cada cuadro
  // y solo hace algo cuando cambia. Sin audio todavía (nadie tocó la página) espera al próximo cuadro
  let drone: { g: GainNode; stop: () => void } | null = null
  const base = (on: boolean) => {
    if (on === !!drone) return
    if (!on) {
      const d = drone!
      drone = null
      try {
        const t = ac!.currentTime
        d.g.gain.cancelScheduledValues(t)
        d.g.gain.setValueAtTime(d.g.gain.value, t)
        d.g.gain.linearRampToValueAtTime(0, t + 1.5)
        setTimeout(d.stop, 1700)
      } catch {}
      return
    }
    if (!ac || ac.state !== "running") return
    try {
      const ctx = ac
      const t0 = ctx.currentTime
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, t0)
      g.gain.linearRampToValueAtTime(0.16 * VOLUME, t0 + 4)
      g.connect(ctx.destination)
      g.connect(space(ctx))
      const f = ctx.createBiquadFilter()
      f.type = "lowpass"
      f.frequency.value = 650
      f.Q.value = 3
      f.connect(g)
      const breathe = ctx.createOscillator()
      breathe.frequency.value = 0.07
      const bd = ctx.createGain()
      bd.gain.value = 350
      breathe.connect(bd).connect(f.frequency)
      const wow = ctx.createOscillator()
      wow.frequency.value = 0.3
      const wd = ctx.createGain()
      wd.gain.value = 9 // cents
      wow.connect(wd)
      const oscs = [breathe, wow]
      for (const [hz, type, lvl] of [[73.42, "sawtooth", 0.5], [110, "sawtooth", 0.35], [146.83, "triangle", 0.4], [146.83 * 1.004, "triangle", 0.3]] as const) {
        const o = ctx.createOscillator()
        o.type = type
        o.frequency.value = hz
        wd.connect(o.detune)
        const og = ctx.createGain()
        og.gain.value = lvl
        o.connect(og).connect(f)
        oscs.push(o)
      }
      oscs.forEach((o) => o.start(t0))
      drone = { g, stop: () => oscs.forEach((o) => { try { o.stop() } catch {} }) }
    } catch {}
  }

  // Un fuego artificial: el silbido que sube y, a los rise ms, el estallido grave con su chisporroteo. El propio siempre
  // suena; de los demás, más bajo y uno cada tanto (a las 00:00 los lanzan todos a la vez y la suma saturaría)
  let fuegoAt = -Infinity
  const fuego = (mine: boolean, rise: number) => {
    const now = performance.now()
    if (!mine && now - fuegoAt < 500) return
    fuegoAt = now
    const s = begin(mine ? 1 : 0.5)
    if (!s) return
    if (mine) duck(rise + 900, 0.4)
    try {
      const { ctx, buf, out, t0 } = s
      const t1 = t0 + rise / 1000
      const whistle = ctx.createOscillator()
      whistle.type = "sine"
      whistle.frequency.setValueAtTime(600, t0)
      whistle.frequency.exponentialRampToValueAtTime(1700, t1)
      const wg = ctx.createGain()
      whistle.connect(wg).connect(out)
      env(wg, t0, 0.08, 0.1, rise / 1000 - 0.2, 0.1)
      whistle.start(t0)
      whistle.stop(t1)
      const thump = ctx.createOscillator()
      thump.type = "sine"
      thump.frequency.setValueAtTime(110, t1)
      thump.frequency.exponentialRampToValueAtTime(45, t1 + 0.3)
      const tg = ctx.createGain()
      thump.connect(tg).connect(out)
      thump.start(t1)
      thump.stop(env(tg, t1, 0.4, 0.008, 0.03, 0.4))
      const boom = hiss(ctx, buf, "lowpass", 900, 0.5)
      boom.g.connect(out)
      boom.src.start(t1)
      boom.src.stop(env(boom.g, t1, 0.25, 0.008, 0.02, 0.6))
      const crackle = hiss(ctx, buf, "highpass", 4000, 0.5)
      crackle.g.connect(out)
      crackle.g.gain.setValueAtTime(0, t1)
      for (let k = 0; k < 9; k++) {
        const at = t1 + 0.25 + k * 0.09 + Math.random() * 0.05
        crackle.g.gain.setValueAtTime(0.09 * (1 - k / 10), at)
        crackle.g.gain.linearRampToValueAtTime(0, at + 0.03)
      }
      crackle.src.start(t1)
      crackle.src.stop(t1 + 1.3)
    } catch {}
  }

  const close = () => void ac?.close()

  return { unlock, fuego, scream, presence, door, ready, plop, eat, note, base, close }
}
