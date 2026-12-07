'use strict';
const { Pool, types } = require('pg');
const fs = require('fs');
const path = require('path');

types.setTypeParser(20, (v) => Number(v)); // bigint -> number

let pool = null;
let skemaSiap = null;

function ambilPool() {
  if (!pool) {
    const url = String(process.env.DATABASE_URL || '').trim();
    if (!url) throw new Error('DATABASE_URL belum diatur di Environment Variables.');
    const lokal = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    pool = new Pool({
      connectionString: url.replace(/[?&]sslmode=[^&]*/, '').replace(/[?&]channel_binding=[^&]*/, ''),
      ssl: lokal ? false : { rejectUnauthorized: true },
      max: 4,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 20000,
    });
    pool.on('error', () => {});
  }
  return pool;
}

async function siapkanSkema() {
  if (!skemaSiap) {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'sql', 'skema.sql'), 'utf8');
    skemaSiap = ambilPool().query(sql).catch((e) => { skemaSiap = null; throw e; });
  }
  return skemaSiap;
}

async function db() {
  await siapkanSkema();
  return ambilPool();
}

module.exports = { db, ambilPool };
