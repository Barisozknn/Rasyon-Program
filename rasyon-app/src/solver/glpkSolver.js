/**
 * glpk.js Sarmalayıcısı — LP/MILP çözücü
 *
 * Hem Node (test) hem tarayıcı (Worker) ortamında çalışır.
 * glpk.js modülü async başlatılır → solver singleton önbelleğe alınır.
 */

import { GLP } from './lpBuilder.js';

let _glpkPromise = null;

/** MILP (binary/integer) problemleri için varsayılan branch-and-bound zaman tavanı (sn). */
export const MILP_DEFAULT_TMLIM_SEC = 10;

/**
 * glpk.js modülünü yükle ve çözücü örneğini döndür (singleton).
 * @returns {Promise<object>} glpk solver instance
 */
export async function getGLPK() {
  if (_glpkPromise) return _glpkPromise;
  _glpkPromise = (async () => {
    const mod = await import('glpk.js');
    const factory = mod.default || mod;
    const glpk = await factory();
    return glpk;
  })();
  return _glpkPromise;
}

/**
 * LP problemini yerel olarak çözer (Node.js testleri ve çevrimdışı fallback).
 * @param {object} lp
 * @param {object} [opts]
 * @returns {Promise<object>}
 */
export async function solveLPLocal(lp, opts = {}) {
  const glpk = await getGLPK();

  // GLP sabitleri lpBuilder'da kendi kopyasıyla yazıldı —
  // gerçek glpk örneğinin sabitlerini eşitle
  const fixed = remapGLPConstants(lp, glpk);

  const isMilp = (Array.isArray(lp?.binaries) && lp.binaries.length > 0)
    || (Array.isArray(lp?.generals) && lp.generals.length > 0);
  const options = {
    msglev: opts.msglev ?? glpk.GLP_MSG_OFF,
    presol: opts.presol ?? true,
  };
  if (opts.tmlim !== undefined) {
    options.tmlim = opts.tmlim;
  } else if (isMilp) {
    options.tmlim = MILP_DEFAULT_TMLIM_SEC;
  }

  if (typeof process !== 'undefined' && process.env.DEBUG_GLPK) {
    const fs = await import('fs');
    fs.writeFileSync('lp_dump.json', JSON.stringify(fixed, null, 2));
  }

  let raw;
  try {
    raw = await glpk.solve(fixed, options);
  } catch (err) {
    // WASM abort/çökme durumunda bozulabilecek singleton önbelleğini sıfırla
    _glpkPromise = null;
    throw err;
  }
  const status = raw.result.status;
  const optimal = status === glpk.GLP_OPT;

  return {
    status,
    statusName: statusName(status, glpk),
    optimal,
    z: raw.result.z,
    vars: raw.result.vars,
    message: optimal
      ? 'Optimal çözüm bulundu'
      : statusToMessage(status, glpk),
    raw,
  };
}

/**
 * LP problemini çöz (tarayıcı Web Worker ve Node.js ortamında yerel GLPK motoru).
 * 
 * @param {object} lp — buildRationLP() çıktısı
 * @param {object} [opts]
 * @returns {Promise<object>} { status, optimal, z, vars, message, raw }
 */
export async function solveLP(lp, opts = {}) {
  return await solveLPLocal(lp, opts);
}


// ─── Yardımcılar ─────────────────────────────────────────────────────────────

function remapGLPConstants(lp, glpk) {
  // lpBuilder kendi GLP sabitleriyle inşa eder; gerçek glpk değerlerine eşle
  const LOCAL_TO_REAL = {
    [GLP.MIN]: glpk.GLP_MIN, [GLP.MAX]: glpk.GLP_MAX,
    [GLP.FR]:  glpk.GLP_FR,  [GLP.LO]:  glpk.GLP_LO,
    [GLP.UP]:  glpk.GLP_UP,  [GLP.DB]:  glpk.GLP_DB,
    [GLP.FX]:  glpk.GLP_FX,
  };
  // Yön
  const objective = {
    ...lp.objective,
    direction: LOCAL_TO_REAL[lp.objective.direction] ?? glpk.GLP_MIN,
  };
  // Kısıt tipleri (ters aralık lb > ub GLPK'de GLP_DB için geçersiz/undef üretir;
  // iki ayrı LO/UP satırına bölerek temiz infeasible sonucu alınır)
  const subjectTo = [];
  for (const c of lp.subjectTo) {
    const type = LOCAL_TO_REAL[c.bnds.type] ?? c.bnds.type;
    if (
      type === glpk.GLP_DB &&
      Number.isFinite(c.bnds.lb) &&
      Number.isFinite(c.bnds.ub) &&
      c.bnds.lb > c.bnds.ub
    ) {
      subjectTo.push(
        { ...c, name: `${c.name}__lb`, bnds: { type: glpk.GLP_LO, lb: c.bnds.lb, ub: 0 } },
        { ...c, name: `${c.name}__ub`, bnds: { type: glpk.GLP_UP, lb: 0, ub: c.bnds.ub } },
      );
    } else {
      subjectTo.push({
        ...c,
        bnds: { ...c.bnds, type },
      });
    }
  }
  const result = { ...lp, objective, subjectTo };
  // Değişken sınırları (bounds) — FAZ 13.4: type'ları gerçek glpk sabitlerine eşle.
  // lp.bounds yoksa anahtar eklenmez (geriye uyumluluk).
  if (Array.isArray(lp.bounds)) {
    result.bounds = lp.bounds.map(b => ({
      ...b,
      type: LOCAL_TO_REAL[b.type] ?? b.type,
    }));
  }
  return result;
}

function statusName(status, glpk) {
  switch (status) {
    case glpk.GLP_OPT:    return 'optimal';
    case glpk.GLP_FEAS:   return 'feasible';
    case glpk.GLP_INFEAS: return 'infeasible';
    case glpk.GLP_NOFEAS: return 'no_feasible';
    case glpk.GLP_UNBND:  return 'unbounded';
    case glpk.GLP_UNDEF:  return 'undef';
    default:              return `unknown(${status})`;
  }
}

function statusToMessage(status, glpk) {
  switch (status) {
    case glpk.GLP_FEAS:   return 'Fizibil ama optimal değil (presolve sınırı)';
    case glpk.GLP_INFEAS: return 'Çözüm fizibil değil — kısıtlar çelişiyor';
    case glpk.GLP_NOFEAS: return 'Hiçbir fizibil çözüm yok';
    case glpk.GLP_UNBND:  return 'Amaç sınırsız — kısıt eksik';
    case glpk.GLP_UNDEF:  return 'Çözüm tanımsız';
    default:              return `Bilinmeyen durum: ${status}`;
  }
}
