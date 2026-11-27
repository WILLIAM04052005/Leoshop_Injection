// LeoShop : mini-boutique volontairement vulnérable (TP2, injections SQL)
// Lancement : node app.js  puis  http://localhost:3000
const express = require("express");
const { DatabaseSync } = require("node:sqlite");

const app = express();
app.use(express.urlencoded({ extended: true })); // extended:true : user[$ne]=x devient un objet { $ne: "x" }

const db = new DatabaseSync(":memory:");
db.exec(`
  CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, password TEXT, role TEXT);
  CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, price REAL, hidden INTEGER);
  INSERT INTO users (email, password, role) VALUES
    ('admin@leoshop.fr', 'Sup3rS3cret!', 'admin'),
    ('lea@leoshop.fr', 'soleil2024', 'client'),
    ('tom@leoshop.fr', 'azerty', 'client');
  INSERT INTO products (name, price, hidden) VALUES
    ('Mug Leonis', 12.5, 0), ('Sweat Leonis', 39.9, 0),
    ('Stickers', 3.0, 0), ('Prototype secret', 999, 1);
`);

const page = (body) => `<!doctype html><meta charset="utf-8"><title>LeoShop</title>
<body style="font-family:sans-serif;max-width:640px;margin:40px auto">
<h1>LeoShop</h1>${body}
<p><a href="/">Accueil</a></p></body>`;

app.get("/", (req, res) => {
  res.send(page(`
    <h2>Connexion</h2>
    <form method="post" action="/login">
      <input name="email" placeholder="email"> <input name="password" placeholder="mot de passe">
      <button>Se connecter</button>
    </form>
    <h2>Recherche produit</h2>
    <form action="/search"><input name="q" placeholder="mug"> <button>Chercher</button></form>`));
});

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// VULNÉRABLE : concaténation dans la requête SQL
app.post("/login", (req, res) => {
  const email = String(req.body.email ?? "");
  const password = String(req.body.password ?? "");
  const sql = "SELECT * FROM users WHERE email = ? AND password = ?";
  try {
    const user = db.prepare(sql).get(email, password);
    if (user) return res.send(page(`<p>Bienvenue ${user.email} (rôle : ${user.role})</p>`));
    res.send(page("<p>Identifiants incorrects.</p>"));
  } catch (e) {
    console.error("Erreur SQL /login :", e.message); // détail serveur
    res.status(500).send(page("<p>Une erreur est survenue.</p>")); // message générique
  }
});

// VULNÉRABLE : concaténation + erreur SQL renvoyée au client
app.get("/search", (req, res) => {
  const q = String(req.query.q ?? "");
  const sql = "SELECT name, price FROM products WHERE hidden = 0 AND name LIKE ?";
  try {
    const rows = db.prepare(sql).all("%" + q + "%");   // les % vont dans la VALEUR, pas dans le SQL
    res.send(page(`<p>Résultats pour : ${escapeHtml(q)}</p>` + "<ul>" +
      rows.map(r => `<li>${escapeHtml(r.name)} : ${r.price} €</li>`).join("") + "</ul>"));
  } catch (e) {
    console.error("Erreur SQL /search :", e.message);
    res.status(500).send(page("<p>Une erreur est survenue.</p>"));
  }
});

// --- Espace membre : API qui imite un moteur NoSQL (filtre par objet, comme MongoDB) ---
const membres = [
  { user: "admin", pass: "Sup3rS3cret!", role: "admin" },
  { user: "lea", pass: "soleil2024", role: "client" },
  { user: "tom", pass: "azerty", role: "client" },
];

// Évalue un filtre à la MongoDB : { $ne: x }, { $gt: x }, { $in: [...] } ou égalité simple
function correspond(valeur, critere) {
  if (critere && typeof critere === "object") {
    if ("$ne" in critere) return valeur !== critere.$ne;
    if ("$gt" in critere) return valeur > critere.$gt;
    if ("$in" in critere) return critere.$in.includes(valeur);
    return false;
  }
  return valeur === critere;
}
function trouverMembre(filtre) {
  return membres.find((m) => Object.entries(filtre).every(([k, v]) => correspond(m[k], v)));
}

// VULNÉRABLE : le filtre vient directement du corps de la requête, sans contrôle de type.
// Avec extended:true, user[$ne]=x arrive comme { user: { $ne: "x" } }.
app.post("/api/membre/login", (req, res) => {
  const filtre = { user: req.body.user, pass: req.body.pass };
  console.log("FILTRE :", JSON.stringify(filtre));
  const m = trouverMembre(filtre);
  if (m) return res.json({ ok: true, user: m.user, role: m.role });
  res.json({ ok: false });
});

app.listen(3000, () => console.log("LeoShop sur http://localhost:3000"));
