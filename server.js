// EN LA NOTA. — backend (Express + SQLite integrado de Node, requiere Node 22.13 o más nuevo)
const express = require("express"), { DatabaseSync } = require("node:sqlite"), bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken"), multer = require("multer"), cookie = require("cookie-parser");
const fs = require("fs"), path = require("path"), crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const DATA = process.env.DATA_DIR || path.join(__dirname, "data");
const UP = path.join(DATA, "uploads");
fs.mkdirSync(UP, { recursive: true });

const ADMIN = process.env.ADMIN_USER || "admin";
const APASS = process.env.ADMIN_PASSWORD || "admin nota";
if (!process.env.ADMIN_PASSWORD) console.warn("⚠  ADMIN_PASSWORD no está definida: se usa la contraseña demo. Cambiala antes de publicar.");

const sf = path.join(DATA, ".secret");
const SECRET = process.env.JWT_SECRET || (fs.existsSync(sf) ? fs.readFileSync(sf, "utf8") : (() => {
  const s = crypto.randomBytes(32).toString("hex"); fs.writeFileSync(sf, s, { mode: 0o600 }); return s;
})());

const db = new DatabaseSync(path.join(DATA, "nota.db"));
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, email TEXT UNIQUE COLLATE NOCASE, hash TEXT, photo TEXT, is_admin INTEGER DEFAULT 0, created INTEGER);
CREATE TABLE IF NOT EXISTS albums(id INTEGER PRIMARY KEY, name TEXT, artist TEXT, country TEXT, descr TEXT, cover TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS songs(id INTEGER PRIMARY KEY, name TEXT, artist TEXT, country TEXT, descr TEXT, cover TEXT, audio TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS artists(id INTEGER PRIMARY KEY, name TEXT, country TEXT, descr TEXT, ig TEXT, cover TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS proposals(id INTEGER PRIMARY KEY, name TEXT, artist TEXT, descr TEXT, author TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS votes(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, album_id INTEGER REFERENCES albums(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS shows(id INTEGER PRIMARY KEY, name TEXT, opener TEXT, date TEXT, venue TEXT, duration TEXT, descr TEXT, tracklist TEXT, ticket TEXT, cover TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS mags(id INTEGER PRIMARY KEY, title TEXT, pages TEXT, created INTEGER);
`);

// Cuenta admin: se crea o se actualiza en cada arranque con las variables de entorno.
const ah = bcrypt.hashSync(APASS, 10), ex = db.prepare("SELECT id FROM users WHERE name = ?").get(ADMIN);
ex ? db.prepare("UPDATE users SET hash = ?, is_admin = 1 WHERE id = ?").run(ah, ex.id)
   : db.prepare("INSERT INTO users(name, email, hash, is_admin, created) VALUES(?,?,?,?,?)").run(ADMIN, ADMIN + "@local", ah, 1, Date.now());

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "400kb" }), cookie());
app.use((q, s, n) => { s.set("X-Content-Type-Options", "nosniff"); n(); });

const str = (v, n) => String(v ?? "").trim().slice(0, n);
const U = f => (f ? "/uploads/" + f : null);
const rm = f => f && fs.unlink(path.join(UP, f), () => {});
const IG = /^https:\/\/(www\.)?instagram\.com\//;

// Sesión (cookie httpOnly con JWT)
app.use((q, s, n) => {
  try { q.user = db.prepare("SELECT id,name,photo,is_admin FROM users WHERE id = ?").get(jwt.verify(q.cookies.nota, SECRET).id) || null; }
  catch (e) { q.user = null; }
  n();
});
const sign = (q, s, id) => s.cookie("nota", jwt.sign({ id }, SECRET, { expiresIn: "30d" }), { httpOnly: true, sameSite: "lax", secure: q.secure, maxAge: 30 * 864e5 });
const need = (q, s, n) => (q.user ? n() : s.status(401).json({ error: "Iniciá sesión." }));
const adm = (q, s, n) => (q.user && q.user.is_admin ? n() : s.status(403).json({ error: "Solo el administrador puede hacer esto." }));

// Límite de intentos por IP
const hits = new Map();
const limit = (max, ms) => (q, s, n) => {
  const k = q.ip + q.path, t = Date.now(), a = (hits.get(k) || []).filter(x => t - x < ms);
  if (a.length >= max) return s.status(429).json({ error: "Demasiados intentos. Esperá un rato." });
  a.push(t); hits.set(k, a); n();
};
setInterval(() => hits.clear(), 36e5).unref();

// Auth
app.post("/api/register", limit(10, 36e5), (q, s) => {
  const n = str(q.body.name, 30), e = str(q.body.email, 120).toLowerCase(), p = String(q.body.pass || "");
  if (!n || !/^\S+@\S+\.\S+$/.test(e) || p.length < 6) return s.status(400).json({ error: "Revisá los datos: la contraseña necesita 6 caracteres o más." });
  try {
    const r = db.prepare("INSERT INTO users(name,email,hash,created) VALUES(?,?,?,?)").run(n, e, bcrypt.hashSync(p, 10), Date.now());
    sign(q, s, Number(r.lastInsertRowid)); s.json({ ok: 1 });
  } catch (x) { s.status(409).json({ error: "Ese usuario o correo ya existe." }); }
});
app.post("/api/login", limit(10, 9e5), (q, s) => {
  const u = str(q.body.user, 120), r = db.prepare("SELECT * FROM users WHERE name = ? OR email = ?").get(u, u.toLowerCase());
  if (!r || !bcrypt.compareSync(String(q.body.pass || ""), r.hash)) return s.status(401).json({ error: "Usuario o contraseña incorrectos." });
  sign(q, s, r.id); s.json({ ok: 1 });
});
app.post("/api/logout", (q, s) => { s.clearCookie("nota"); s.json({ ok: 1 }); });

// Datos públicos
const mAl = r => ({ id: String(r.id), name: r.name, artist: r.artist, country: r.country, desc: r.descr, cover: U(r.cover) });
const mSo = r => ({ ...mAl(r), audio: U(r.audio) });
const mAr = r => ({ id: String(r.id), name: r.name, country: r.country, desc: r.descr, ig: r.ig, cover: U(r.cover) });
const mSh = r => ({ id: String(r.id), name: r.name, opener: r.opener, date: r.date, venue: r.venue, duration: r.duration, desc: r.descr, tracks: r.tracklist, ticket: r.ticket, cover: U(r.cover) });
const mMg = r => ({ id: String(r.id), title: r.title, pages: JSON.parse(r.pages) });
const all = (t, m) => db.prepare(`SELECT * FROM ${t} ORDER BY id`).all().map(m);
const count = t => db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n;

app.get("/api/data", (q, s) => {
  const votes = {};
  db.prepare("SELECT album_id a, COUNT(*) n FROM votes GROUP BY album_id").all().forEach(r => (votes[r.a] = r.n));
  const my = q.user ? db.prepare("SELECT album_id a FROM votes WHERE user_id = ?").get(q.user.id) : null;
  const albums = all("albums", mAl), songs = all("songs", mSo), artists = all("artists", mAr), shows = all("shows", mSh), mags = all("mags", mMg);
  const countries = new Set([...albums, ...songs, ...artists].map(x => x.country).filter(Boolean)).size;
  s.json({
    albums, songs, artists, shows, mags, votes, myVote: my ? String(my.a) : null,
    me: q.user ? { user: q.user.name, admin: !!q.user.is_admin, photo: U(q.user.photo) } : null,
    stats: { users: count("users") - 1, proposals: count("proposals"), votes: count("votes"), countries },
  });
});

// Votos (uno por persona, se puede cambiar)
app.post("/api/vote", need, (q, s) => {
  const id = +q.body.albumId;
  if (!db.prepare("SELECT 1 FROM albums WHERE id = ?").get(id)) return s.status(404).json({ error: "Ese álbum no existe." });
  db.prepare("INSERT INTO votes(user_id, album_id) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET album_id = excluded.album_id").run(q.user.id, id);
  s.json({ ok: 1 });
});

// Propuestas de temas
app.post("/api/proposals", limit(20, 36e5), (q, s) => {
  const n = str(q.body.name, 80), a = str(q.body.artist, 80);
  if (!n || !a) return s.status(400).json({ error: "Completá el tema y el artista." });
  db.prepare("INSERT INTO proposals(name,artist,descr,author,created) VALUES(?,?,?,?,?)").run(n, a, str(q.body.desc, 300), q.user ? q.user.name : "anónimo", Date.now());
  s.json({ ok: 1 });
});
app.get("/api/proposals", adm, (q, s) =>
  s.json(db.prepare("SELECT * FROM proposals ORDER BY id").all().map(r => ({ id: String(r.id), name: r.name, artist: r.artist, desc: r.descr, by: r.author }))));
app.delete("/api/proposals/:id", adm, (q, s) => { db.prepare("DELETE FROM proposals WHERE id = ?").run(+q.params.id); s.json({ ok: 1 }); });

// Subidas (solo tipos permitidos; el nombre del archivo lo genera el servidor)
const IMG = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif" };
const AUD = { "audio/mpeg": ".mp3", "audio/mp3": ".mp3", "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/wave": ".wav", "audio/ogg": ".ogg", "audio/webm": ".webm", "audio/mp4": ".m4a", "audio/x-m4a": ".m4a", "audio/aac": ".aac", "audio/flac": ".flac" };
const mk = max => multer({
  storage: multer.diskStorage({ destination: UP, filename: (q, f, cb) => cb(null, crypto.randomBytes(12).toString("hex") + (IMG[f.mimetype] || AUD[f.mimetype] || "")) }),
  limits: { fileSize: max, files: 2 },
  fileFilter: (q, f, cb) => { const ok = f.fieldname === "audio" ? AUD[f.mimetype] : IMG[f.mimetype]; cb(ok ? null : new Error("Formato de archivo no permitido."), !!ok); },
});
const upA = mk(80 * 1024 * 1024), upP = mk(5 * 1024 * 1024);

app.post("/api/me/photo", need, upP.single("photo"), (q, s) => {
  if (!q.file) return s.status(400).json({ error: "Elegí una imagen." });
  rm(q.user.photo);
  db.prepare("UPDATE users SET photo = ? WHERE id = ?").run(q.file.filename, q.user.id);
  s.json({ ok: 1 });
});

// CRUD del administrador: álbumes, canciones y artistas
const files = q => ({ cover: q.files?.cover?.[0]?.filename, audio: q.files?.audio?.[0]?.filename });
function crud(t, cols, hasAudio) {
  const fl = [{ name: "cover", maxCount: 1 }].concat(hasAudio ? [{ name: "audio", maxCount: 1 }] : []);
  const L = { descr: t === "shows" ? 1000 : 300, tracklist: 2000, ig: 200, ticket: 200 };
  const body = q => Object.fromEntries(cols.map(c => [c, str(q.body[c === "descr" ? "desc" : c], L[c] || 80)]));
  const invalid = o => !o.name || ((t === "albums" || t === "songs") && !o.artist) || (t === "artists" && o.ig && !IG.test(o.ig)) || (t === "shows" && o.ticket && !/^https:\/\//.test(o.ticket));

  app.post(`/api/${t}`, adm, upA.fields(fl), (q, s) => {
    const o = body(q), f = files(q), bad = m => { rm(f.cover); rm(f.audio); return s.status(400).json({ error: m }); };
    if (invalid(o)) return bad(t === "artists" ? "Revisá el nombre y el enlace de Instagram." : t === "shows" ? "Completá el artista principal y revisá que el link de entradas empiece con https://" : "Completá el nombre y el artista.");
    if (hasAudio && !f.audio) return bad("Subí un archivo de audio.");
    const k = [...cols, "cover", ...(hasAudio ? ["audio"] : []), "created"];
    const v = [...cols.map(c => o[c]), f.cover || null, ...(hasAudio ? [f.audio] : []), Date.now()];
    db.prepare(`INSERT INTO ${t}(${k}) VALUES(${k.map(() => "?")})`).run(...v);
    s.json({ ok: 1 });
  });

  app.put(`/api/${t}/:id`, adm, upA.fields(fl), (q, s) => {
    const id = +q.params.id, old = db.prepare(`SELECT * FROM ${t} WHERE id = ?`).get(id), o = body(q), f = files(q);
    if (!old || invalid(o)) { rm(f.cover); rm(f.audio); return s.status(old ? 400 : 404).json({ error: old ? "Revisá los datos." : "No existe." }); }
    const k = [...cols], v = cols.map(c => o[c]);
    if (f.cover) { k.push("cover"); v.push(f.cover); rm(old.cover); }
    if (f.audio) { k.push("audio"); v.push(f.audio); rm(old.audio); }
    db.prepare(`UPDATE ${t} SET ${k.map(c => c + " = ?")} WHERE id = ?`).run(...v, id);
    s.json({ ok: 1 });
  });

  app.delete(`/api/${t}/:id`, adm, (q, s) => {
    const old = db.prepare(`SELECT * FROM ${t} WHERE id = ?`).get(+q.params.id);
    if (old) { db.prepare(`DELETE FROM ${t} WHERE id = ?`).run(old.id); rm(old.cover); rm(old.audio); }
    s.json({ ok: 1 });
  });
}
crud("albums", ["name", "artist", "country", "descr"], false);
crud("songs", ["name", "artist", "country", "descr"], true);
crud("artists", ["name", "country", "descr", "ig"], false);
crud("shows", ["name", "opener", "date", "venue", "duration", "descr", "tracklist", "ticket"], false);

// Revistas (editor tipo Canva): las páginas se guardan como JSON validado
const num = (v, a, b, d) => Math.min(b, Math.max(a, Number(v) || d));
const HEX = /^#[0-9a-f]{6}$/i;
const cleanPages = p => (Array.isArray(p) ? p : []).slice(0, 40).map(pg => ({
  bg: HEX.test(pg && pg.bg) ? pg.bg : "#ffffff",
  els: (Array.isArray(pg && pg.els) ? pg.els : []).slice(0, 60).map(e => {
    if (!e || typeof e !== "object") return null;
    const o = { type: e.type === "img" ? "img" : "text", x: num(e.x, -50, 150, 10), y: num(e.y, -50, 150, 10), w: num(e.w, 2, 200, 40), rot: num(e.rot, -360, 360, 0) };
    if (o.type === "img") { if (!/^\/uploads\/[a-f0-9]{24}\.(jpg|png|webp|gif)$/.test(e.src)) return null; o.src = e.src; }
    else Object.assign(o, { text: str(e.text, 800), size: num(e.size, 1, 80, 6), color: HEX.test(e.color) ? e.color : "#3b0a27", font: e.font === "b" ? "b" : "t", vert: !!e.vert });
    return o;
  }).filter(Boolean),
}));
const BLANK = JSON.stringify([{ bg: "#ffffff", els: [] }]);
app.post("/api/mags", adm, (q, s) => {
  const r = db.prepare("INSERT INTO mags(title,pages,created) VALUES(?,?,?)").run(str(q.body.title, 80) || "Sin título", BLANK, Date.now());
  s.json({ id: String(r.lastInsertRowid) });
});
app.put("/api/mags/:id", adm, (q, s) => {
  const pages = cleanPages(q.body.pages); if (!pages.length) pages.push(JSON.parse(BLANK)[0]);
  db.prepare("UPDATE mags SET title = ?, pages = ? WHERE id = ?").run(str(q.body.title, 80) || "Sin título", JSON.stringify(pages), +q.params.id);
  s.json({ ok: 1 });
});
app.delete("/api/mags/:id", adm, (q, s) => { db.prepare("DELETE FROM mags WHERE id = ?").run(+q.params.id); s.json({ ok: 1 }); });
app.post("/api/mags/image", adm, upA.single("img"), (q, s) => (q.file ? s.json({ url: U(q.file.filename) }) : s.status(400).json({ error: "Elegí una imagen." })));
// Tres revistas en blanco la primera vez que arranca (para editarlas a gusto)
const seeded = path.join(DATA, ".seeded");
if (!fs.existsSync(seeded)) {
  if (!count("mags")) ["Tapa 1", "Tapa 2", "Tapa 3"].forEach(t => db.prepare("INSERT INTO mags(title,pages,created) VALUES(?,?,?)").run(t, BLANK, Date.now()));
  fs.writeFileSync(seeded, "1");
}

app.use("/uploads", express.static(UP, { maxAge: "7d", index: false }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/api", (q, s) => s.status(404).json({ error: "No encontrado." }));
app.use((e, q, s, n) => s.status(e.status && e.status < 500 ? e.status : 400).json({ error: e.message || "Error." }));

app.listen(PORT, () => console.log(`EN LA NOTA. escuchando en http://localhost:${PORT}`));
