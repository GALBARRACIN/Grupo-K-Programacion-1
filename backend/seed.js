// backend/seed.js
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcrypt');
const path = require('path');

const dbFile = path.resolve(__dirname, 'dev.sqlite3');
const db = new sqlite3.Database(dbFile);

async function run() {
  await new Promise((resolve) => {
    db.serialize(async () => {
      // Asegurarse que la tabla exista
      db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nombre TEXT,
        email TEXT UNIQUE,
        password TEXT,
        rol TEXT
      )`, async (err) => {
        if (err) {
          console.error('Error creando tabla users', err);
          resolve();
          return;
        }

        const passHash = await bcrypt.hash('123456', 10);
        db.run(
          `INSERT OR IGNORE INTO users (id,nombre,email,password,rol) VALUES (1,'Cliente Test','cliente@test.com','${passHash}','cliente')`
        );
        db.run(
          `INSERT OR IGNORE INTO users (id,nombre,email,password,rol) VALUES (2,'Empleado Test','empleado@test.com','${passHash}','employee')`
        );
        db.run(
          `INSERT OR IGNORE INTO users (id,nombre,email,password,rol) VALUES (3,'Admin Test','admin@test.com','${passHash}','admin')`
        );

        console.log('Seeds ejecutadas: cliente/test, empleado/test, admin/test (password 123456)');
        resolve();
      });
    });
  });

  db.close();
}

run().catch(e => console.error(e));
